import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type {
  ChatMessage,
  ChatRoom,
  PublicLearnerProfile,
} from '../../../../packages/shared-core/src/index.ts';
import {
  CHAT_QUICK_REACTIONS,
  computeNextMessageReactions,
  formatRoomLastMessagePreview,
  isChatAttachmentExpired,
  isMessageAfterClearedAt,
  shouldHideRoomForUser,
} from '../../../../src/shared/chatMedia.ts';
import {
  formatChatErrorMessage,
  formatUnreadBadge,
  isChatRoomUnread,
} from '../../../../src/shared/chatUnread.ts';
import {
  formatPublicHandle,
  sanitizePublicDisplayName,
} from '../../../../src/shared/publicProfile.ts';
import { computeUserUnlockStatus } from '../../../../src/shared/unlocks.ts';
import { useMobileNotify } from '../components/MobileNotificationHost.tsx';
import { getMobileTextStyle } from '../config/mobileStrings.ts';
import { useMobileApp } from '../context/MobileAppContext.tsx';
import {
  addMembersToMobileGroupChatRoom,
  createMobileGroupChatRoom,
  createOrOpenMobileDirectChat,
  deleteMobileChatMessage,
  deleteMobileGroupChatRoom,
  expireMobileChatAttachment,
  leaveMobileGroupChatRoom,
  removeMemberFromMobileGroupChatRoom,
  sendMobileChatMessage,
  subscribeMobileChatMessages,
  subscribeMobileChatRooms,
  subscribeMobilePublicProfiles,
  toggleMobileMessageReaction,
} from '../services/mobileFirestore.ts';

type PeerSort = 'recent' | 'xp' | 'name';

async function readStringMap(key: string): Promise<Record<string, string>> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string') out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

async function writeStringMap(key: string, map: Record<string, string>): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

function getRoomDisplayName(room: ChatRoom, currentUid: string): string {
  if (room.type === 'group') return room.name;
  const otherUid = room.participantIds.find((id) => id !== currentUid);
  if (otherUid && room.participantNames?.[otherUid]) {
    return sanitizePublicDisplayName(room.participantNames[otherUid]);
  }
  return room.name;
}

export function CommunityScreen({
  onOpenAuth,
  onBack,
}: {
  onOpenAuth: () => void;
  onBack?: () => void;
}) {
  const {
    palette,
    isRtl,
    t,
    ms,
    user,
    profile,
    unlocks,
    certificates,
    isAdmin,
    resendVerificationEmail,
    refreshVerificationState,
  } = useMobileApp();
  const { showToast, showConfirm } = useMobileNotify();

  // Matches Web & Desktop default tab ordering (Learners first, then Chats)
  const [tab, setTab] = useState<'learners' | 'chats'>('learners');
  const [peerSort, setPeerSort] = useState<PeerSort>('recent');
  const [peers, setPeers] = useState<PublicLearnerProfile[]>([]);
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [search, setSearch] = useState('');
  const [roomError, setRoomError] = useState<string | null>(null);
  const [reactionTargetId, setReactionTargetId] = useState<string | null>(null);

  // Per-user persisted chat hygiene (read timestamps, clearedAt, hidden direct rooms)
  const [lastReadByRoom, setLastReadByRoom] = useState<Record<string, string>>({});
  const [clearedAtByRoom, setClearedAtByRoom] = useState<Record<string, string>>({});
  const [hiddenRoomsByRoom, setHiddenRoomsByRoom] = useState<Record<string, string>>({});

  // Modals matching Web & Desktop features & rules
  const [inspectPeer, setInspectPeer] = useState<PublicLearnerProfile | null>(null);
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [creatingGroup, setCreatingGroup] = useState(false);

  const [membersModalOpen, setMembersModalOpen] = useState(false);
  const [addMembersOpen, setAddMembersOpen] = useState(false);
  const [addMemberIds, setAddMemberIds] = useState<string[]>([]);
  const [roomMenuOpen, setRoomMenuOpen] = useState(false);
  const [groupActionBusy, setGroupActionBusy] = useState(false);

  const lastSentAtRef = useRef<number>(0);
  const purgedMsgIdsRef = useRef<Set<string>>(new Set());

  const currentUid = user?.uid || '';
  const currentName = sanitizePublicDisplayName(profile?.fullName || user?.displayName || 'Student');
  const rowDir = isRtl ? 'row-reverse' : 'row';

  const readStorageKey = `skilliq_chat_read_${currentUid || 'guest'}`;
  const clearedStorageKey = `skilliq_chat_cleared_${currentUid || 'guest'}`;
  const hiddenStorageKey = `skilliq_chat_hidden_${currentUid || 'guest'}`;

  useEffect(() => {
    void Promise.all([
      readStringMap(readStorageKey),
      readStringMap(clearedStorageKey),
      readStringMap(hiddenStorageKey),
    ]).then(([r, c, h]) => {
      setLastReadByRoom(r);
      setClearedAtByRoom(c);
      setHiddenRoomsByRoom(h);
    });
  }, [readStorageKey, clearedStorageKey, hiddenStorageKey]);

  const markRoomRead = useCallback(
    (roomId: string, timestamp?: string) => {
      const nextIso = timestamp || new Date().toISOString();
      setLastReadByRoom((prev) => {
        if (prev[roomId] && prev[roomId] >= nextIso) return prev;
        const next = { ...prev, [roomId]: nextIso };
        void writeStringMap(readStorageKey, next);
        return next;
      });
    },
    [readStorageKey]
  );

  const unlockStatus = useMemo(
    () =>
      computeUserUnlockStatus({
        isAdmin,
        completedTracks: certificates.filter((c) => !c.revoked).length,
        unlocks,
      }),
    [isAdmin, certificates, unlocks]
  );

  useEffect(() => {
    if (!user) {
      setPeers([]);
      setRooms([]);
      return;
    }
    const unsubPeers = subscribeMobilePublicProfiles(setPeers);
    const unsubRooms = subscribeMobileChatRooms(
      user.uid,
      (list) => {
        setRoomError(null);
        setRooms(list);
      },
      (err) => {
        setRoomError(
          formatChatErrorMessage(
            err,
            ms.community.verifyEmailRequiredMsg,
            ms.community.verifyEmailBanner
          )
        );
      }
    );
    return () => {
      unsubPeers();
      unsubRooms();
    };
  }, [user, ms.community.verifyEmailBanner, ms.community.verifyEmailRequiredMsg]);

  const visibleRooms = useMemo(
    () => rooms.filter((r) => !shouldHideRoomForUser(r, hiddenRoomsByRoom[r.id])),
    [rooms, hiddenRoomsByRoom]
  );

  const visibleUnreadCount = useMemo(
    () => visibleRooms.filter((r) => isChatRoomUnread(r, currentUid, lastReadByRoom)).length,
    [visibleRooms, currentUid, lastReadByRoom]
  );

  const activeRoom = useMemo(
    () => visibleRooms.find((r) => r.id === activeRoomId) || null,
    [visibleRooms, activeRoomId]
  );

  const isGroupOwner = Boolean(
    activeRoom && activeRoom.type === 'group' && activeRoom.createdBy === currentUid
  );

  useEffect(() => {
    if (activeRoomId && !visibleRooms.some((r) => r.id === activeRoomId)) {
      setActiveRoomId(null);
    }
  }, [activeRoomId, visibleRooms]);

  useEffect(() => {
    if (!activeRoom || !user) {
      setMessages([]);
      return;
    }
    setReactionTargetId(null);
    setRoomMenuOpen(false);
    return subscribeMobileChatMessages(
      activeRoom.id,
      (list) => {
        setMessages(list);
        const latestAt = list[list.length - 1]?.createdAt;
        markRoomRead(activeRoom.id, latestAt);
        const nowMs = Date.now();
        for (const msg of list) {
          if (
            msg.attachmentDataUrl &&
            isChatAttachmentExpired(msg, nowMs) &&
            !purgedMsgIdsRef.current.has(msg.id)
          ) {
            purgedMsgIdsRef.current.add(msg.id);
            void expireMobileChatAttachment(activeRoom.id, msg.id);
          }
        }
      },
      (err) => {
        setRoomError(
          formatChatErrorMessage(err, ms.community.sendFailed, ms.community.verifyEmailBanner)
        );
      }
    );
  }, [activeRoom, user, markRoomRead, ms.community.sendFailed, ms.community.verifyEmailBanner]);

  const visibleMessages = useMemo(
    () =>
      activeRoomId
        ? messages.filter((m) => isMessageAfterClearedAt(m, clearedAtByRoom[activeRoomId]))
        : [],
    [activeRoomId, clearedAtByRoom, messages]
  );

  const otherPeers = useMemo(
    () => peers.filter((p) => p.uid !== currentUid),
    [peers, currentUid]
  );

  const filteredPeers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sorted = [...otherPeers].sort((a, b) => {
      if (peerSort === 'xp') {
        const ax = a.privacy?.showLearningProgress ? a.totalXp ?? 0 : -1;
        const bx = b.privacy?.showLearningProgress ? b.totalXp ?? 0 : -1;
        return bx - ax;
      }
      if (peerSort === 'name') {
        return sanitizePublicDisplayName(a.fullName).localeCompare(
          sanitizePublicDisplayName(b.fullName)
        );
      }
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
    if (!q) return sorted;
    return sorted.filter((p) => {
      const hay = [
        p.fullName,
        p.privacy?.username,
        formatPublicHandle(p.privacy?.username, p.fullName, p.uid),
        p.privacy?.showBioAndCareer ? p.bio : '',
        p.privacy?.showCurrentlyLearning ? p.currentCourseTitle : '',
        p.privacy?.showCurrentlyLearning ? p.currentLessonTitle : '',
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [otherPeers, peerSort, search]);

  const ensureVerified = (): boolean => {
    if (!user?.emailVerified) {
      showConfirm({
        tone: 'warning',
        title: ms.community.verifyEmailRequiredTitle,
        message: ms.community.verifyEmailRequiredMsg,
        confirmLabel: ms.common.ok,
        hideCancel: true,
      });
      return false;
    }
    return true;
  };

  const handleStartDm = async (peer: PublicLearnerProfile) => {
    if (!user || !ensureVerified()) return;
    const hasExistingDirectRoom = rooms.some(
      (r) =>
        r.type === 'direct' &&
        r.participantIds.includes(currentUid) &&
        r.participantIds.includes(peer.uid)
    );
    // Matches Web & Desktop: allow opening an existing DM room even if DM unlock threshold isn't met yet
    if (!hasExistingDirectRoom && !unlockStatus.canUseDirectMessages) {
      showConfirm({
        tone: 'info',
        title: t.community.featureLockedTitle,
        message: ms.community.dmLockedMsg(
          unlockStatus.dmProgress.required,
          unlockStatus.dmProgress.current
        ),
        confirmLabel: ms.common.ok,
        hideCancel: true,
      });
      return;
    }
    try {
      const room = await createOrOpenMobileDirectChat({
        currentUser: { uid: currentUid, fullName: currentName },
        peer: { uid: peer.uid, fullName: sanitizePublicDisplayName(peer.fullName) },
      });
      if (hiddenRoomsByRoom[room.id]) {
        const nextHidden = { ...hiddenRoomsByRoom };
        delete nextHidden[room.id];
        setHiddenRoomsByRoom(nextHidden);
        void writeStringMap(hiddenStorageKey, nextHidden);
      }
      setInspectPeer(null);
      setActiveRoomId(room.id);
      setTab('chats');
    } catch (err) {
      showToast({
        tone: 'error',
        title: ms.community.cannotStartChat,
        message: formatChatErrorMessage(
          err,
          ms.community.cannotStartChat,
          ms.community.verifyEmailBanner
        ),
      });
    }
  };

  const openNewGroupModal = () => {
    if (!ensureVerified()) return;
    if (!unlockStatus.canCreateGroups) {
      showConfirm({
        tone: 'info',
        title: t.community.featureLockedTitle,
        message: ms.community.groupLockedMsg(
          unlockStatus.groupProgress.required,
          unlockStatus.groupProgress.current
        ),
        confirmLabel: ms.common.ok,
        hideCancel: true,
      });
      return;
    }
    setGroupName('');
    setGroupDesc('');
    setSelectedMemberIds([]);
    setNewGroupOpen(true);
  };

  const handleCreateGroup = async () => {
    if (!user || !groupName.trim() || creatingGroup) return;
    if (!ensureVerified() || !unlockStatus.canCreateGroups) return;
    setCreatingGroup(true);
    try {
      const members = selectedMemberIds
        .map((uid) => peers.find((p) => p.uid === uid))
        .filter((p): p is PublicLearnerProfile => Boolean(p))
        .map((p) => ({ uid: p.uid, fullName: sanitizePublicDisplayName(p.fullName) }));
      const room = await createMobileGroupChatRoom({
        creatorUid: currentUid,
        creatorName: currentName,
        name: groupName.trim(),
        description: groupDesc.trim(),
        members,
      });
      setNewGroupOpen(false);
      setActiveRoomId(room.id);
      setTab('chats');
      showToast({ tone: 'success', title: ms.community.groupCreatedTitle, message: room.name });
    } catch (err) {
      showToast({
        tone: 'error',
        title: ms.community.cannotStartChat,
        message: formatChatErrorMessage(
          err,
          ms.community.cannotStartChat,
          ms.community.verifyEmailBanner
        ),
      });
    } finally {
      setCreatingGroup(false);
    }
  };

  const handleSend = async () => {
    if (!user || !activeRoom || !draft.trim() || sending) return;
    if (!ensureVerified()) return;
    // Matches Web & Desktop 800ms rate limit cooldown
    const nowMs = Date.now();
    if (nowMs - lastSentAtRef.current < 800) {
      showToast({
        tone: 'warning',
        title: ms.community.sendFailed,
        message: ms.community.sendTooFastError,
      });
      return;
    }
    const text = draft.trim().slice(0, 2000);
    setDraft('');
    setSending(true);
    lastSentAtRef.current = nowMs;
    try {
      await sendMobileChatMessage({
        roomId: activeRoom.id,
        senderId: currentUid,
        senderName: currentName,
        text,
      });
    } catch (err) {
      setDraft(text);
      showToast({
        tone: 'error',
        title: ms.community.sendFailed,
        message: formatChatErrorMessage(
          err,
          ms.community.sendFailed,
          ms.community.verifyEmailBanner
        ),
      });
    } finally {
      setSending(false);
    }
  };

  const handleReact = (msg: ChatMessage, emoji: string) => {
    if (!user || !activeRoom) return;
    setReactionTargetId(null);
    const next = computeNextMessageReactions(msg.reactions, emoji, currentUid);
    // Optimistic update with revert on error (matches Web & Desktop)
    setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, reactions: next } : m)));
    void toggleMobileMessageReaction(activeRoom.id, msg.id, next).catch((err) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, reactions: msg.reactions } : m))
      );
      showToast({
        tone: 'error',
        title: ms.community.sendFailed,
        message: formatChatErrorMessage(err, ms.community.sendFailed, ms.community.verifyEmailBanner),
      });
    });
  };

  const handleDeleteMsg = (msg: ChatMessage) => {
    if (!user || !activeRoom || msg.senderId !== currentUid) return;
    showConfirm({
      tone: 'warning',
      title: ms.community.deleteMsgTitle,
      message: ms.community.deleteMsgConfirm,
      cancelLabel: ms.common.cancel,
      confirmLabel: ms.common.delete,
      destructive: true,
      onConfirm: () => {
        void deleteMobileChatMessage(activeRoom.id, msg.id).catch((err) => {
          showToast({
            tone: 'error',
            title: ms.community.sendFailed,
            message: formatChatErrorMessage(
              err,
              ms.community.sendFailed,
              ms.community.verifyEmailBanner
            ),
          });
        });
      },
    });
  };

  const handleClearChat = () => {
    if (!activeRoom) return;
    setRoomMenuOpen(false);
    showConfirm({
      tone: 'warning',
      title: ms.community.clearChatTitle,
      message: ms.community.clearChatConfirm,
      cancelLabel: ms.common.cancel,
      confirmLabel: ms.community.clearChatBtn,
      destructive: true,
      onConfirm: () => {
        const nowIso = new Date().toISOString();
        const next = { ...clearedAtByRoom, [activeRoom.id]: nowIso };
        setClearedAtByRoom(next);
        void writeStringMap(clearedStorageKey, next);
        showToast({ tone: 'success', title: ms.community.chatClearedTitle, message: '' });
      },
    });
  };

  const handleHideDirectChat = (room: ChatRoom) => {
    setRoomMenuOpen(false);
    showConfirm({
      tone: 'warning',
      title: ms.community.deleteChatTitle,
      message: ms.community.deleteChatConfirm,
      cancelLabel: ms.common.cancel,
      confirmLabel: ms.common.delete,
      destructive: true,
      onConfirm: () => {
        const nowIso = new Date().toISOString();
        const nextHidden = { ...hiddenRoomsByRoom, [room.id]: nowIso };
        const nextCleared = { ...clearedAtByRoom, [room.id]: nowIso };
        setHiddenRoomsByRoom(nextHidden);
        setClearedAtByRoom(nextCleared);
        void writeStringMap(hiddenStorageKey, nextHidden);
        void writeStringMap(clearedStorageKey, nextCleared);
        markRoomRead(room.id, nowIso);
        if (activeRoomId === room.id) setActiveRoomId(null);
        showToast({ tone: 'success', title: ms.community.chatDeletedTitle, message: '' });
      },
    });
  };

  const handleAddMembers = async () => {
    if (!activeRoom || !isGroupOwner || addMemberIds.length === 0 || groupActionBusy) return;
    setGroupActionBusy(true);
    try {
      const members = addMemberIds
        .map((uid) => peers.find((p) => p.uid === uid))
        .filter((p): p is PublicLearnerProfile => Boolean(p))
        .map((p) => ({ uid: p.uid, fullName: sanitizePublicDisplayName(p.fullName) }));
      await addMembersToMobileGroupChatRoom(activeRoom, currentUid, members);
      setAddMembersOpen(false);
      setAddMemberIds([]);
      showToast({ tone: 'success', title: ms.community.membersAddedTitle, message: '' });
    } catch (err) {
      showToast({
        tone: 'error',
        title: ms.community.cannotStartChat,
        message: formatChatErrorMessage(err, ms.community.cannotStartChat, ms.community.verifyEmailBanner),
      });
    } finally {
      setGroupActionBusy(false);
    }
  };

  const handleRemoveMember = async (targetUid: string) => {
    if (!activeRoom || !isGroupOwner || groupActionBusy) return;
    setGroupActionBusy(true);
    try {
      await removeMemberFromMobileGroupChatRoom(activeRoom, currentUid, targetUid);
    } catch (err) {
      showToast({
        tone: 'error',
        title: ms.community.cannotStartChat,
        message: formatChatErrorMessage(err, ms.community.cannotStartChat, ms.community.verifyEmailBanner),
      });
    } finally {
      setGroupActionBusy(false);
    }
  };

  const handleLeaveGroup = (room: ChatRoom) => {
    setRoomMenuOpen(false);
    if (room.createdBy === currentUid) {
      handleDeleteGroup(room);
      return;
    }
    showConfirm({
      tone: 'warning',
      title: ms.community.leaveGroupTitle,
      message: ms.community.leaveGroupConfirm,
      cancelLabel: ms.common.cancel,
      confirmLabel: ms.community.leaveGroupBtn,
      destructive: true,
      onConfirm: () => {
        setGroupActionBusy(true);
        void leaveMobileGroupChatRoom(room, currentUid)
          .then(() => {
            if (activeRoomId === room.id) setActiveRoomId(null);
            setMembersModalOpen(false);
            showToast({ tone: 'info', title: ms.community.groupLeftTitle, message: '' });
          })
          .catch((err) => {
            showToast({
              tone: 'error',
              title: ms.community.cannotStartChat,
              message: formatChatErrorMessage(err, ms.community.cannotStartChat, ms.community.verifyEmailBanner),
            });
          })
          .finally(() => setGroupActionBusy(false));
      },
    });
  };

  const handleDeleteGroup = (room: ChatRoom) => {
    setRoomMenuOpen(false);
    showConfirm({
      tone: 'warning',
      title: ms.community.deleteGroupTitle,
      message: ms.community.deleteGroupConfirm,
      cancelLabel: ms.common.cancel,
      confirmLabel: ms.community.deleteGroupBtn,
      destructive: true,
      onConfirm: () => {
        setGroupActionBusy(true);
        void deleteMobileGroupChatRoom(room, currentUid)
          .then(() => {
            if (activeRoomId === room.id) setActiveRoomId(null);
            setMembersModalOpen(false);
            showToast({ tone: 'success', title: ms.community.groupDeletedTitle, message: '' });
          })
          .catch((err) => {
            showToast({
              tone: 'error',
              title: ms.community.cannotStartChat,
              message: formatChatErrorMessage(err, ms.community.cannotStartChat, ms.community.verifyEmailBanner),
            });
          })
          .finally(() => setGroupActionBusy(false));
      },
    });
  };

  if (!user) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]} edges={['top']}>
        <View style={styles.authGate}>
          <Ionicons name="chatbubbles-outline" size={48} color={palette.accent} />
          <Text
            style={[
              styles.authTitle,
              { color: palette.textPrimary },
              getMobileTextStyle(isRtl, { align: 'center' }),
            ]}
          >
            {t.community.title}
          </Text>
          <Text
            style={[
              styles.authSub,
              { color: palette.textSecondary },
              getMobileTextStyle(isRtl, { align: 'center', lineHeight: 20 }),
            ]}
          >
            {ms.community.authSub}
          </Text>
          <Pressable
            onPress={onOpenAuth}
            style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
          >
            <Text style={[styles.primaryBtnText, { color: palette.accentText }]}>
              {ms.common.signIn}
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  // Active Conversation View
  if (activeRoom) {
    const otherTitle = getRoomDisplayName(activeRoom, currentUid);
    const availableToAdd = otherPeers.filter((p) => !activeRoom.participantIds.includes(p.uid));

    return (
      <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]} edges={['top']}>
        <View
          style={[
            styles.chatHeader,
            { backgroundColor: palette.surface, borderBottomColor: palette.border, flexDirection: rowDir },
          ]}
        >
          <Pressable onPress={() => setActiveRoomId(null)} hitSlop={10}>
            <Ionicons
              name={isRtl ? 'arrow-forward' : 'arrow-back'}
              size={24}
              color={palette.textPrimary}
            />
          </Pressable>
          <View style={styles.chatHeaderMeta}>
            <View style={{ flexDirection: rowDir, alignItems: 'center', gap: 6 }}>
              <Text
                style={[styles.roomTitle, { color: palette.textPrimary }, getMobileTextStyle(isRtl)]}
                numberOfLines={1}
              >
                {otherTitle}
              </Text>
              <View style={[styles.privateBadge, { backgroundColor: palette.successSoft }]}>
                <Ionicons name="lock-closed" size={10} color={palette.success} />
                <Text style={[styles.privateBadgeText, { color: palette.success }]}>
                  {ms.community.privateRoomBadge}
                </Text>
              </View>
            </View>
            <Text
              style={[styles.roomSub, { color: palette.textMuted }, getMobileTextStyle(isRtl)]}
              numberOfLines={1}
            >
              {ms.community.participantOnly(activeRoom.participantIds.length)}
              {activeRoom.description ? ` · ${activeRoom.description}` : ''}
            </Text>
          </View>
          <Pressable onPress={() => setRoomMenuOpen(true)} hitSlop={10}>
            <Ionicons name="ellipsis-vertical" size={20} color={palette.textPrimary} />
          </Pressable>
        </View>

        <FlatList
          data={visibleMessages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={styles.msgList}
          renderItem={({ item }) => {
            const mine = item.senderId === currentUid;
            const expired = isChatAttachmentExpired(item);
            const senderIsOwner =
              activeRoom.type === 'group' && activeRoom.createdBy === item.senderId;
            const showPicker = reactionTargetId === item.id;

            return (
              <View style={[styles.msgWrap, mine ? styles.msgMine : styles.msgTheirs]}>
                <Pressable
                  onLongPress={() => (mine ? handleDeleteMsg(item) : setReactionTargetId(item.id))}
                  style={[
                    styles.msgBubble,
                    {
                      backgroundColor: mine ? palette.accent : palette.surface,
                      borderColor: mine ? palette.accent : palette.border,
                    },
                  ]}
                >
                  {!mine && (
                    <View style={{ flexDirection: rowDir, alignItems: 'center', gap: 5 }}>
                      <Text style={[styles.senderLabel, { color: palette.accent }]}>
                        {sanitizePublicDisplayName(item.senderName)}
                      </Text>
                      {senderIsOwner && (
                        <Text style={[styles.ownerTag, { color: palette.warning }]}>
                          {ms.community.ownerBadge}
                        </Text>
                      )}
                    </View>
                  )}
                  {item.attachmentDataUrl && !expired ? (
                    <Text
                      style={[
                        styles.msgText,
                        { color: mine ? '#FFFFFF' : palette.textSecondary },
                        getMobileTextStyle(isRtl, { lineHeight: 20 }),
                      ]}
                    >
                      {ms.community.attachmentDesktopOnly}
                    </Text>
                  ) : item.attachmentExpired ? (
                    <Text
                      style={[
                        styles.msgText,
                        { color: mine ? '#DBEAFE' : palette.textMuted },
                        getMobileTextStyle(isRtl, { lineHeight: 20 }),
                      ]}
                    >
                      {ms.community.attachmentExpired}
                    </Text>
                  ) : null}
                  {item.text ? (
                    <Text
                      style={[
                        styles.msgText,
                        { color: mine ? '#FFFFFF' : palette.textPrimary },
                        getMobileTextStyle(isRtl, { lineHeight: 20 }),
                      ]}
                    >
                      {item.text}
                    </Text>
                  ) : null}
                  <View style={styles.reactionsRow}>
                    {CHAT_QUICK_REACTIONS.map((emoji) => {
                      const count = item.reactions?.[emoji]?.length ?? 0;
                      if (count === 0) return null;
                      const reacted = item.reactions?.[emoji]?.includes(currentUid);
                      return (
                        <Pressable
                          key={emoji}
                          onPress={() => handleReact(item, emoji)}
                          style={[
                            styles.reactionChip,
                            {
                              backgroundColor: reacted
                                ? palette.accentSoft
                                : palette.surfaceElevated,
                              borderColor: reacted ? palette.accent : 'transparent',
                              borderWidth: 1,
                            },
                          ]}
                        >
                          <Text style={styles.reactionText}>
                            {emoji} {count}
                          </Text>
                        </Pressable>
                      );
                    })}
                    <Pressable
                      onPress={() => setReactionTargetId(showPicker ? null : item.id)}
                      hitSlop={8}
                    >
                      <Ionicons
                        name="happy-outline"
                        size={14}
                        color={mine ? '#DBEAFE' : palette.textMuted}
                      />
                    </Pressable>
                  </View>
                </Pressable>

                {showPicker && (
                  <View
                    style={[
                      styles.quickReactBar,
                      {
                        backgroundColor: palette.surfaceElevated,
                        borderColor: palette.border,
                        flexDirection: rowDir,
                      },
                    ]}
                  >
                    {CHAT_QUICK_REACTIONS.map((emoji) => (
                      <Pressable
                        key={emoji}
                        onPress={() => handleReact(item, emoji)}
                        style={styles.quickReactBtn}
                      >
                        <Text style={{ fontSize: 16 }}>{emoji}</Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </View>
            );
          }}
        />

        <View
          style={[
            styles.composer,
            { backgroundColor: palette.surface, borderTopColor: palette.border, flexDirection: rowDir },
          ]}
        >
          <TextInput
            value={draft}
            onChangeText={setDraft}
            maxLength={2000}
            placeholder={ms.community.writeMessagePlaceholder}
            placeholderTextColor={palette.textMuted}
            style={[
              styles.composerInput,
              { backgroundColor: palette.inputBg, color: palette.textPrimary },
              getMobileTextStyle(isRtl),
            ]}
          />
          <Pressable
            onPress={() => void handleSend()}
            disabled={sending || !draft.trim()}
            style={[
              styles.sendBtn,
              { backgroundColor: palette.accent, opacity: sending || !draft.trim() ? 0.6 : 1 },
            ]}
          >
            {sending ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons name="send" size={18} color="#FFFFFF" />
            )}
          </Pressable>
        </View>

        {/* Room Options Sheet */}
        <Modal visible={roomMenuOpen} transparent animationType="fade" onRequestClose={() => setRoomMenuOpen(false)}>
          <Pressable style={styles.modalBackdrop} onPress={() => setRoomMenuOpen(false)}>
            <View
              style={[
                styles.sheetCard,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              {activeRoom.type === 'group' && (
                <>
                  <Pressable
                    onPress={() => {
                      setRoomMenuOpen(false);
                      setMembersModalOpen(true);
                    }}
                    style={[styles.sheetRow, { flexDirection: rowDir }]}
                  >
                    <Ionicons name="people-outline" size={18} color={palette.textPrimary} />
                    <Text style={[styles.sheetRowText, { color: palette.textPrimary }]}>
                      {ms.community.membersLabel} ({activeRoom.participantIds.length})
                    </Text>
                  </Pressable>
                  {isGroupOwner && (
                    <Pressable
                      onPress={() => {
                        setRoomMenuOpen(false);
                        setAddMemberIds([]);
                        setAddMembersOpen(true);
                      }}
                      style={[styles.sheetRow, { flexDirection: rowDir }]}
                    >
                      <Ionicons name="person-add-outline" size={18} color={palette.accent} />
                      <Text style={[styles.sheetRowText, { color: palette.accent }]}>
                        {ms.community.addMembersBtn}
                      </Text>
                    </Pressable>
                  )}
                </>
              )}
              <Pressable onPress={handleClearChat} style={[styles.sheetRow, { flexDirection: rowDir }]}>
                <Ionicons name="brush-outline" size={18} color={palette.textSecondary} />
                <Text style={[styles.sheetRowText, { color: palette.textPrimary }]}>
                  {ms.community.clearChatBtn}
                </Text>
              </Pressable>
              {activeRoom.type === 'direct' ? (
                <Pressable
                  onPress={() => handleHideDirectChat(activeRoom)}
                  style={[styles.sheetRow, { flexDirection: rowDir }]}
                >
                  <Ionicons name="trash-outline" size={18} color={palette.error} />
                  <Text style={[styles.sheetRowText, { color: palette.error }]}>
                    {ms.community.deleteChatBtn}
                  </Text>
                </Pressable>
              ) : isGroupOwner ? (
                <Pressable
                  onPress={() => handleDeleteGroup(activeRoom)}
                  style={[styles.sheetRow, { flexDirection: rowDir }]}
                >
                  <Ionicons name="trash-outline" size={18} color={palette.error} />
                  <Text style={[styles.sheetRowText, { color: palette.error }]}>
                    {ms.community.deleteGroupBtn}
                  </Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => handleLeaveGroup(activeRoom)}
                  style={[styles.sheetRow, { flexDirection: rowDir }]}
                >
                  <Ionicons name="exit-outline" size={18} color={palette.error} />
                  <Text style={[styles.sheetRowText, { color: palette.error }]}>
                    {ms.community.leaveGroupBtn}
                  </Text>
                </Pressable>
              )}
            </View>
          </Pressable>
        </Modal>

        {/* Group Members Modal */}
        <Modal
          visible={membersModalOpen}
          transparent
          animationType="slide"
          onRequestClose={() => setMembersModalOpen(false)}
        >
          <View style={styles.modalBackdrop}>
            <View
              style={[
                styles.modalCard,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <View style={[styles.modalHeader, { flexDirection: rowDir }]}>
                <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>
                  {ms.community.membersLabel} ({activeRoom.participantIds.length})
                </Text>
                <Pressable onPress={() => setMembersModalOpen(false)} hitSlop={8}>
                  <Ionicons name="close" size={22} color={palette.textPrimary} />
                </Pressable>
              </View>
              <ScrollView style={{ maxHeight: 320 }}>
                {activeRoom.participantIds.map((uid) => {
                  const name = sanitizePublicDisplayName(
                    activeRoom.participantNames?.[uid] ||
                      peers.find((p) => p.uid === uid)?.fullName ||
                      (uid === currentUid ? currentName : 'Student')
                  );
                  const owner = uid === activeRoom.createdBy;
                  return (
                    <View
                      key={uid}
                      style={[
                        styles.memberRow,
                        { borderBottomColor: palette.border, flexDirection: rowDir },
                      ]}
                    >
                      <Text style={[styles.memberName, { color: palette.textPrimary }]}>{name}</Text>
                      {owner ? (
                        <Text style={[styles.ownerTag, { color: palette.warning }]}>
                          {ms.community.ownerBadge}
                        </Text>
                      ) : isGroupOwner ? (
                        <Pressable
                          disabled={groupActionBusy}
                          onPress={() => void handleRemoveMember(uid)}
                        >
                          <Text style={{ color: palette.error, fontSize: 12, fontWeight: '700' }}>
                            {ms.community.removeMemberBtn}
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                  );
                })}
              </ScrollView>
            </View>
          </View>
        </Modal>

        {/* Add Members Modal */}
        <Modal
          visible={addMembersOpen}
          transparent
          animationType="slide"
          onRequestClose={() => setAddMembersOpen(false)}
        >
          <View style={styles.modalBackdrop}>
            <View
              style={[
                styles.modalCard,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <View style={[styles.modalHeader, { flexDirection: rowDir }]}>
                <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>
                  {ms.community.addMembersTitle}
                </Text>
                <Pressable onPress={() => setAddMembersOpen(false)} hitSlop={8}>
                  <Ionicons name="close" size={22} color={palette.textPrimary} />
                </Pressable>
              </View>
              <ScrollView style={{ maxHeight: 280 }}>
                {availableToAdd.map((p) => {
                  const selected = addMemberIds.includes(p.uid);
                  return (
                    <Pressable
                      key={p.uid}
                      onPress={() =>
                        setAddMemberIds((prev) =>
                          prev.includes(p.uid) ? prev.filter((id) => id !== p.uid) : [...prev, p.uid]
                        )
                      }
                      style={[
                        styles.memberRow,
                        { borderBottomColor: palette.border, flexDirection: rowDir },
                      ]}
                    >
                      <Text style={[styles.memberName, { color: palette.textPrimary }]}>
                        {sanitizePublicDisplayName(p.fullName)}
                      </Text>
                      <Ionicons
                        name={selected ? 'checkbox' : 'square-outline'}
                        size={20}
                        color={selected ? palette.accent : palette.textMuted}
                      />
                    </Pressable>
                  );
                })}
              </ScrollView>
              <Pressable
                disabled={addMemberIds.length === 0 || groupActionBusy}
                onPress={() => void handleAddMembers()}
                style={[
                  styles.primaryBtn,
                  {
                    backgroundColor: palette.accent,
                    alignItems: 'center',
                    opacity: addMemberIds.length === 0 || groupActionBusy ? 0.55 : 1,
                  },
                ]}
              >
                <Text style={[styles.primaryBtnText, { color: palette.accentText }]}>
                  {ms.community.addMembersBtn} ({addMemberIds.length})
                </Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]} edges={['top']}>
      <View style={styles.header}>
        <View style={{ flexDirection: rowDir, alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <View style={{ flexDirection: rowDir, alignItems: 'center', gap: 10, flex: 1 }}>
            {onBack && (
              <Pressable onPress={onBack} hitSlop={10}>
                <Ionicons
                  name={isRtl ? 'arrow-forward' : 'arrow-back'}
                  size={24}
                  color={palette.textPrimary}
                />
              </Pressable>
            )}
            <Text
              style={[styles.heading, { color: palette.textPrimary }, getMobileTextStyle(isRtl)]}
              numberOfLines={1}
            >
              {t.community.title}
            </Text>
          </View>
          <Pressable
            onPress={openNewGroupModal}
            style={[
              styles.newGroupBtn,
              {
                backgroundColor: unlockStatus.canCreateGroups
                  ? palette.accent
                  : palette.surfaceElevated,
                borderColor: unlockStatus.canCreateGroups ? palette.accent : palette.border,
                flexDirection: rowDir,
              },
            ]}
          >
            <Ionicons
              name={unlockStatus.canCreateGroups ? 'add' : 'lock-closed'}
              size={14}
              color={unlockStatus.canCreateGroups ? '#FFFFFF' : palette.textSecondary}
            />
            <Text
              style={[
                styles.newGroupText,
                { color: unlockStatus.canCreateGroups ? '#FFFFFF' : palette.textSecondary },
              ]}
            >
              {ms.community.newGroupBtn}
              {!unlockStatus.canCreateGroups
                ? ` ${unlockStatus.groupProgress.current}/${unlockStatus.groupProgress.required}`
                : ''}
            </Text>
          </Pressable>
        </View>

        {!user.emailVerified && (
          <View style={[styles.warnBox, { backgroundColor: palette.warningSoft }]}>
            <Text
              style={[
                styles.warnText,
                { color: palette.warning },
                getMobileTextStyle(isRtl, { lineHeight: 18 }),
              ]}
            >
              {ms.community.verifyEmailBanner}
            </Text>
            <View style={[styles.warnActions, { flexDirection: rowDir }]}>
              <Pressable onPress={() => void resendVerificationEmail()}>
                <Text style={[styles.warnLink, { color: palette.warning }]}>
                  {ms.common.resend}
                </Text>
              </Pressable>
              <Pressable onPress={() => void refreshVerificationState()}>
                <Text style={[styles.warnLink, { color: palette.warning }]}>
                  {ms.common.refresh}
                </Text>
              </Pressable>
            </View>
          </View>
        )}

        {/* Feature Unlock Banner (matches Web & Desktop rules) */}
        {(!unlockStatus.canUseDirectMessages || !unlockStatus.canCreateGroups) && (
          <View style={[styles.unlockBanner, { backgroundColor: palette.surface, borderColor: palette.border, flexDirection: rowDir }]}>
            <Ionicons name="lock-closed" size={16} color={palette.warning} />
            <Text style={[styles.unlockBannerText, { color: palette.textSecondary }, getMobileTextStyle(isRtl, { lineHeight: 17 })]}>
              {!unlockStatus.canUseDirectMessages
                ? ms.community.dmLockedMsg(
                    unlockStatus.dmProgress.required,
                    unlockStatus.dmProgress.current
                  )
                : ms.community.groupLockedMsg(
                    unlockStatus.groupProgress.required,
                    unlockStatus.groupProgress.current
                  )}
            </Text>
          </View>
        )}

        {/* Tabs: Learners first, then Chats (matching Web & Desktop) */}
        <View style={[styles.tabsRow, { flexDirection: rowDir }]}>
          {(
            [
              { id: 'learners', label: `${t.community.learnersTab} (${otherPeers.length})`, badge: 0 },
              {
                id: 'chats',
                label: `${t.community.chatsTab} (${visibleRooms.length})`,
                badge: visibleUnreadCount,
              },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => setTab(item.id)}
                style={[
                  styles.segmentBtn,
                  {
                    backgroundColor: active ? palette.accent : palette.surface,
                    borderColor: active ? palette.accent : palette.border,
                    flexDirection: rowDir,
                    justifyContent: 'center',
                    gap: 6,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    { color: active ? palette.accentText : palette.textSecondary },
                  ]}
                >
                  {item.label}
                </Text>
                {item.badge > 0 && (
                  <View style={styles.unreadPill}>
                    <Text style={styles.unreadPillText}>{formatUnreadBadge(item.badge)}</Text>
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>

        {tab === 'learners' && (
          <View style={{ gap: 8 }}>
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder={t.community.searchLearnersPlaceholder}
              placeholderTextColor={palette.textMuted}
              style={[
                styles.searchInput,
                {
                  backgroundColor: palette.inputBg,
                  borderColor: palette.border,
                  color: palette.textPrimary,
                },
                getMobileTextStyle(isRtl),
              ]}
            />
            <View style={{ flexDirection: rowDir, gap: 8 }}>
              {(
                [
                  { id: 'recent', label: ms.community.sortRecent },
                  { id: 'xp', label: ms.community.sortXp },
                  { id: 'name', label: ms.community.sortName },
                ] as const
              ).map((s) => {
                const active = peerSort === s.id;
                return (
                  <Pressable
                    key={s.id}
                    onPress={() => setPeerSort(s.id)}
                    style={[
                      styles.sortChip,
                      {
                        backgroundColor: active ? palette.accentSoft : palette.surface,
                        borderColor: active ? palette.accent : palette.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 11.5,
                        fontWeight: '700',
                        color: active ? palette.accent : palette.textSecondary,
                      }}
                    >
                      {s.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}
      </View>

      {roomError && tab === 'chats' && (
        <Text
          style={[styles.errorText, { color: palette.error }, getMobileTextStyle(isRtl)]}
        >
          {roomError}
        </Text>
      )}

      {tab === 'learners' ? (
        <FlatList
          data={filteredPeers}
          keyExtractor={(p) => p.uid}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <Text
              style={[
                styles.emptyText,
                { color: palette.textSecondary },
                getMobileTextStyle(isRtl, { align: 'center' }),
              ]}
            >
              {otherPeers.length === 0 && !search.trim()
                ? t.community.noOtherLearnersYet
                : t.common.noResults}
            </Text>
          }
          renderItem={({ item }) => {
            const safeName = sanitizePublicDisplayName(item.fullName);
            const handle = formatPublicHandle(item.privacy?.username, safeName, item.uid);
            const canDm = item.privacy?.allowDirectMessages === true;
            const showProgress = item.privacy?.showLearningProgress === true;
            const showCurrent = item.privacy?.showCurrentlyLearning === true;
            const showBio = item.privacy?.showBioAndCareer === true;
            const hasExistingDirectRoom = rooms.some(
              (r) =>
                r.type === 'direct' &&
                r.participantIds.includes(currentUid) &&
                r.participantIds.includes(item.uid)
            );
            const dmLockedForUser =
              canDm && !hasExistingDirectRoom && !unlockStatus.canUseDirectMessages;

            return (
              <Pressable
                onPress={() => setInspectPeer(item)}
                style={[
                  styles.peerCard,
                  { backgroundColor: palette.surface, borderColor: palette.border },
                ]}
              >
                <View style={{ flexDirection: rowDir, alignItems: 'center', gap: 11 }}>
                  <View style={[styles.avatar, { backgroundColor: palette.accentSoft }]}>
                    <Text style={[styles.avatarText, { color: palette.accent }]}>
                      {safeName.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <View style={styles.cardInfo}>
                    <Text
                      style={[styles.roomTitle, { color: palette.textPrimary }, getMobileTextStyle(isRtl)]}
                      numberOfLines={1}
                    >
                      {safeName}
                    </Text>
                    <Text style={[styles.handleText, { color: palette.textMuted }]}>{handle}</Text>
                    {showBio ? (
                      item.bio ? (
                        <Text
                          style={[styles.roomSub, { color: palette.textSecondary }, getMobileTextStyle(isRtl)]}
                          numberOfLines={1}
                        >
                          {item.bio}
                        </Text>
                      ) : null
                    ) : (
                      <Text style={[styles.hiddenHint, { color: palette.textMuted }]}>
                        🔒 {ms.community.hiddenByLearner}
                      </Text>
                    )}
                  </View>
                  <Pressable
                    disabled={!canDm}
                    onPress={(e) => {
                      e.stopPropagation?.();
                      void handleStartDm(item);
                    }}
                    style={[
                      styles.dmBtn,
                      {
                        backgroundColor: !canDm
                          ? palette.surfaceElevated
                          : dmLockedForUser
                          ? palette.surfaceElevated
                          : palette.accent,
                        borderWidth: dmLockedForUser ? 1 : 0,
                        borderColor: palette.border,
                        flexDirection: rowDir,
                        alignItems: 'center',
                        gap: 4,
                      },
                    ]}
                  >
                    {dmLockedForUser && (
                      <Ionicons name="lock-closed" size={11} color={palette.textMuted} />
                    )}
                    <Text
                      style={[
                        styles.dmBtnText,
                        { color: canDm && !dmLockedForUser ? '#FFFFFF' : palette.textMuted },
                      ]}
                    >
                      {!canDm
                        ? ms.community.closedBtn
                        : dmLockedForUser
                        ? `${unlockStatus.dmProgress.current}/${unlockStatus.dmProgress.required}`
                        : ms.community.messageBtn}
                    </Text>
                  </Pressable>
                </View>

                <View style={[styles.peerMetaRow, { borderTopColor: palette.border, flexDirection: rowDir }]}>
                  <Text style={[styles.roomSub, { color: palette.textSecondary }]}>
                    {showProgress
                      ? `${t.common.level} ${item.level ?? 1} · ${item.totalXp ?? 0} ${t.common.xp} · ${item.overallProgressPercent ?? 0}%`
                      : `${ms.community.overallProgressLabel}: ${ms.community.hiddenByLearner}`}
                  </Text>
                </View>
                {showCurrent && item.currentCourseTitle ? (
                  <Text
                    style={[styles.currentCourseText, { color: palette.accent }, getMobileTextStyle(isRtl)]}
                    numberOfLines={1}
                  >
                    {ms.community.learningNowLabel}: {item.currentCourseTitle}
                  </Text>
                ) : !showCurrent ? (
                  <Text style={[styles.hiddenHint, { color: palette.textMuted }]}>
                    {ms.community.learningNowLabel}: {ms.community.hiddenByLearner}
                  </Text>
                ) : null}
              </Pressable>
            );
          }}
        />
      ) : (
        <FlatList
          data={visibleRooms}
          keyExtractor={(r) => r.id}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <Text
              style={[
                styles.emptyText,
                { color: palette.textSecondary },
                getMobileTextStyle(isRtl, { align: 'center' }),
              ]}
            >
              {t.community.noRoomsYet}
            </Text>
          }
          renderItem={({ item }) => {
            const displayName = getRoomDisplayName(item, currentUid);
            const preview = formatRoomLastMessagePreview(item, currentUid, t.community.youLabel);
            const unread = isChatRoomUnread(item, currentUid, lastReadByRoom);
            return (
              <Pressable
                onPress={() => {
                  setActiveRoomId(item.id);
                  markRoomRead(item.id, item.lastMessageAt);
                }}
                style={[
                  styles.card,
                  {
                    backgroundColor: palette.surface,
                    borderColor: unread ? '#F43F5E' : palette.border,
                    flexDirection: rowDir,
                  },
                ]}
              >
                <View style={[styles.avatar, { backgroundColor: palette.accentSoft }]}>
                  <Ionicons
                    name={item.type === 'group' ? 'people' : 'person'}
                    size={20}
                    color={palette.accent}
                  />
                  {unread && <View style={styles.avatarDot} />}
                </View>
                <View style={styles.cardInfo}>
                  <View style={{ flexDirection: rowDir, alignItems: 'center', gap: 6 }}>
                    <Text
                      style={[
                        styles.roomTitle,
                        { color: palette.textPrimary, fontWeight: unread ? '800' : '700' },
                        getMobileTextStyle(isRtl),
                      ]}
                      numberOfLines={1}
                    >
                      {displayName}
                    </Text>
                    <View style={[styles.typeBadge, { backgroundColor: palette.surfaceElevated }]}>
                      <Text style={[styles.typeBadgeText, { color: palette.textMuted }]}>
                        {item.type === 'group' ? ms.community.groupBadge : ms.community.directBadge}
                      </Text>
                    </View>
                  </View>
                  <Text
                    style={[
                      styles.roomSub,
                      { color: unread ? palette.textPrimary : palette.textSecondary },
                      getMobileTextStyle(isRtl),
                    ]}
                    numberOfLines={1}
                  >
                    {preview || ms.community.participantsCount(item.participantIds.length)}
                  </Text>
                </View>
                <Ionicons
                  name={isRtl ? 'chevron-back' : 'chevron-forward'}
                  size={18}
                  color={palette.textMuted}
                />
              </Pressable>
            );
          }}
        />
      )}

      {/* Inspect Peer Profile Modal (respects every privacy toggle) */}
      <Modal
        visible={Boolean(inspectPeer)}
        transparent
        animationType="fade"
        onRequestClose={() => setInspectPeer(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setInspectPeer(null)}>
          {inspectPeer && (
            <Pressable
              onPress={(e) => e.stopPropagation?.()}
              style={[
                styles.modalCard,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <View style={[styles.modalHeader, { flexDirection: rowDir }]}>
                <Text style={[styles.modalTitle, { color: palette.textPrimary }]} numberOfLines={1}>
                  {sanitizePublicDisplayName(inspectPeer.fullName)}
                </Text>
                <Pressable onPress={() => setInspectPeer(null)} hitSlop={8}>
                  <Ionicons name="close" size={22} color={palette.textPrimary} />
                </Pressable>
              </View>
              <Text style={[styles.handleText, { color: palette.textMuted }]}>
                {formatPublicHandle(
                  inspectPeer.privacy?.username,
                  inspectPeer.fullName,
                  inspectPeer.uid
                )}
              </Text>
              <Text style={[styles.roomSub, { color: palette.textSecondary }]}>
                {inspectPeer.privacy?.showBioAndCareer
                  ? inspectPeer.bio || '—'
                  : ms.community.hiddenByLearner}
              </Text>
              <Text style={[styles.roomSub, { color: palette.textSecondary }]}>
                {inspectPeer.privacy?.showLearningProgress
                  ? `${t.common.level} ${inspectPeer.level ?? 1} · ${inspectPeer.totalXp ?? 0} ${t.common.xp} · ${inspectPeer.streakDays ?? 0}d`
                  : `${ms.community.overallProgressLabel}: ${ms.community.hiddenByLearner}`}
              </Text>
              {inspectPeer.privacy?.allowDirectMessages ? (
                <Pressable
                  onPress={() => void handleStartDm(inspectPeer)}
                  style={[styles.primaryBtn, { backgroundColor: palette.accent, alignItems: 'center' }]}
                >
                  <Text style={[styles.primaryBtnText, { color: '#FFFFFF' }]}>
                    {ms.community.messageBtn}
                  </Text>
                </Pressable>
              ) : (
                <Text style={[styles.hiddenHint, { color: palette.textMuted, textAlign: 'center' }]}>
                  {ms.community.closedBtn} · {ms.community.hiddenByLearner}
                </Text>
              )}
            </Pressable>
          )}
        </Pressable>
      </Modal>

      {/* New Group Chat Modal */}
      <Modal
        visible={newGroupOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setNewGroupOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <View style={[styles.modalHeader, { flexDirection: rowDir }]}>
              <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>
                {ms.community.newGroupBtn}
              </Text>
              <Pressable onPress={() => setNewGroupOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={palette.textPrimary} />
              </Pressable>
            </View>
            <TextInput
              value={groupName}
              onChangeText={setGroupName}
              maxLength={120}
              placeholder={ms.community.groupNamePlaceholder}
              placeholderTextColor={palette.textMuted}
              style={[
                styles.searchInput,
                { backgroundColor: palette.inputBg, borderColor: palette.border, color: palette.textPrimary },
                getMobileTextStyle(isRtl),
              ]}
            />
            <TextInput
              value={groupDesc}
              onChangeText={setGroupDesc}
              maxLength={300}
              placeholder={ms.community.groupDescPlaceholder}
              placeholderTextColor={palette.textMuted}
              style={[
                styles.searchInput,
                { backgroundColor: palette.inputBg, borderColor: palette.border, color: palette.textPrimary },
                getMobileTextStyle(isRtl),
              ]}
            />
            <Text style={[styles.roomSub, { color: palette.textSecondary, fontWeight: '700' }]}>
              {ms.community.selectMembersHint}
            </Text>
            <ScrollView style={{ maxHeight: 200 }}>
              {otherPeers.map((p) => {
                const selected = selectedMemberIds.includes(p.uid);
                return (
                  <Pressable
                    key={p.uid}
                    onPress={() =>
                      setSelectedMemberIds((prev) =>
                        prev.includes(p.uid) ? prev.filter((id) => id !== p.uid) : [...prev, p.uid]
                      )
                    }
                    style={[
                      styles.memberRow,
                      { borderBottomColor: palette.border, flexDirection: rowDir },
                    ]}
                  >
                    <Text style={[styles.memberName, { color: palette.textPrimary }]}>
                      {sanitizePublicDisplayName(p.fullName)}
                    </Text>
                    <Ionicons
                      name={selected ? 'checkbox' : 'square-outline'}
                      size={20}
                      color={selected ? palette.accent : palette.textMuted}
                    />
                  </Pressable>
                );
              })}
            </ScrollView>
            <Pressable
              disabled={!groupName.trim() || selectedMemberIds.length === 0 || creatingGroup}
              onPress={() => void handleCreateGroup()}
              style={[
                styles.primaryBtn,
                {
                  backgroundColor: palette.accent,
                  alignItems: 'center',
                  opacity:
                    !groupName.trim() || selectedMemberIds.length === 0 || creatingGroup ? 0.55 : 1,
                },
              ]}
            >
              {creatingGroup ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={[styles.primaryBtnText, { color: '#FFFFFF' }]}>
                  {ms.community.createGroupBtn}
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingHorizontal: 16, paddingTop: 10, gap: 10 },
  heading: { fontSize: 24, fontWeight: '800', flexShrink: 1 },
  newGroupBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    alignItems: 'center',
    gap: 5,
  },
  newGroupText: { fontSize: 12, fontWeight: '700' },
  tabsRow: { gap: 8 },
  segmentBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
  },
  segmentText: { fontSize: 13, fontWeight: '700' },
  unreadPill: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    backgroundColor: '#F43F5E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadPillText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  searchInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
  },
  sortChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  warnBox: { borderRadius: 12, padding: 12, gap: 6 },
  warnText: { fontSize: 13, fontWeight: '600' },
  warnActions: { gap: 16 },
  warnLink: { fontSize: 13, fontWeight: '800' },
  unlockBanner: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 11,
    gap: 8,
    alignItems: 'center',
  },
  unlockBannerText: { flex: 1, fontSize: 12, lineHeight: 17 },
  errorText: { paddingHorizontal: 16, paddingTop: 10, fontSize: 13 },
  listContent: { padding: 16, gap: 10, paddingBottom: 32 },
  emptyText: { textAlign: 'center', marginTop: 40, fontSize: 14 },
  card: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    alignItems: 'center',
    gap: 12,
  },
  peerCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  peerMetaRow: {
    borderTopWidth: 1,
    paddingTop: 8,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  currentCourseText: { fontSize: 11.5, fontWeight: '700' },
  handleText: { fontSize: 11.5, fontWeight: '600' },
  hiddenHint: { fontSize: 11, fontWeight: '500' },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarDot: {
    position: 'absolute',
    top: 1,
    right: 1,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#F43F5E',
  },
  avatarText: { fontSize: 16, fontWeight: '800' },
  cardInfo: { flex: 1, gap: 2 },
  roomTitle: { fontSize: 14.5, fontWeight: '700', flexShrink: 1 },
  roomSub: { fontSize: 12 },
  typeBadge: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  typeBadgeText: { fontSize: 10, fontWeight: '700' },
  privateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  privateBadgeText: { fontSize: 10, fontWeight: '700' },
  ownerTag: { fontSize: 10, fontWeight: '800' },
  dmBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 9 },
  dmBtnText: { fontSize: 12, fontWeight: '700' },
  chatHeader: {
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 12,
  },
  chatHeaderMeta: { flex: 1, gap: 2 },
  msgList: { padding: 16, gap: 10 },
  msgWrap: { maxWidth: '84%', gap: 4 },
  msgBubble: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 4,
  },
  msgMine: { alignSelf: 'flex-end' },
  msgTheirs: { alignSelf: 'flex-start' },
  senderLabel: { fontSize: 11, fontWeight: '700' },
  msgText: { fontSize: 14, lineHeight: 20 },
  reactionsRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 2 },
  reactionChip: { borderRadius: 99, paddingHorizontal: 7, paddingVertical: 2 },
  reactionText: { fontSize: 11 },
  quickReactBar: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    gap: 6,
    alignSelf: 'flex-start',
  },
  quickReactBtn: { paddingHorizontal: 3, paddingVertical: 2 },
  composer: {
    alignItems: 'center',
    padding: 10,
    gap: 8,
    borderTopWidth: 1,
  },
  composerInput: {
    flex: 1,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 14,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.72)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 18,
    gap: 12,
  },
  sheetCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 8,
    gap: 2,
  },
  sheetRow: {
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 13,
  },
  sheetRowText: { fontSize: 14.5, fontWeight: '600' },
  modalHeader: { alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  modalTitle: { fontSize: 17, fontWeight: '800', flex: 1 },
  memberRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
    borderBottomWidth: 1,
  },
  memberName: { fontSize: 14, fontWeight: '600', flex: 1 },
  authGate: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 12 },
  authTitle: { fontSize: 22, fontWeight: '800' },
  authSub: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  primaryBtn: { paddingHorizontal: 28, paddingVertical: 13, borderRadius: 12, marginTop: 4 },
  primaryBtnText: { fontSize: 15, fontWeight: '700' },
});
