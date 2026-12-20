import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Clock,
  Eraser,
  Flame,
  ImageOff,
  ImagePlus,
  LifeBuoy,
  Loader2,
  Lock,
  LogOut as LeaveIcon,
  MessageCircle,
  MessageSquare,
  MoreVertical,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Sliders,
  Smile,
  SmilePlus,
  Sparkles,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { usePlatform } from '../../contexts/PlatformContext.tsx';
import {
  addMembersToGroupChatRoom,
  createGroupChatRoom,
  createSupportTicketDoc,
  deleteChatMessageDoc,
  deleteGroupChatRoom,
  expireChatMessageAttachmentDoc,
  leaveGroupChatRoom,
  removeMemberFromGroupChatRoom,
  sendChatMessageDoc,
  sendSupportTicketReplyDoc,
  subscribeChatRoomMessages,
  subscribeSupportTicketReplies,
  toggleChatMessageReactionDoc,
  updateSupportTicketStatusDoc,
} from '../../lib/firestoreService.ts';
import {
  formatPublicHandle,
  sanitizePublicDisplayName,
} from '../../shared/publicProfile.ts';
import {
  formatChatErrorMessage,
  formatUnreadBadge,
  isChatRoomUnread,
} from '../../shared/chatUnread.ts';
import {
  CHAT_EMOJI_GROUPS,
  CHAT_QUICK_REACTIONS,
  compressChatScreenshot,
  computeNextMessageReactions,
  formatAttachmentExpiryLabel,
  formatChatDayLabel,
  formatReactionMembersLabel,
  formatRoomLastMessagePreview,
  getChatAvatarColorClass,
  isChatAttachmentExpired,
  isMessageAfterClearedAt,
  shouldHideRoomForUser,
} from '../../shared/chatMedia.ts';
import { LearnerProfileShowcase } from '../common/LearnerProfileShowcase.tsx';
import type {
  AppRoute,
  ChatMessage,
  ChatRoom,
  PublicLearnerProfile,
  SupportTicket,
  SupportTicketCategory,
  SupportTicketPriority,
  SupportTicketReply,
  SupportTicketStatus,
} from '../../shared/types.ts';

function getRoomDisplayName(room: ChatRoom, currentUid: string): string {
  if (room.type === 'group') return room.name;
  const otherUid = room.participantIds.find((id) => id !== currentUid);
  if (otherUid && room.participantNames?.[otherUid]) {
    return room.participantNames[otherUid];
  }
  return room.name;
}

function readLocalStringMap(key: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(key);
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

function writeLocalStringMap(key: string, map: Record<string, string>): void {
  try {
    localStorage.setItem(key, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function CommunityView({
  onNavigate,
}: {
  onNavigate: (route: AppRoute) => void;
}) {
  const { t } = useI18n();
  const { firebaseUser, profile, account } = useAuth();
  const {
    publicProfiles,
    chatRooms,
    chatLastReadByRoom,
    markChatRoomRead,
    openDirectChat,
    unlockStatus,
  } = usePlatform();

  const [activeTab, setActiveTab] = useState<'learners' | 'chats'>('learners');
  const [searchQuery, setSearchQuery] = useState('');
  const [peerSort, setPeerSort] = useState<'recent' | 'xp' | 'name'>('recent');
  const [visiblePeerCount, setVisiblePeerCount] = useState(12);
  const [inspectPeer, setInspectPeer] = useState<PublicLearnerProfile | null>(null);

  // Conversations & Group Chat state
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [messageDraft, setMessageDraft] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  // Smart composer: Emoji Picker, Reactions & 24h Screenshots
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [emojiGroupIdx, setEmojiGroupIdx] = useState(0);
  const [activeReactionMsgId, setActiveReactionMsgId] = useState<string | null>(null);
  const [reactionsModalMsgId, setReactionsModalMsgId] = useState<string | null>(null);
  const [reactionsModalEmoji, setReactionsModalEmoji] = useState<string>('ALL');
  const [stagedAttachment, setStagedAttachment] = useState<{
    dataUrl: string;
    mimeType: 'image/webp' | 'image/jpeg';
    name: string;
  } | null>(null);
  const [attachingImage, setAttachingImage] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{
    dataUrl: string;
    expiresLabel: string;
    senderName: string;
  } | null>(null);

  // Conversation actions menu, Clear Chat & Delete/Hide Conversation
  const [roomMenuOpen, setRoomMenuOpen] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [confirmDeleteRoom, setConfirmDeleteRoom] = useState<ChatRoom | null>(null);

  // New Direct Chat Modal state
  const [newDirectChatOpen, setNewDirectChatOpen] = useState(false);
  const [directChatQuery, setDirectChatQuery] = useState('');

  // New Group Modal state
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [creatingGroup, setCreatingGroup] = useState(false);

  // Feature Locked Modal state (2 certs = DM, 4 certs = Group, bypassed by Admin/VIP)
  const [lockedFeatureModal, setLockedFeatureModal] = useState<'dm' | 'group' | null>(null);

  // Add Members & Group Security Management state
  const [addMembersOpen, setAddMembersOpen] = useState(false);
  const [addMemberIds, setAddMemberIds] = useState<string[]>([]);
  const [membersModalOpen, setMembersModalOpen] = useState(false);
  const [confirmDeleteGroupOpen, setConfirmDeleteGroupOpen] = useState(false);
  const [pendingDeleteMsgId, setPendingDeleteMsgId] = useState<string | null>(null);
  const [groupActionBusy, setGroupActionBusy] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastSentAtRef = useRef<number>(0);
  const purgedMsgIdsRef = useRef<Set<string>>(new Set());
  const currentUid = firebaseUser?.uid || '';
  const currentName = profile?.fullName || account?.displayName || 'Student';

  const clearedStorageKey = `skilliq_chat_cleared_${currentUid || 'guest'}`;
  const hiddenStorageKey = `skilliq_chat_hidden_${currentUid || 'guest'}`;
  const [clearedAtByRoom, setClearedAtByRoom] = useState<Record<string, string>>(() =>
    readLocalStringMap(clearedStorageKey)
  );
  const [hiddenRoomsByRoom, setHiddenRoomsByRoom] = useState<Record<string, string>>(() =>
    readLocalStringMap(hiddenStorageKey)
  );

  useEffect(() => {
    setClearedAtByRoom(readLocalStringMap(clearedStorageKey));
    setHiddenRoomsByRoom(readLocalStringMap(hiddenStorageKey));
  }, [clearedStorageKey, hiddenStorageKey]);

  const visibleChatRooms = useMemo(
    () => chatRooms.filter((r) => !shouldHideRoomForUser(r, hiddenRoomsByRoom[r.id])),
    [chatRooms, hiddenRoomsByRoom]
  );

  const visibleUnreadCount = useMemo(
    () =>
      visibleChatRooms.filter((r) => isChatRoomUnread(r, currentUid, chatLastReadByRoom)).length,
    [chatLastReadByRoom, currentUid, visibleChatRooms]
  );

  const activeRoom = useMemo(
    () => visibleChatRooms.find((r) => r.id === activeRoomId) || null,
    [activeRoomId, visibleChatRooms]
  );
  const isGroupOwner = Boolean(
    activeRoom && activeRoom.type === 'group' && activeRoom.createdBy === currentUid
  );

  const visibleMessages = useMemo(
    () =>
      activeRoomId
        ? messages.filter((m) => isMessageAfterClearedAt(m, clearedAtByRoom[activeRoomId]))
        : [],
    [activeRoomId, clearedAtByRoom, messages]
  );

  // Keep selected room valid
  useEffect(() => {
    if (activeRoomId && !visibleChatRooms.some((r) => r.id === activeRoomId)) {
      setActiveRoomId(null);
    }
  }, [activeRoomId, visibleChatRooms]);

  // Reset transient composer popovers when switching rooms
  useEffect(() => {
    setRoomMenuOpen(false);
    setEmojiPickerOpen(false);
    setActiveReactionMsgId(null);
    setReactionsModalMsgId(null);
    setReactionsModalEmoji('ALL');
    setStagedAttachment(null);
    setPendingDeleteMsgId(null);
  }, [activeRoomId]);

  // Real-time messages for active chat room
  useEffect(() => {
    if (!activeRoomId) {
      setMessages([]);
      setLoadingMessages(false);
      return;
    }
    setLoadingMessages(true);
    setChatError(null);
    const unsub = subscribeChatRoomMessages(
      activeRoomId,
      (nextMessages) => {
        setMessages(nextMessages);
        setLoadingMessages(false);
        const latestAt = nextMessages[nextMessages.length - 1]?.createdAt;
        markChatRoomRead(activeRoomId, latestAt);
      },
      (err) => {
        setLoadingMessages(false);
        setChatError(
          formatChatErrorMessage(
            err,
            'Unable to load messages for this conversation.',
            t.community.deleteMessagePermissionError
          )
        );
      }
    );
    return () => unsub();
  }, [activeRoomId, markChatRoomRead, t.community.deleteMessagePermissionError]);

  // Automatically purge screenshots that have passed their 24h TTL
  useEffect(() => {
    if (!activeRoomId || messages.length === 0) return;
    const nowMs = Date.now();
    for (const msg of messages) {
      if (
        msg.attachmentDataUrl &&
        isChatAttachmentExpired(msg, nowMs) &&
        !purgedMsgIdsRef.current.has(msg.id)
      ) {
        purgedMsgIdsRef.current.add(msg.id);
        void expireChatMessageAttachmentDoc({ roomId: activeRoomId, messageId: msg.id });
      }
    }
  }, [activeRoomId, messages]);

  // Mark room read whenever user views it
  useEffect(() => {
    if (activeTab === 'chats' && activeRoom) {
      markChatRoomRead(activeRoom.id, activeRoom.lastMessageAt);
    }
  }, [activeRoom, activeTab, markChatRoomRead]);

  // Count display names across direct rooms so colliding names show peer handles
  const duplicateDirectNames = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of visibleChatRooms) {
      if (r.type !== 'direct') continue;
      const label = getRoomDisplayName(r, currentUid).trim().toLowerCase();
      counts.set(label, (counts.get(label) || 0) + 1);
    }
    return counts;
  }, [visibleChatRooms, currentUid]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, activeRoomId]);

  const otherPeers = useMemo(
    () => publicProfiles.filter((p) => p.uid !== currentUid),
    [currentUid, publicProfiles]
  );

  useEffect(() => {
    setVisiblePeerCount(12);
  }, [searchQuery, peerSort]);

  const filteredPeers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sorted = [...otherPeers].sort((a, b) => {
      if (peerSort === 'xp') {
        return (b.totalXp ?? 0) - (a.totalXp ?? 0);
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
        p.bio,
        p.currentCourseTitle,
        p.currentLessonTitle,
        p.schoolInfo?.institution,
        p.schoolInfo?.fieldOfStudy,
        ...(p.schoolInfo?.entries || []).flatMap((e) => [e.institution, e.fieldOfStudy]),
        p.careerInfo?.jobTitle,
        p.careerInfo?.company,
        p.careerInfo?.skills,
        ...(p.careerInfo?.entries || []).flatMap((e) => [e.jobTitle, e.company]),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [otherPeers, peerSort, searchQuery]);

  const visiblePeers = useMemo(
    () => filteredPeers.slice(0, visiblePeerCount),
    [filteredPeers, visiblePeerCount]
  );

  const profileByUid = useMemo(() => {
    const map = new Map<string, PublicLearnerProfile>();
    for (const p of publicProfiles) {
      map.set(p.uid, p);
    }
    return map;
  }, [publicProfiles]);

  const resolveMemberInfo = (
    uid: string,
    fallbackName?: string,
    fallbackAvatarUrl?: string
  ) => {
    const isSelf = Boolean(uid && uid === currentUid);
    const peer = profileByUid.get(uid);
    const rawName =
      peer?.fullName ||
      activeRoom?.participantNames?.[uid] ||
      fallbackName ||
      (isSelf ? currentName : 'Student');
    const name = sanitizePublicDisplayName(rawName);
    const handle = formatPublicHandle(peer?.privacy?.username, name, uid);
    const avatarUrl =
      peer?.avatarUrl ||
      fallbackAvatarUrl ||
      (isSelf ? profile?.avatarUrl : undefined) ||
      '';
    const isOwner = Boolean(activeRoom?.type === 'group' && activeRoom.createdBy === uid);
    const isAdmin = peer?.role === 'admin';
    return { uid, name, handle, avatarUrl, isSelf, isOwner, isAdmin, peer };
  };

  const reactionsModalMessage = useMemo(
    () =>
      reactionsModalMsgId
        ? messages.find((m) => m.id === reactionsModalMsgId) || null
        : null,
    [messages, reactionsModalMsgId]
  );

  const openNewDirectChatModal = () => {
    setChatError(null);
    if (!unlockStatus.canUseDirectMessages) {
      setLockedFeatureModal('dm');
      return;
    }
    setDirectChatQuery('');
    setNewDirectChatOpen(true);
  };

  const openNewGroupModal = () => {
    setChatError(null);
    if (!unlockStatus.canCreateGroups) {
      setLockedFeatureModal('group');
      return;
    }
    setNewGroupOpen(true);
  };

  const handleMessagePeer = async (peer: PublicLearnerProfile) => {
    if (!firebaseUser || peer.uid === currentUid) return;
    setChatError(null);
    const hasExistingDirectRoom = chatRooms.some(
      (r) =>
        r.type === 'direct' &&
        r.participantIds.includes(currentUid) &&
        r.participantIds.includes(peer.uid)
    );
    if (!hasExistingDirectRoom && !unlockStatus.canUseDirectMessages) {
      setInspectPeer(null);
      setLockedFeatureModal('dm');
      return;
    }
    try {
      const room = await openDirectChat({ uid: peer.uid, fullName: peer.fullName });
      // Unhide if previously removed from the user's list
      if (hiddenRoomsByRoom[room.id]) {
        const nextHidden = { ...hiddenRoomsByRoom };
        delete nextHidden[room.id];
        setHiddenRoomsByRoom(nextHidden);
        writeLocalStringMap(hiddenStorageKey, nextHidden);
      }
      setInspectPeer(null);
      setActiveRoomId(room.id);
      setActiveTab('chats');
    } catch (err) {
      setChatError(
        formatChatErrorMessage(
          err,
          'Unable to start conversation',
          t.community.deleteMessagePermissionError
        )
      );
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !groupName.trim()) return;
    if (!unlockStatus.canCreateGroups) {
      setNewGroupOpen(false);
      setLockedFeatureModal('group');
      return;
    }
    setChatError(null);
    setCreatingGroup(true);
    try {
      const members = selectedMemberIds
        .map((uid) => publicProfiles.find((p) => p.uid === uid))
        .filter((p): p is PublicLearnerProfile => Boolean(p))
        .map((p) => ({ uid: p.uid, fullName: p.fullName }));

      const room = await createGroupChatRoom({
        creatorUid: currentUid,
        creatorName: currentName,
        name: groupName.trim(),
        description: groupDesc.trim(),
        members,
      });
      setNewGroupOpen(false);
      setGroupName('');
      setGroupDesc('');
      setSelectedMemberIds([]);
      setActiveRoomId(room.id);
      setActiveTab('chats');
    } catch (err) {
      setChatError(
        formatChatErrorMessage(
          err,
          'Unable to create group chat',
          t.community.deleteMessagePermissionError
        )
      );
    } finally {
      setCreatingGroup(false);
    }
  };

  const handleAttachFile = async (file: File | null | undefined) => {
    if (!file) return;
    setChatError(null);
    setAttachingImage(true);
    try {
      const compressed = await compressChatScreenshot(file);
      setStagedAttachment({
        dataUrl: compressed.dataUrl,
        mimeType: compressed.mimeType,
        name: file.name || 'screenshot.webp',
      });
    } catch (err) {
      setChatError(
        formatChatErrorMessage(
          err,
          'Could not attach screenshot.',
          t.community.deleteMessagePermissionError
        )
      );
    } finally {
      setAttachingImage(false);
    }
  };

  const handleComposerPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          void handleAttachFile(file);
          return;
        }
      }
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !activeRoom ||
      !firebaseUser ||
      (!messageDraft.trim() && !stagedAttachment) ||
      sendingMsg ||
      attachingImage
    ) {
      return;
    }
    const nowMs = Date.now();
    if (nowMs - lastSentAtRef.current < 800) {
      setChatError(t.community.sendTooFastError);
      return;
    }
    const text = messageDraft.trim();
    const attachmentToSend = stagedAttachment;
    setMessageDraft('');
    setStagedAttachment(null);
    setEmojiPickerOpen(false);
    setSendingMsg(true);
    setChatError(null);
    lastSentAtRef.current = nowMs;
    try {
      await sendChatMessageDoc({
        roomId: activeRoom.id,
        senderId: currentUid,
        senderName: currentName,
        senderAvatarUrl: profile?.avatarUrl,
        text,
        ...(attachmentToSend
          ? {
              attachment: {
                dataUrl: attachmentToSend.dataUrl,
                mimeType: attachmentToSend.mimeType,
              },
            }
          : {}),
      });
    } catch (err) {
      setMessageDraft(text);
      if (attachmentToSend) setStagedAttachment(attachmentToSend);
      setChatError(
        formatChatErrorMessage(
          err,
          'Unable to send message',
          t.community.deleteMessagePermissionError
        )
      );
    } finally {
      setSendingMsg(false);
    }
  };

  const handleToggleReaction = async (msg: ChatMessage, emoji: string) => {
    if (!activeRoom || !firebaseUser) return;
    setActiveReactionMsgId(null);
    const nextReactions = computeNextMessageReactions(msg.reactions, emoji, currentUid);
    // Optimistic UI update for snappy feedback
    setMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, reactions: nextReactions } : m))
    );
    try {
      await toggleChatMessageReactionDoc({
        roomId: activeRoom.id,
        messageId: msg.id,
        reactions: nextReactions,
      });
    } catch (err) {
      // Revert on failure
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, reactions: msg.reactions } : m))
      );
      setChatError(
        formatChatErrorMessage(
          err,
          'Unable to react to this message.',
          t.community.deleteMessagePermissionError
        )
      );
    }
  };

  const handleClearConversation = () => {
    if (!activeRoom || !firebaseUser) return;
    const nowIso = new Date().toISOString();
    const next = { ...clearedAtByRoom, [activeRoom.id]: nowIso };
    setClearedAtByRoom(next);
    writeLocalStringMap(clearedStorageKey, next);
    setConfirmClearOpen(false);
    setRoomMenuOpen(false);
  };

  const handleConfirmDeleteConversation = () => {
    const target = confirmDeleteRoom;
    if (!target || !firebaseUser) return;
    const nowIso = new Date().toISOString();
    const nextHidden = { ...hiddenRoomsByRoom, [target.id]: nowIso };
    const nextCleared = { ...clearedAtByRoom, [target.id]: nowIso };
    setHiddenRoomsByRoom(nextHidden);
    setClearedAtByRoom(nextCleared);
    writeLocalStringMap(hiddenStorageKey, nextHidden);
    writeLocalStringMap(clearedStorageKey, nextCleared);
    markChatRoomRead(target.id, nowIso);
    if (activeRoomId === target.id) {
      setActiveRoomId(null);
    }
    setConfirmDeleteRoom(null);
    setRoomMenuOpen(false);
  };

  const handleDeleteMessage = async (msgId: string) => {
    if (!activeRoom || !firebaseUser) return;
    setChatError(null);
    try {
      await deleteChatMessageDoc({ roomId: activeRoom.id, messageId: msgId });
      setPendingDeleteMsgId(null);
    } catch (err) {
      setPendingDeleteMsgId(null);
      setChatError(
        formatChatErrorMessage(
          err,
          'Unable to delete message',
          t.community.deleteMessagePermissionError
        )
      );
    }
  };

  const handleAddMembers = async () => {
    if (!activeRoom || !isGroupOwner || addMemberIds.length === 0 || groupActionBusy) return;
    setGroupActionBusy(true);
    setChatError(null);
    try {
      const members = addMemberIds
        .map((uid) => publicProfiles.find((p) => p.uid === uid))
        .filter((p): p is PublicLearnerProfile => Boolean(p))
        .map((p) => ({ uid: p.uid, fullName: p.fullName }));
      await addMembersToGroupChatRoom(activeRoom, currentUid, members);
      setAddMembersOpen(false);
      setAddMemberIds([]);
    } catch (err) {
      setChatError(
        formatChatErrorMessage(
          err,
          'Unable to add members',
          t.community.deleteMessagePermissionError
        )
      );
    } finally {
      setGroupActionBusy(false);
    }
  };

  const handleRemoveMember = async (targetUid: string) => {
    if (!activeRoom || !isGroupOwner || groupActionBusy) return;
    setGroupActionBusy(true);
    setChatError(null);
    try {
      await removeMemberFromGroupChatRoom(activeRoom, currentUid, targetUid);
    } catch (err) {
      setChatError(
        formatChatErrorMessage(
          err,
          'Unable to remove member',
          t.community.deleteMessagePermissionError
        )
      );
    } finally {
      setGroupActionBusy(false);
    }
  };

  const handleDeleteGroup = async () => {
    if (!activeRoom || !isGroupOwner || groupActionBusy) return;
    setGroupActionBusy(true);
    setChatError(null);
    try {
      await deleteGroupChatRoom(activeRoom, currentUid);
      setConfirmDeleteGroupOpen(false);
      setMembersModalOpen(false);
      setRoomMenuOpen(false);
      setActiveRoomId(null);
    } catch (err) {
      setChatError(
        formatChatErrorMessage(
          err,
          'Unable to delete group',
          t.community.deleteMessagePermissionError
        )
      );
    } finally {
      setGroupActionBusy(false);
    }
  };

  const handleLeaveGroup = async (room: ChatRoom) => {
    if (!firebaseUser || groupActionBusy) return;
    if (room.createdBy === firebaseUser.uid) {
      setConfirmDeleteGroupOpen(true);
      return;
    }
    setGroupActionBusy(true);
    setChatError(null);
    setRoomMenuOpen(false);
    try {
      await leaveGroupChatRoom(room, firebaseUser.uid);
      if (activeRoomId === room.id) {
        setActiveRoomId(null);
      }
    } catch (err) {
      setChatError(
        formatChatErrorMessage(
          err,
          'Unable to leave group',
          t.community.deleteMessagePermissionError
        )
      );
    } finally {
      setGroupActionBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold">{t.community.title}</h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {t.community.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="h-9 px-2.5 sm:px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Sliders className="w-3.5 h-3.5 shrink-0" />
            <span>{t.settingsExt.tabPrivacy}</span>
          </button>

          <button
            type="button"
            onClick={openNewDirectChatModal}
            title={
              unlockStatus.canUseDirectMessages
                ? t.community.newChatButton
                : `${t.community.featureLockedTitle} (${unlockStatus.dmProgress.current}/${unlockStatus.dmProgress.required})`
            }
            className={`h-9 px-3 sm:px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              unlockStatus.canUseDirectMessages
                ? 'border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-950/70 text-blue-700 dark:text-blue-300'
                : 'border border-dashed border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400'
            }`}
          >
            {unlockStatus.canUseDirectMessages ? (
              <MessageCircle className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Lock className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{t.community.newChatButton}</span>
            {!unlockStatus.canUseDirectMessages && (
              <span className="font-mono text-[10px] opacity-80">
                {unlockStatus.dmProgress.current}/{unlockStatus.dmProgress.required}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={openNewGroupModal}
            title={
              unlockStatus.canCreateGroups
                ? t.community.newGroupButton
                : `${t.community.featureLockedTitle} (${unlockStatus.groupProgress.current}/${unlockStatus.groupProgress.required})`
            }
            className={`h-9 px-3 sm:px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              unlockStatus.canCreateGroups
                ? 'bg-blue-600 hover:bg-blue-700 text-white'
                : 'border border-dashed border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400'
            }`}
          >
            {unlockStatus.canCreateGroups ? (
              <Plus className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Lock className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{t.community.newGroupButton}</span>
            {!unlockStatus.canCreateGroups && (
              <span className="font-mono text-[10px] opacity-80">
                {unlockStatus.groupProgress.current}/{unlockStatus.groupProgress.required}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Tab Switcher */}
      <div className="inline-flex flex-wrap max-w-full gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70">
        <button
          type="button"
          onClick={() => setActiveTab('learners')}
          className={`h-8 px-3 sm:px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
            activeTab === 'learners'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          <Users className="w-3.5 h-3.5 shrink-0" />
          <span>
            {t.community.learnersTab} ({otherPeers.length})
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('chats')}
          className={`h-8 px-3 sm:px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
            activeTab === 'chats'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5 shrink-0" />
          <span>
            {t.community.chatsTab} ({visibleChatRooms.length})
          </span>
          {visibleUnreadCount > 0 && (
            <span
              aria-label={`${visibleUnreadCount} ${t.community.unreadMessagesLabel}`}
              className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold inline-flex items-center justify-center leading-none"
            >
              {formatUnreadBadge(visibleUnreadCount)}
            </span>
          )}
        </button>
      </div>

      {chatError && (
        <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
          {chatError}
        </div>
      )}

      {/* TAB 1: LEARNERS DIRECTORY */}
      {activeTab === 'learners' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.community.searchLearnersPlaceholder}
                className="w-full h-10 ps-9 pe-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <select
                value={peerSort}
                onChange={(e) => setPeerSort(e.target.value as 'recent' | 'xp' | 'name')}
                aria-label={t.learning.sortOrder}
                className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                <option value="recent">{t.community.sortRecentActive}</option>
                <option value="xp">{t.community.sortMostXp}</option>
                <option value="name">{t.community.sortNameAz}</option>
              </select>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {filteredPeers.length} {t.community.peersCountLabel}
              </span>
            </div>
          </div>

          {filteredPeers.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center text-sm text-slate-500">
              {otherPeers.length === 0 && !searchQuery.trim()
                ? t.community.noOtherLearnersYet
                : t.common.noResults}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {visiblePeers.map((peer) => {
                const canDm = peer.privacy.allowDirectMessages;
                const safePeerName = sanitizePublicDisplayName(peer.fullName);
                const peerHandle = formatPublicHandle(peer.privacy?.username, safePeerName, peer.uid);
                return (
                  <article
                    key={peer.uid}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col justify-between shadow-xs hover:border-blue-300 dark:hover:border-blue-800 transition-colors"
                  >
                    <div>
                      {/* Mini Banner */}
                      <div className="h-16 bg-gradient-to-r from-blue-600/85 via-indigo-600/85 to-sky-500/85 relative">
                        {peer.bannerUrl && (
                          <img
                            src={peer.bannerUrl}
                            alt={`${safePeerName} banner`}
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>

                      <div className="p-4 pt-0 -mt-7 relative space-y-3">
                        {/* Avatar & Name */}
                        <div className="flex items-end justify-between gap-2">
                          <div className="w-14 h-14 rounded-2xl border-4 border-white dark:border-slate-900 bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-lg font-bold overflow-hidden shadow-xs shrink-0">
                            {peer.avatarUrl ? (
                              <img
                                src={peer.avatarUrl}
                                alt={safePeerName}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span>{safePeerName.charAt(0).toUpperCase()}</span>
                            )}
                          </div>
                          {peer.role === 'admin' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-900 dark:bg-blue-500/20 text-white dark:text-blue-300 text-[10px] font-semibold">
                              <ShieldCheck className="w-3 h-3" />
                              <span>{t.community.adminResponderLabel}</span>
                            </span>
                          )}
                        </div>

                        <div>
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <h2 className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100 truncate">
                              {safePeerName}
                            </h2>
                            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {peerHandle}
                            </span>
                          </div>
                          {peer.privacy.showBioAndCareer ? (
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {peer.bio ||
                                [peer.careerInfo?.jobTitle, peer.careerInfo?.company]
                                  .filter(Boolean)
                                  .join(' @ ') ||
                                '—'}
                            </p>
                          ) : (
                            <p className="text-[11px] text-slate-400 inline-flex items-center gap-1 mt-0.5">
                              <Lock className="w-3 h-3" />
                              <span>{t.community.hiddenByLearner}</span>
                            </p>
                          )}
                        </div>

                        {/* Progress Section */}
                        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 p-3 space-y-2">
                          {peer.privacy.showLearningProgress ? (
                            <>
                              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                                <span className="font-semibold text-blue-600 dark:text-blue-400">
                                  {t.common.level} {peer.level ?? 1} · {peer.totalXp ?? 0}{' '}
                                  {t.common.xp}
                                </span>
                                <span className="text-amber-600 dark:text-amber-400 inline-flex items-center gap-1">
                                  <Flame className="w-3 h-3" />
                                  <span>{peer.streakDays ?? 0}d</span>
                                </span>
                              </div>
                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                                  <span>{t.community.overallProgressLabel}</span>
                                  <span>{peer.overallProgressPercent ?? 0}%</span>
                                </div>
                                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                                  <div
                                    className="h-full bg-blue-600 transition-all"
                                    style={{
                                      width: `${Math.min(100, peer.overallProgressPercent ?? 0)}%`,
                                    }}
                                  />
                                </div>
                              </div>
                            </>
                          ) : (
                            <p className="text-[11px] text-slate-400 inline-flex items-center gap-1.5">
                              <Lock className="w-3 h-3 shrink-0" />
                              <span>
                                {t.community.overallProgressLabel}: {t.community.hiddenByLearner}
                              </span>
                            </p>
                          )}
                        </div>

                        {/* Currently Learning */}
                        <div className="text-xs space-y-1">
                          <p className="text-[11px] font-medium text-slate-400">
                            {t.community.learningNowLabel}
                          </p>
                          {peer.privacy.showCurrentlyLearning ? (
                            peer.currentCourseTitle ? (
                              <div className="flex items-start gap-1.5 text-slate-700 dark:text-slate-200">
                                <BookOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                                <div className="min-w-0">
                                  <p className="font-semibold truncate">{peer.currentCourseTitle}</p>
                                  {peer.currentLessonTitle && (
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                      {peer.currentLessonTitle}
                                    </p>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <p className="text-slate-400">—</p>
                            )
                          ) : (
                            <p className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                              <Lock className="w-3 h-3" />
                              <span>{t.community.hiddenByLearner}</span>
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Footer Buttons */}
                    <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setInspectPeer(peer)}
                        className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                      >
                        {t.community.viewPeerProfile}
                      </button>

                      {(() => {
                        const hasExistingDirectRoom = chatRooms.some(
                          (r) =>
                            r.type === 'direct' &&
                            r.participantIds.includes(currentUid) &&
                            r.participantIds.includes(peer.uid)
                        );
                        const dmLockedForUser =
                          canDm && !hasExistingDirectRoom && !unlockStatus.canUseDirectMessages;
                        return (
                          <button
                            type="button"
                            disabled={!canDm}
                            title={
                              !canDm
                                ? t.community.dmDisabledNotice
                                : dmLockedForUser
                                ? `${t.community.featureLockedTitle} (${unlockStatus.dmProgress.current}/${unlockStatus.dmProgress.required})`
                                : t.community.messagePeer
                            }
                            onClick={() => void handleMessagePeer(peer)}
                            className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                              !canDm
                                ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                                : dmLockedForUser
                                ? 'border border-dashed border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-pointer'
                                : 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer'
                            }`}
                          >
                            {dmLockedForUser ? (
                              <Lock className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>
                              {!canDm ? t.community.hiddenByLearner : t.community.messagePeer}
                            </span>
                            {dmLockedForUser && (
                              <span className="font-mono text-[10px] opacity-80">
                                {unlockStatus.dmProgress.current}/{unlockStatus.dmProgress.required}
                              </span>
                            )}
                          </button>
                        );
                      })()}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {filteredPeers.length > visiblePeers.length && (
            <div className="flex flex-col items-center gap-2 pt-2">
              <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {t.community.showingLearnersOf} {visiblePeers.length} {t.community.ofLabel}{' '}
                {filteredPeers.length} {t.community.peersCountLabel}
              </p>
              <button
                type="button"
                onClick={() => setVisiblePeerCount((c) => c + 12)}
                className="h-9 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
              >
                {t.community.showMoreLearners} ({filteredPeers.length - visiblePeers.length})
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CONVERSATIONS & GROUPS */}
      {activeTab === 'chats' && (
        <div className="space-y-4">
          {(!unlockStatus.canUseDirectMessages || !unlockStatus.canCreateGroups) && (
            <div className="rounded-2xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5 min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {t.community.featureLockedTitle}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {!unlockStatus.canUseDirectMessages
                      ? t.community.dmLockedBody
                      : t.community.groupLockedBody}{' '}
                    <span className="font-mono tabular-nums font-semibold">
                      ({unlockStatus.dmProgress.current}/{unlockStatus.dmProgress.required} ·{' '}
                      {unlockStatus.groupProgress.current}/{unlockStatus.groupProgress.required})
                    </span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('achievements')}
                className="h-8 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold shrink-0 self-start sm:self-center cursor-pointer"
              >
                {t.community.viewAchievementsCta}
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[520px]">
          {/* Room List */}
          <div
            className={`lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col ${
              activeRoom ? 'hidden lg:flex' : 'flex'
            }`}
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <span className="font-display font-bold text-sm truncate min-w-0">
                {t.community.chatsTab}
              </span>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={openNewDirectChatModal}
                  className={`h-8 px-2.5 rounded-lg text-[11px] sm:text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    unlockStatus.canUseDirectMessages
                      ? 'border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-950/70 text-blue-700 dark:text-blue-300'
                      : 'border border-dashed border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {unlockStatus.canUseDirectMessages ? (
                    <MessageCircle className="w-3 h-3 shrink-0" />
                  ) : (
                    <Lock className="w-3 h-3 shrink-0" />
                  )}
                  <span>{t.community.newChatButton}</span>
                </button>
                <button
                  type="button"
                  onClick={openNewGroupModal}
                  className={`h-8 px-2.5 rounded-lg text-[11px] sm:text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    unlockStatus.canCreateGroups
                      ? 'bg-blue-600 hover:bg-blue-700 text-white'
                      : 'border border-dashed border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {unlockStatus.canCreateGroups ? (
                    <Plus className="w-3 h-3 shrink-0" />
                  ) : (
                    <Lock className="w-3 h-3 shrink-0" />
                  )}
                  <span>{t.community.newGroupButton}</span>
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {visibleChatRooms.length === 0 ? (
                <div className="p-8 text-center space-y-3 text-xs text-slate-500">
                  <MessageSquare className="w-7 h-7 mx-auto text-slate-300 dark:text-slate-600" />
                  <p>{t.community.noRoomsYet}</p>
                  {unlockStatus.canUseDirectMessages ? (
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={openNewDirectChatModal}
                        className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{t.community.newChatButton}</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onNavigate('achievements')}
                      className="h-8 px-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>{t.community.viewAchievementsCta}</span>
                    </button>
                  )}
                </div>
              ) : (
                visibleChatRooms.map((room) => {
                  const selected = room.id === activeRoomId;
                  const title = getRoomDisplayName(room, currentUid);
                  const unread = isChatRoomUnread(room, currentUid, chatLastReadByRoom);
                  const isDuplicateDirect =
                    room.type === 'direct' &&
                    (duplicateDirectNames.get(title.trim().toLowerCase()) || 0) > 1;
                  const peerUid =
                    room.type === 'direct'
                      ? room.participantIds.find((id) => id !== currentUid)
                      : undefined;
                  const peerProfile = peerUid
                    ? publicProfiles.find((p) => p.uid === peerUid)
                    : undefined;
                  const disambiguationTag = isDuplicateDirect && peerUid
                    ? peerProfile
                      ? formatPublicHandle(peerProfile.privacy?.username, title, peerUid)
                      : `#${peerUid.slice(0, 5)}`
                    : null;
                  return (
                    <button
                      key={room.id}
                      type="button"
                      onClick={() => {
                        setActiveRoomId(room.id);
                        markChatRoomRead(room.id, room.lastMessageAt);
                      }}
                      className={`w-full px-4 py-3 text-start flex items-start gap-3 transition-colors ${
                        selected
                          ? 'bg-blue-50/90 dark:bg-blue-950/50'
                          : unread
                          ? 'bg-rose-50/55 dark:bg-rose-950/20 hover:bg-rose-50/80 dark:hover:bg-rose-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div
                        className={`relative w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          room.type === 'group'
                            ? 'bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400'
                            : 'bg-blue-100 dark:bg-blue-950 text-blue-600 dark:text-blue-400'
                        }`}
                      >
                        {room.type === 'group' ? (
                          <Users className="w-4 h-4" />
                        ) : (
                          <MessageCircle className="w-4 h-4" />
                        )}
                        {unread && (
                          <span
                            aria-label={t.community.unreadMessagesLabel}
                            className="absolute -top-0.5 -end-0.5 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-900"
                          />
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p
                              className={`text-xs truncate ${
                                unread
                                  ? 'font-bold text-slate-950 dark:text-white'
                                  : 'font-semibold text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {title}
                            </p>
                            {disambiguationTag && (
                              <span className="text-[10px] font-mono text-slate-400 shrink-0">
                                {disambiguationTag}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {unread && (
                              <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[9px] font-bold leading-none">
                                {t.community.unreadMessagesLabel}
                              </span>
                            )}
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 shrink-0">
                              {room.type === 'group'
                                ? t.community.groupChatBadge
                                : t.community.directChatBadge}
                            </span>
                            {room.type === 'direct' && (
                              <span
                                role="button"
                                tabIndex={0}
                                aria-label={t.community.deleteConversation}
                                title={t.community.deleteConversation}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setConfirmDeleteRoom(room);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    setConfirmDeleteRoom(room);
                                  }
                                }}
                                className="p-1 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                              >
                                <Trash2 className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                        </div>
                        <p
                          className={`text-[11px] truncate ${
                            unread
                              ? 'font-medium text-slate-800 dark:text-slate-200'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {formatRoomLastMessagePreview(room, currentUid, t.community.youLabel) ||
                            room.description ||
                            `${room.participantIds.length} ${t.community.participantsLabel}`}
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Active Conversation Pane */}
          <div
            className={`lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col min-h-[480px] ${
              activeRoom ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {!activeRoom ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3 text-slate-500">
                {!unlockStatus.canUseDirectMessages && !unlockStatus.canCreateGroups ? (
                  <>
                    <div className="p-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                      <Lock className="w-7 h-7" />
                    </div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {t.community.featureLockedTitle}
                    </p>
                    <p className="text-xs max-w-sm leading-relaxed">
                      {t.community.dmLockedBody}
                    </p>
                    <button
                      type="button"
                      onClick={() => onNavigate('achievements')}
                      className="h-9 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold cursor-pointer mt-1"
                    >
                      {t.community.viewAchievementsCta}
                    </button>
                  </>
                ) : (
                  <>
                    <MessageSquare className="w-9 h-9 text-slate-300 dark:text-slate-700" />
                    <p className="text-sm">{t.community.selectConversationHint}</p>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={openNewDirectChatModal}
                        className={`h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                          unlockStatus.canUseDirectMessages
                            ? 'bg-blue-600 hover:bg-blue-700 text-white'
                            : 'border border-dashed border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {unlockStatus.canUseDirectMessages ? (
                          <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <Lock className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{t.community.newChatButton}</span>
                      </button>
                      <button
                        type="button"
                        onClick={openNewGroupModal}
                        className={`h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                          unlockStatus.canCreateGroups
                            ? 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'
                            : 'border border-dashed border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {unlockStatus.canCreateGroups ? (
                          <Plus className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <Lock className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{t.community.newGroupButton}</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <>
                {/* Modern Room Header */}
                <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/80 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => setActiveRoomId(null)}
                      className="lg:hidden w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center shrink-0"
                      aria-label={t.common.back}
                    >
                      <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
                    </button>
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 font-bold text-xs ${
                        activeRoom.type === 'group'
                          ? 'bg-gradient-to-br from-indigo-500 to-blue-600 text-white'
                          : 'bg-gradient-to-br from-blue-500 to-cyan-500 text-white'
                      }`}
                    >
                      {activeRoom.type === 'group' ? (
                        <Users className="w-4 h-4" />
                      ) : (
                        getRoomDisplayName(activeRoom, currentUid).charAt(0).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="font-display font-bold text-sm truncate">
                          {getRoomDisplayName(activeRoom, currentUid)}
                        </h3>
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/70 dark:border-emerald-900 text-[10px] font-medium text-emerald-700 dark:text-emerald-300 shrink-0">
                          <Lock className="w-2.5 h-2.5 shrink-0" />
                          <span>{t.community.privateRoomBadge}</span>
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 truncate">
                        {activeRoom.participantIds.length} {t.community.participantsLabel}
                        {activeRoom.description ? ` · ${activeRoom.description}` : ''}
                      </p>
                    </div>
                  </div>

                  {/* Header Actions + Smart Overflow Menu */}
                  <div className="relative flex items-center gap-1.5 shrink-0">
                    {activeRoom.type === 'group' && (
                      <button
                        type="button"
                        onClick={() => setMembersModalOpen(true)}
                        className="hidden sm:inline-flex h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-medium items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                      >
                        <Users className="w-3.5 h-3.5 shrink-0" />
                        <span>{t.community.manageMembers}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setRoomMenuOpen((v) => !v)}
                      aria-label="Conversation options"
                      className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 transition-colors"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>

                    {roomMenuOpen && (
                      <>
                        <div
                          className="fixed inset-0 z-20"
                          onClick={() => setRoomMenuOpen(false)}
                          aria-hidden="true"
                        />
                        <div className="absolute end-0 top-10 z-30 w-52 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1.5 text-xs">
                          {activeRoom.type === 'group' && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setRoomMenuOpen(false);
                                  setMembersModalOpen(true);
                                }}
                                className="w-full px-3 py-2 text-start flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                <Users className="w-3.5 h-3.5 text-slate-500" />
                                <span>{t.community.manageMembers}</span>
                              </button>
                              {isGroupOwner && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRoomMenuOpen(false);
                                    setAddMemberIds([]);
                                    setAddMembersOpen(true);
                                  }}
                                  className="w-full px-3 py-2 text-start flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                                >
                                  <UserPlus className="w-3.5 h-3.5 text-blue-500" />
                                  <span>{t.community.addMembers}</span>
                                </button>
                              )}
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setRoomMenuOpen(false);
                              setConfirmClearOpen(true);
                            }}
                            className="w-full px-3 py-2 text-start flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Eraser className="w-3.5 h-3.5 text-amber-500" />
                            <span>{t.community.clearConversation}</span>
                          </button>

                          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

                          {activeRoom.type === 'group' ? (
                            isGroupOwner ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setRoomMenuOpen(false);
                                  setConfirmDeleteGroupOpen(true);
                                }}
                                className="w-full px-3 py-2 text-start flex items-center gap-2 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>{t.community.deleteGroup}</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={groupActionBusy}
                                onClick={() => void handleLeaveGroup(activeRoom)}
                                className="w-full px-3 py-2 text-start flex items-center gap-2 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50"
                              >
                                <LeaveIcon className="w-3.5 h-3.5" />
                                <span>{t.community.leaveGroup}</span>
                              </button>
                            )
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setRoomMenuOpen(false);
                                setConfirmDeleteRoom(activeRoom);
                              }}
                              className="w-full px-3 py-2 text-start flex items-center gap-2 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{t.community.deleteConversation}</span>
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Message Feed */}
                <div className="flex-1 p-4 overflow-y-auto space-y-3 max-h-[440px] bg-gradient-to-b from-slate-50/40 via-white to-white dark:from-slate-950/30 dark:via-slate-900 dark:to-slate-900">
                  {loadingMessages ? (
                    <div className="flex items-center justify-center gap-2 text-xs text-slate-400 py-10">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{t.community.loadingMessages}</span>
                    </div>
                  ) : visibleMessages.length === 0 ? (
                    <div className="flex flex-col items-center justify-center text-center py-12 space-y-2">
                      <div className="w-11 h-11 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                        <MessageCircle className="w-5 h-5" />
                      </div>
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        {t.community.conversationEmptyCleared}
                      </p>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500">
                        {t.community.screenshot24hNotice}
                      </p>
                    </div>
                  ) : (
                    visibleMessages.map((msg, idx) => {
                      const mine = msg.senderId === currentUid;
                      const prevMsg = idx > 0 ? visibleMessages[idx - 1] : null;
                      const currentDay = formatChatDayLabel(
                        msg.createdAt,
                        t.community.todayLabel,
                        t.community.yesterdayLabel
                      );
                      const prevDay = prevMsg
                        ? formatChatDayLabel(
                            prevMsg.createdAt,
                            t.community.todayLabel,
                            t.community.yesterdayLabel
                          )
                        : '';
                      const showDayDivider = Boolean(currentDay && currentDay !== prevDay);
                      const hasAttachmentMeta = Boolean(
                        msg.attachmentDataUrl ||
                          msg.attachmentExpiresAt ||
                          msg.attachmentExpiresAtMs ||
                          msg.attachmentExpired
                      );
                      const attachmentExpired = hasAttachmentMeta && isChatAttachmentExpired(msg);
                      const expiryLabel = formatAttachmentExpiryLabel(
                        msg.attachmentExpiresAtMs,
                        msg.attachmentExpiresAt
                      );
                      const reactionEntries = Object.entries(msg.reactions || {}).filter(
                        ([, uids]) => Array.isArray(uids) && uids.length > 0
                      );

                      return (
                        <React.Fragment key={msg.id}>
                          {showDayDivider && (
                            <div className="flex items-center justify-center py-1">
                              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                                {currentDay}
                              </span>
                            </div>
                          )}

                          <div
                            className={`group/msg flex flex-col ${
                              mine ? 'items-end' : 'items-start'
                            }`}
                          >
                            <div
                              className={`flex items-end gap-1.5 max-w-[88%] sm:max-w-[75%] ${
                                mine ? 'flex-row-reverse' : 'flex-row'
                              }`}
                            >
                              {!mine && activeRoom.type === 'group' && (() => {
                                const senderInfo = resolveMemberInfo(
                                  msg.senderId,
                                  msg.senderName,
                                  msg.senderAvatarUrl
                                );
                                return (
                                  <button
                                    type="button"
                                    disabled={!senderInfo.peer}
                                    onClick={() => {
                                      if (senderInfo.peer) setInspectPeer(senderInfo.peer);
                                    }}
                                    title={`${senderInfo.name} (${senderInfo.handle})`}
                                    className={`w-7 h-7 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 mb-0.5 overflow-hidden ring-1 ring-black/5 dark:ring-white/10 ${
                                      senderInfo.peer ? 'hover:opacity-85 cursor-pointer' : 'cursor-default'
                                    } ${getChatAvatarColorClass(msg.senderId)}`}
                                  >
                                    {senderInfo.avatarUrl ? (
                                      <img
                                        src={senderInfo.avatarUrl}
                                        alt={senderInfo.name}
                                        referrerPolicy="no-referrer"
                                        className="w-full h-full object-cover"
                                      />
                                    ) : (
                                      <span>{senderInfo.name.charAt(0).toUpperCase()}</span>
                                    )}
                                  </button>
                                );
                              })()}

                              <div
                                className={`rounded-2xl px-3.5 py-2.5 space-y-1.5 shadow-2xs ${
                                  mine
                                    ? 'bg-gradient-to-br from-blue-600 to-indigo-600 text-white rounded-be-xs'
                                    : 'bg-white dark:bg-slate-800 border border-slate-200/75 dark:border-slate-700/80 text-slate-900 dark:text-slate-100 rounded-bs-xs'
                                }`}
                              >
                                {!mine && (() => {
                                  const senderInfo = resolveMemberInfo(
                                    msg.senderId,
                                    msg.senderName,
                                    msg.senderAvatarUrl
                                  );
                                  return (
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <button
                                        type="button"
                                        disabled={!senderInfo.peer}
                                        onClick={() => {
                                          if (senderInfo.peer) setInspectPeer(senderInfo.peer);
                                        }}
                                        className={`text-[11px] font-semibold text-blue-600 dark:text-blue-400 ${
                                          senderInfo.peer ? 'hover:underline cursor-pointer' : 'cursor-default'
                                        }`}
                                      >
                                        {senderInfo.name}
                                      </button>
                                      {activeRoom.type === 'group' && (
                                        <>
                                          <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500">
                                            {senderInfo.handle}
                                          </span>
                                          {senderInfo.isOwner && (
                                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 text-[9px] font-semibold">
                                              <ShieldCheck className="w-2.5 h-2.5" />
                                              <span>{t.community.groupOwnerBadge}</span>
                                            </span>
                                          )}
                                          {senderInfo.isAdmin && !senderInfo.isOwner && (
                                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-slate-900 dark:bg-indigo-500/20 text-white dark:text-indigo-300 text-[9px] font-semibold">
                                              <ShieldCheck className="w-2.5 h-2.5" />
                                              <span>{t.community.adminResponderLabel}</span>
                                            </span>
                                          )}
                                        </>
                                      )}
                                    </div>
                                  );
                                })()}

                                {/* 24h Ephemeral Screenshot */}
                                {hasAttachmentMeta &&
                                  (attachmentExpired || !msg.attachmentDataUrl ? (
                                    <div
                                      className={`flex items-center gap-2 rounded-xl px-3 py-2 text-[11px] border ${
                                        mine
                                          ? 'bg-white/10 border-white/20 text-blue-50'
                                          : 'bg-slate-100 dark:bg-slate-900/60 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                                      }`}
                                    >
                                      <ImageOff className="w-3.5 h-3.5 shrink-0" />
                                      <span>{t.community.screenshotExpiredLabel}</span>
                                    </div>
                                  ) : (
                                    <div className="space-y-1">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setLightboxImage({
                                            dataUrl: msg.attachmentDataUrl!,
                                            expiresLabel: expiryLabel,
                                            senderName: msg.senderName,
                                          })
                                        }
                                        className="block rounded-xl overflow-hidden border border-black/10 dark:border-white/10 hover:opacity-95 transition-opacity"
                                      >
                                        <img
                                          src={msg.attachmentDataUrl}
                                          alt="Shared screenshot"
                                          className="max-h-60 w-auto rounded-xl object-contain bg-black/5"
                                        />
                                      </button>
                                      <div
                                        className={`inline-flex items-center gap-1 text-[10px] font-medium ${
                                          mine ? 'text-blue-100/90' : 'text-amber-600 dark:text-amber-400'
                                        }`}
                                      >
                                        <Clock className="w-2.5 h-2.5 shrink-0" />
                                        <span>{expiryLabel}</span>
                                      </div>
                                    </div>
                                  ))}

                                {msg.text && (
                                  <p className="text-xs sm:text-sm whitespace-pre-wrap break-words leading-relaxed">
                                    {msg.text}
                                  </p>
                                )}

                                <div
                                  className={`flex items-center justify-between gap-3 text-[10px] font-mono ${
                                    mine ? 'text-blue-100/80' : 'text-slate-400'
                                  }`}
                                >
                                  <span>
                                    {new Date(msg.createdAt).toLocaleTimeString([], {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                  {mine &&
                                    (pendingDeleteMsgId === msg.id ? (
                                      <span className="inline-flex items-center gap-1.5 font-sans">
                                        <button
                                          type="button"
                                          onClick={() => void handleDeleteMessage(msg.id)}
                                          className="underline font-semibold text-white hover:text-red-200"
                                        >
                                          {t.common.confirm}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setPendingDeleteMsgId(null)}
                                          className="underline text-blue-100/80 hover:text-white"
                                        >
                                          {t.common.cancel}
                                        </button>
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setPendingDeleteMsgId(msg.id)}
                                        title={t.community.deleteMessage}
                                        aria-label={t.community.deleteMessage}
                                        className="opacity-70 hover:opacity-100 text-blue-100 hover:text-white transition-opacity"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    ))}
                                </div>
                              </div>

                              {/* Hover Quick-React Trigger */}
                              <div className="relative opacity-100 sm:opacity-0 sm:group-hover/msg:opacity-100 transition-opacity shrink-0 mb-1">
                                <button
                                  type="button"
                                  title={t.community.reactLabel}
                                  aria-label={t.community.reactLabel}
                                  onClick={() =>
                                    setActiveReactionMsgId((prev) =>
                                      prev === msg.id ? null : msg.id
                                    )
                                  }
                                  className="w-7 h-7 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300 inline-flex items-center justify-center shadow-2xs"
                                >
                                  <SmilePlus className="w-3.5 h-3.5" />
                                </button>

                                {activeReactionMsgId === msg.id && (
                                  <>
                                    <div
                                      className="fixed inset-0 z-20"
                                      onClick={() => setActiveReactionMsgId(null)}
                                      aria-hidden="true"
                                    />
                                    <div
                                      className={`absolute bottom-8 z-30 flex items-center gap-0.5 px-1.5 py-1 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl ${
                                        mine ? 'end-0' : 'start-0'
                                      }`}
                                    >
                                      {CHAT_QUICK_REACTIONS.map((emoji) => (
                                        <button
                                          key={emoji}
                                          type="button"
                                          onClick={() => void handleToggleReaction(msg, emoji)}
                                          className="w-7 h-7 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-sm flex items-center justify-center transition-transform hover:scale-125"
                                        >
                                          {emoji}
                                        </button>
                                      ))}
                                    </div>
                                  </>
                                )}
                              </div>
                            </div>

                            {/* Reaction Pills with Group Member Avatars & Who-Reacted Trigger */}
                            {reactionEntries.length > 0 && (
                              <div
                                className={`flex flex-wrap items-center gap-1 mt-1 ${
                                  mine ? 'justify-end' : 'justify-start ms-0.5'
                                }`}
                              >
                                {reactionEntries.map(([emoji, uids]) => {
                                  const reactedByMe = uids.includes(currentUid);
                                  const tooltipNames = formatReactionMembersLabel(
                                    uids,
                                    (uid) => {
                                      const info = resolveMemberInfo(uid);
                                      return info.isSelf ? t.community.youLabel : info.name;
                                    }
                                  );
                                  const avatarPreviewUids =
                                    activeRoom.type === 'group' ? uids.slice(0, 3) : [];
                                  return (
                                    <button
                                      key={emoji}
                                      type="button"
                                      title={`${emoji} ${tooltipNames}`}
                                      onClick={() => void handleToggleReaction(msg, emoji)}
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border transition-colors ${
                                        reactedByMe
                                          ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300'
                                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                                      }`}
                                    >
                                      <span>{emoji}</span>
                                      {avatarPreviewUids.length > 0 && (
                                        <span className="inline-flex items-center -space-x-1 rtl:space-x-reverse">
                                          {avatarPreviewUids.map((uid) => {
                                            const m = resolveMemberInfo(uid);
                                            return (
                                              <span
                                                key={uid}
                                                className={`w-3.5 h-3.5 rounded-full text-[7px] font-bold inline-flex items-center justify-center overflow-hidden ring-1 ring-white dark:ring-slate-900 ${getChatAvatarColorClass(
                                                  uid
                                                )}`}
                                              >
                                                {m.avatarUrl ? (
                                                  <img
                                                    src={m.avatarUrl}
                                                    alt={m.name}
                                                    referrerPolicy="no-referrer"
                                                    className="w-full h-full object-cover"
                                                  />
                                                ) : (
                                                  <span>
                                                    {(m.isSelf ? t.community.youLabel : m.name)
                                                      .charAt(0)
                                                      .toUpperCase()}
                                                  </span>
                                                )}
                                              </span>
                                            );
                                          })}
                                        </span>
                                      )}
                                      <span className="font-mono text-[10px] tabular-nums">
                                        {uids.length}
                                      </span>
                                    </button>
                                  );
                                })}

                                <button
                                  type="button"
                                  title={t.community.whoReactedLabel}
                                  aria-label={t.community.whoReactedLabel}
                                  onClick={() => {
                                    setReactionsModalMsgId(msg.id);
                                    setReactionsModalEmoji('ALL');
                                  }}
                                  className="inline-flex items-center gap-1 h-[22px] px-1.5 rounded-full text-[10px] font-medium border border-slate-200/80 dark:border-slate-700/80 bg-white/90 dark:bg-slate-800/90 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:border-blue-300 dark:hover:border-blue-700 transition-colors"
                                >
                                  <Users className="w-2.5 h-2.5" />
                                  <span className="hidden sm:inline">
                                    {t.community.whoReactedLabel}
                                  </span>
                                </button>
                              </div>
                            )}
                          </div>
                        </React.Fragment>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Smart Composer */}
                <div className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2">
                  {/* Staged 24h Screenshot Preview */}
                  {stagedAttachment && (
                    <div className="flex items-center gap-3 p-2 rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/30">
                      <img
                        src={stagedAttachment.dataUrl}
                        alt="Screenshot preview"
                        className="w-12 h-12 rounded-lg object-cover border border-black/10 shrink-0"
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {stagedAttachment.name}
                        </p>
                        <p className="text-[11px] text-amber-700 dark:text-amber-300 inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 shrink-0" />
                          <span>{t.community.screenshot24hNotice}</span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setStagedAttachment(null)}
                        aria-label={t.common.close}
                        className="w-7 h-7 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/50 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  <form
                    onSubmit={(e) => void handleSendMessage(e)}
                    className="relative flex items-center gap-1.5 sm:gap-2"
                  >
                    {/* Hidden Screenshot File Input */}
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        void handleAttachFile(file);
                      }}
                    />

                    {/* Attach Screenshot Button */}
                    <button
                      type="button"
                      disabled={attachingImage || sendingMsg}
                      onClick={() => fileInputRef.current?.click()}
                      title={`${t.community.attachScreenshot} (${t.community.screenshot24hShort})`}
                      aria-label={t.community.attachScreenshot}
                      className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 inline-flex items-center justify-center shrink-0 disabled:opacity-50 transition-colors"
                    >
                      {attachingImage ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <ImagePlus className="w-4 h-4" />
                      )}
                    </button>

                    {/* Emoji Picker Toggle */}
                    <div className="relative shrink-0">
                      <button
                        type="button"
                        onClick={() => setEmojiPickerOpen((v) => !v)}
                        title={t.community.emojiPickerLabel}
                        aria-label={t.community.emojiPickerLabel}
                        className={`w-10 h-10 rounded-xl border inline-flex items-center justify-center transition-colors ${
                          emojiPickerOpen
                            ? 'border-blue-400 bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <Smile className="w-4 h-4" />
                      </button>

                      {emojiPickerOpen && (
                        <>
                          <div
                            className="fixed inset-0 z-20"
                            onClick={() => setEmojiPickerOpen(false)}
                            aria-hidden="true"
                          />
                          <div className="absolute start-0 bottom-12 z-30 w-72 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-2.5 space-y-2">
                            <div className="flex items-center gap-1 border-b border-slate-100 dark:border-slate-800 pb-2">
                              {CHAT_EMOJI_GROUPS.map((grp, i) => (
                                <button
                                  key={grp.label}
                                  type="button"
                                  onClick={() => setEmojiGroupIdx(i)}
                                  className={`px-2 py-1 rounded-lg text-[10px] font-semibold transition-colors ${
                                    emojiGroupIdx === i
                                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400'
                                      : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  {grp.label}
                                </button>
                              ))}
                            </div>
                            <div className="grid grid-cols-5 gap-1 max-h-44 overflow-y-auto">
                              {CHAT_EMOJI_GROUPS[emojiGroupIdx]?.emojis.map((emoji) => (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => setMessageDraft((prev) => `${prev}${emoji}`)}
                                  className="h-9 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-lg flex items-center justify-center transition-transform hover:scale-110"
                                >
                                  {emoji}
                                </button>
                              ))}
                            </div>
                          </div>
                        </>
                      )}
                    </div>

                    <input
                      type="text"
                      maxLength={2000}
                      value={messageDraft}
                      onChange={(e) => setMessageDraft(e.target.value)}
                      onPaste={handleComposerPaste}
                      placeholder={t.community.typeMessagePlaceholder}
                      className="flex-1 min-w-0 h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/70"
                    />
                    <button
                      type="submit"
                      disabled={(!messageDraft.trim() && !stagedAttachment) || sendingMsg || attachingImage}
                      className="h-10 px-3.5 sm:px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                    >
                      {sendingMsg ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      ) : (
                        <Send className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span className="hidden sm:inline">{t.community.sendMessage}</span>
                    </button>
                  </form>

                  <p className="text-[10px] text-slate-400 dark:text-slate-500 flex items-center gap-1 px-1">
                    <Clock className="w-2.5 h-2.5 shrink-0" />
                    <span>{t.community.screenshot24hNotice}</span>
                  </p>
                </div>
              </>
            )}
          </div>
          </div>
        </div>
      )}

      {/* Inspect Peer Profile Modal (Modern Responsive Showcase — Zero Emails) */}
      {inspectPeer && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => setInspectPeer(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="max-w-3xl w-full max-h-[90dvh] overflow-y-auto rounded-2xl shadow-2xl"
          >
            <LearnerProfileShowcase
              uid={inspectPeer.uid}
              fullName={inspectPeer.fullName}
              username={inspectPeer.privacy.username}
              role={inspectPeer.role}
              avatarUrl={inspectPeer.avatarUrl}
              bannerUrl={inspectPeer.bannerUrl}
              bio={inspectPeer.bio}
              description={inspectPeer.description}
              schoolInfo={inspectPeer.schoolInfo}
              careerInfo={inspectPeer.careerInfo}
              certificatesInfo={inspectPeer.certificatesInfo}
              certificateTitles={inspectPeer.certificateTitles}
              certificatesCount={inspectPeer.certificatesCount}
              socialLinks={inspectPeer.socialLinks}
              visibility={inspectPeer.privacy}
              progressSummary={{
                level: inspectPeer.level,
                totalXp: inspectPeer.totalXp,
                streakDays: inspectPeer.streakDays,
                overallProgressPercent: inspectPeer.overallProgressPercent,
                currentCourseTitle: inspectPeer.currentCourseTitle,
                currentLessonTitle: inspectPeer.currentLessonTitle,
              }}
              compactColumns
              onCloseModal={() => setInspectPeer(null)}
              headerAction={
                inspectPeer.uid !== currentUid &&
                inspectPeer.privacy.allowDirectMessages && (() => {
                  const hasExistingDirectRoom = chatRooms.some(
                    (r) =>
                      r.type === 'direct' &&
                      r.participantIds.includes(currentUid) &&
                      r.participantIds.includes(inspectPeer.uid)
                  );
                  const dmLockedForUser =
                    !hasExistingDirectRoom && !unlockStatus.canUseDirectMessages;
                  return (
                    <button
                      type="button"
                      onClick={() => void handleMessagePeer(inspectPeer)}
                      className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        dmLockedForUser
                          ? 'border border-dashed border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400'
                          : 'bg-blue-600 hover:bg-blue-700 text-white'
                      }`}
                    >
                      {dmLockedForUser ? (
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>{t.community.messagePeer}</span>
                    </button>
                  );
                })()
              }
            />
          </div>
        </div>
      )}

      {/* Start Direct Chat Modal */}
      {newDirectChatOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => setNewDirectChatOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="max-w-lg w-full max-h-[90dvh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display font-bold text-base">{t.community.newChatButton}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t.community.selectPeerForChat}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNewDirectChatOpen(false)}
                aria-label={t.common.close}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
              <input
                type="text"
                value={directChatQuery}
                onChange={(e) => setDirectChatQuery(e.target.value)}
                placeholder={t.community.searchLearnersPlaceholder}
                className="w-full h-10 ps-9 pe-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm"
              />
            </div>

            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
              {otherPeers
                .filter((peer) => {
                  const q = directChatQuery.trim().toLowerCase();
                  if (!q) return true;
                  const hay = [
                    peer.fullName,
                    peer.privacy?.username,
                    formatPublicHandle(peer.privacy?.username, peer.fullName, peer.uid),
                    peer.bio,
                  ]
                    .filter(Boolean)
                    .join(' ')
                    .toLowerCase();
                  return hay.includes(q);
                })
                .map((peer) => {
                  const canDm = peer.privacy.allowDirectMessages;
                  const safeName = sanitizePublicDisplayName(peer.fullName);
                  const handle = formatPublicHandle(peer.privacy?.username, safeName, peer.uid);
                  return (
                    <div
                      key={peer.uid}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-xs font-bold overflow-hidden shrink-0">
                          {peer.avatarUrl ? (
                            <img
                              src={peer.avatarUrl}
                              alt={safeName}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span>{safeName.charAt(0).toUpperCase()}</span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">{safeName}</p>
                          <p className="font-mono text-[11px] text-slate-400 truncate">{handle}</p>
                        </div>
                      </div>
                      {(() => {
                        const hasExistingDirectRoom = chatRooms.some(
                          (r) =>
                            r.type === 'direct' &&
                            r.participantIds.includes(currentUid) &&
                            r.participantIds.includes(peer.uid)
                        );
                        const dmLockedForUser =
                          canDm && !hasExistingDirectRoom && !unlockStatus.canUseDirectMessages;
                        return (
                          <button
                            type="button"
                            disabled={!canDm}
                            title={
                              !canDm
                                ? t.community.dmDisabledNotice
                                : dmLockedForUser
                                ? `${t.community.featureLockedTitle} (${unlockStatus.dmProgress.current}/${unlockStatus.dmProgress.required})`
                                : t.community.messagePeer
                            }
                            onClick={() => {
                              setNewDirectChatOpen(false);
                              void handleMessagePeer(peer);
                            }}
                            className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                              !canDm
                                ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                                : dmLockedForUser
                                ? 'border border-dashed border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 cursor-pointer'
                                : 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer'
                            }`}
                          >
                            {dmLockedForUser ? (
                              <Lock className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>
                              {!canDm ? t.community.hiddenByLearner : t.community.messagePeer}
                            </span>
                          </button>
                        );
                      })()}
                    </div>
                  );
                })}
              {otherPeers.length === 0 && (
                <p className="p-4 text-xs text-slate-400 text-center">{t.common.noResults}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Feature Locked Modal (Certificate-gated DM / Group Creation) */}
      {lockedFeatureModal && (() => {
        const progress =
          lockedFeatureModal === 'dm'
            ? unlockStatus.dmProgress
            : unlockStatus.groupProgress;
        return (
          <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400">
                    <Lock className="w-5 h-5" />
                  </span>
                  <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                    {t.community.featureLockedTitle}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setLockedFeatureModal(null)}
                  aria-label={t.common.close}
                  className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {lockedFeatureModal === 'dm'
                  ? t.community.dmLockedBody
                  : t.community.groupLockedBody}
              </p>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  <span>{t.community.progressLabel}</span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {progress.current} / {progress.required}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-blue-600 transition-all duration-500"
                    style={{ width: `${progress.percent}%` }}
                  />
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                  {t.community.vipOverrideHint}
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setLockedFeatureModal(null)}
                  className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {t.common.close}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLockedFeatureModal(null);
                    onNavigate('achievements');
                  }}
                  className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                >
                  {t.community.viewAchievementsCta}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Create Group Modal */}
      {newGroupOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <form
            onSubmit={(e) => void handleCreateGroup(e)}
            className="max-w-lg w-full max-h-[90dvh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display font-bold text-base">{t.community.newGroupButton}</h3>
              <button
                type="button"
                onClick={() => setNewGroupOpen(false)}
                aria-label={t.common.close}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium">{t.community.groupNameLabel}</label>
              <input
                type="text"
                required
                maxLength={120}
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium">{t.community.groupDescLabel}</label>
              <input
                type="text"
                maxLength={500}
                value={groupDesc}
                onChange={(e) => setGroupDesc(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium">{t.community.selectMembersLabel}</label>
              <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                {otherPeers.length === 0 ? (
                  <p className="p-4 text-xs text-slate-400 text-center">{t.common.noResults}</p>
                ) : (
                  otherPeers.map((peer) => {
                    const checked = selectedMemberIds.includes(peer.uid);
                    return (
                      <label
                        key={peer.uid}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                      >
                        <span className="min-w-0 truncate">
                          <span className="font-medium">
                            {sanitizePublicDisplayName(peer.fullName)}
                          </span>{' '}
                          <span className="font-mono text-[11px] text-slate-400">
                            {formatPublicHandle(peer.privacy?.username, peer.fullName, peer.uid)}
                          </span>
                        </span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setSelectedMemberIds((prev) =>
                              e.target.checked
                                ? [...prev, peer.uid]
                                : prev.filter((id) => id !== peer.uid)
                            )
                          }
                          className="w-4 h-4 rounded accent-blue-600"
                        />
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNewGroupOpen(false)}
                className="h-9 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium whitespace-nowrap shrink-0"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={!groupName.trim() || selectedMemberIds.length === 0 || creatingGroup}
                className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                {creatingGroup ? t.common.loading : t.community.createGroupSubmit}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Members Modal */}
      {addMembersOpen && activeRoom && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display font-bold text-base">{t.community.addMembers}</h3>
              <button
                type="button"
                onClick={() => setAddMembersOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
              {otherPeers
                .filter((p) => !activeRoom.participantIds.includes(p.uid))
                .map((peer) => {
                  const checked = addMemberIds.includes(peer.uid);
                  return (
                    <label
                      key={peer.uid}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs cursor-pointer"
                    >
                      <span className="min-w-0 truncate">
                        <span className="font-medium">
                          {sanitizePublicDisplayName(peer.fullName)}
                        </span>{' '}
                        <span className="font-mono text-[11px] text-slate-400">
                          {formatPublicHandle(peer.privacy?.username, peer.fullName, peer.uid)}
                        </span>
                      </span>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setAddMemberIds((prev) =>
                            e.target.checked
                              ? [...prev, peer.uid]
                              : prev.filter((id) => id !== peer.uid)
                          )
                        }
                        className="w-4 h-4 rounded accent-blue-600"
                      />
                    </label>
                  );
                })}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddMembersOpen(false)}
                className="h-9 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium whitespace-nowrap shrink-0"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={addMemberIds.length === 0 || groupActionBusy}
                onClick={() => void handleAddMembers()}
                className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                {t.common.confirm}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Group Members & Permissions Modal */}
      {membersModalOpen && activeRoom && activeRoom.type === 'group' && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => setMembersModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display font-bold text-base">
                {t.community.manageMembers} ({activeRoom.participantIds.length})
              </h3>
              <button
                type="button"
                onClick={() => setMembersModalOpen(false)}
                aria-label={t.common.close}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>{t.community.ownerOnlyGroupHint}</span>
            </p>

            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
              {activeRoom.participantIds.map((uid) => {
                const memberName = sanitizePublicDisplayName(
                  activeRoom.participantNames?.[uid] ||
                    publicProfiles.find((p) => p.uid === uid)?.fullName ||
                    'Student'
                );
                const isCreator = uid === activeRoom.createdBy;
                const canRemove =
                  isGroupOwner && !isCreator && activeRoom.participantIds.length > 2;
                return (
                  <div
                    key={uid}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="font-medium truncate">{memberName}</span>
                      {isCreator && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-[10px] font-semibold shrink-0">
                          <ShieldCheck className="w-2.5 h-2.5" />
                          <span>{t.community.groupOwnerBadge}</span>
                        </span>
                      )}
                    </div>
                    {canRemove && (
                      <button
                        type="button"
                        disabled={groupActionBusy}
                        onClick={() => void handleRemoveMember(uid)}
                        className="h-7 px-2.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 text-[11px] font-medium inline-flex items-center gap-1 disabled:opacity-50 shrink-0"
                      >
                        <UserMinus className="w-3 h-3 shrink-0" />
                        <span>{t.community.removeMember}</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Group Modal */}
      {confirmDeleteGroupOpen && activeRoom && isGroupOwner && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => setConfirmDeleteGroupOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="max-w-sm w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-2xl"
          >
            <h3 className="font-display font-bold text-base text-red-600 dark:text-red-400">
              {t.community.deleteGroup}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {t.community.deleteGroupConfirm}
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={groupActionBusy}
                onClick={() => setConfirmDeleteGroupOpen(false)}
                className="h-9 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={groupActionBusy}
                onClick={() => void handleDeleteGroup()}
                className="h-9 px-4 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>{t.common.confirm}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Clear Chat Modal */}
      {confirmClearOpen && activeRoom && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => setConfirmClearOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="max-w-sm w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-2xl"
          >
            <h3 className="font-display font-bold text-base text-slate-900 dark:text-white inline-flex items-center gap-2">
              <Eraser className="w-4 h-4 text-amber-500" />
              <span>{t.community.clearConversation}</span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {t.community.clearConversationConfirm}
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                className="h-9 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={handleClearConversation}
                className="h-9 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Eraser className="w-3.5 h-3.5 shrink-0" />
                <span>{t.common.confirm}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Direct Conversation Modal */}
      {confirmDeleteRoom && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => setConfirmDeleteRoom(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="max-w-sm w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-2xl"
          >
            <h3 className="font-display font-bold text-base text-red-600 dark:text-red-400">
              {t.community.deleteConversation}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {t.community.deleteConversationConfirm}
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteRoom(null)}
                className="h-9 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteConversation}
                className="h-9 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>{t.common.confirm}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Screenshot Lightbox Modal */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="max-w-4xl w-full flex flex-col items-center gap-3"
          >
            <div className="w-full flex items-center justify-between text-white text-xs">
              <div className="flex items-center gap-2">
                <span className="font-semibold">{lightboxImage.senderName}</span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[10px] font-medium">
                  <Clock className="w-3 h-3" />
                  <span>{lightboxImage.expiresLabel}</span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                aria-label={t.common.close}
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <img
              src={lightboxImage.dataUrl}
              alt="Screenshot preview"
              className="max-h-[82dvh] w-auto rounded-2xl shadow-2xl object-contain"
            />
          </div>
        </div>
      )}
      {/* Message Reactions Breakdown Modal */}
      {reactionsModalMessage && activeRoom && (() => {
        const entries = Object.entries(reactionsModalMessage.reactions || {}).filter(
          ([, uids]) => Array.isArray(uids) && uids.length > 0
        );
        const totalReactions = entries.reduce((sum, [, uids]) => sum + uids.length, 0);
        const rows = entries
          .filter(([emoji]) => reactionsModalEmoji === 'ALL' || reactionsModalEmoji === emoji)
          .flatMap(([emoji, uids]) =>
            uids.map((uid) => ({ emoji, uid, member: resolveMemberInfo(uid) }))
          );

        return (
          <div
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
            onClick={() => setReactionsModalMsgId(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display font-bold text-base inline-flex items-center gap-2">
                  <SmilePlus className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>
                    {t.community.reactionsTitle} ({totalReactions})
                  </span>
                </h3>
                <button
                  type="button"
                  onClick={() => setReactionsModalMsgId(null)}
                  aria-label={t.common.close}
                  className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {reactionsModalMessage.text && (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 px-3 py-2 text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                  <span className="font-semibold text-slate-800 dark:text-slate-100 me-1.5">
                    {resolveMemberInfo(
                      reactionsModalMessage.senderId,
                      reactionsModalMessage.senderName
                    ).isSelf
                      ? t.community.youLabel
                      : resolveMemberInfo(
                          reactionsModalMessage.senderId,
                          reactionsModalMessage.senderName
                        ).name}
                    :
                  </span>
                  {reactionsModalMessage.text}
                </div>
              )}

              {/* Emoji Filter Tabs */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setReactionsModalEmoji('ALL')}
                  className={`h-7 px-2.5 rounded-full text-xs font-semibold border transition-colors ${
                    reactionsModalEmoji === 'ALL'
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                  }`}
                >
                  {t.common.all} ({totalReactions})
                </button>
                {entries.map(([emoji, uids]) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => setReactionsModalEmoji(emoji)}
                    className={`h-7 px-2.5 rounded-full text-xs font-semibold border inline-flex items-center gap-1 transition-colors ${
                      reactionsModalEmoji === emoji
                        ? 'bg-blue-50 dark:bg-blue-950/70 border-blue-400 text-blue-700 dark:text-blue-300'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    <span>{emoji}</span>
                    <span className="font-mono text-[10px] tabular-nums">{uids.length}</span>
                  </button>
                ))}
              </div>

              {/* Reacting Members List */}
              <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                {rows.length === 0 ? (
                  <p className="p-4 text-xs text-slate-400 text-center">
                    {t.community.noReactionsYet}
                  </p>
                ) : (
                  rows.map(({ emoji, uid, member }) => (
                    <div
                      key={`${emoji}-${uid}`}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                    >
                      <button
                        type="button"
                        disabled={!member.peer}
                        onClick={() => {
                          if (member.peer) {
                            setReactionsModalMsgId(null);
                            setInspectPeer(member.peer);
                          }
                        }}
                        className={`flex items-center gap-2.5 min-w-0 text-start ${
                          member.peer ? 'hover:opacity-85 cursor-pointer' : 'cursor-default'
                        }`}
                      >
                        <div
                          className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold overflow-hidden shrink-0 ${getChatAvatarColorClass(
                            uid
                          )}`}
                        >
                          {member.avatarUrl ? (
                            <img
                              src={member.avatarUrl}
                              alt={member.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span>{member.name.charAt(0).toUpperCase()}</span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold truncate">{member.name}</span>
                            {member.isSelf && (
                              <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[9px] font-semibold">
                                {t.community.youLabel}
                              </span>
                            )}
                            {member.isOwner && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 text-[9px] font-semibold">
                                <ShieldCheck className="w-2.5 h-2.5" />
                                <span>{t.community.groupOwnerBadge}</span>
                              </span>
                            )}
                            {member.isAdmin && !member.isOwner && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-slate-900 dark:bg-indigo-500/20 text-white dark:text-indigo-300 text-[9px] font-semibold">
                                <ShieldCheck className="w-2.5 h-2.5" />
                                <span>{t.community.adminResponderLabel}</span>
                              </span>
                            )}
                          </div>
                          <p className="font-mono text-[10px] text-slate-400 truncate">
                            {member.handle}
                          </p>
                        </div>
                      </button>

                      {member.isSelf ? (
                        <button
                          type="button"
                          onClick={() => void handleToggleReaction(reactionsModalMessage, emoji)}
                          title={t.community.tapToRemoveReaction}
                          className="h-8 px-2.5 rounded-lg border border-red-200 dark:border-red-900/70 bg-red-50/70 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-950/60 text-xs inline-flex items-center gap-1.5 shrink-0 transition-colors"
                        >
                          <span className="text-sm leading-none">{emoji}</span>
                          <span className="text-[10px] font-semibold text-red-600 dark:text-red-400">
                            {t.common.delete}
                          </span>
                        </button>
                      ) : (
                        <span className="text-lg leading-none shrink-0">{emoji}</span>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Quick React Bar */}
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t.community.tapToReact}
                </span>
                <div className="flex items-center gap-1">
                  {CHAT_QUICK_REACTIONS.map((emoji) => {
                    const active = Boolean(
                      reactionsModalMessage.reactions?.[emoji]?.includes(currentUid)
                    );
                    return (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => void handleToggleReaction(reactionsModalMessage, emoji)}
                        className={`w-7 h-7 rounded-full text-sm flex items-center justify-center border transition-transform hover:scale-110 ${
                          active
                            ? 'bg-blue-50 dark:bg-blue-950/70 border-blue-400'
                            : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {emoji}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

export function SupportTicketsView() {
  const { t } = useI18n();
  const { firebaseUser, profile, account } = useAuth();
  const { supportTickets } = usePlatform();

  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<SupportTicketCategory>('technical');
  const [priority, setPriority] = useState<SupportTicketPriority>('medium');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedNotice, setSubmittedNotice] = useState(false);
  const [ticketError, setTicketError] = useState<string | null>(null);

  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [replies, setReplies] = useState<SupportTicketReply[]>([]);
  const [replyDraft, setReplyDraft] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const selectedTicket: SupportTicket | null = useMemo(
    () =>
      supportTickets.find((tkt) => tkt.id === selectedTicketId) ||
      supportTickets[0] ||
      null,
    [selectedTicketId, supportTickets]
  );

  useEffect(() => {
    if (!selectedTicket?.id) {
      setReplies([]);
      return;
    }
    const unsub = subscribeSupportTicketReplies(selectedTicket.id, setReplies);
    return () => unsub();
  }, [selectedTicket?.id]);

  const getCategoryLabel = (cat: SupportTicketCategory): string => {
    switch (cat) {
      case 'technical':
        return t.community.catTechnical;
      case 'course_content':
        return t.community.catCourse;
      case 'certificate':
        return t.community.catCertificate;
      case 'account':
        return t.community.catAccount;
      case 'other':
        return t.community.catOther;
    }
  };

  const getStatusLabel = (st: SupportTicketStatus): string => {
    switch (st) {
      case 'open':
        return t.community.statusOpen;
      case 'in_progress':
        return t.community.statusInProgress;
      case 'resolved':
        return t.community.statusResolved;
      case 'closed':
        return t.community.statusClosed;
    }
  };

  const getStatusStyle = (st: SupportTicketStatus): string => {
    switch (st) {
      case 'open':
        return 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300';
      case 'in_progress':
        return 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300';
      case 'resolved':
        return 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300';
      case 'closed':
        return 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400';
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !subject.trim() || !description.trim() || submitting) return;
    setSubmitting(true);
    setSubmittedNotice(false);
    setTicketError(null);
    try {
      const created = await createSupportTicketDoc({
        userId: firebaseUser.uid,
        userName: profile?.fullName || account?.displayName || 'Student',
        userEmail: account?.email,
        subject: subject.trim(),
        category,
        priority,
        description: description.trim(),
      });
      setSubject('');
      setDescription('');
      setSelectedTicketId(created.id);
      setSubmittedNotice(true);
      setTimeout(() => setSubmittedNotice(false), 3500);
    } catch (err) {
      setTicketError(err instanceof Error ? err.message : 'Unable to open support ticket');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !selectedTicket || !replyDraft.trim() || sendingReply) return;
    const text = replyDraft.trim();
    setReplyDraft('');
    setSendingReply(true);
    setTicketError(null);
    try {
      await sendSupportTicketReplyDoc({
        ticket: selectedTicket,
        senderId: firebaseUser.uid,
        senderName: profile?.fullName || account?.displayName || 'Student',
        senderRole: 'student',
        message: text,
      });
    } catch (err) {
      setReplyDraft(text);
      setTicketError(err instanceof Error ? err.message : 'Unable to send reply');
    } finally {
      setSendingReply(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <LifeBuoy className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          <h1 className="font-display text-2xl font-bold">{t.community.supportTitle}</h1>
        </div>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          {t.community.supportSubtitle}
        </p>
      </div>

      {ticketError && (
        <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
          {ticketError}
        </div>
      )}

      {submittedNotice && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{t.community.ticketSubmitted}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Create Ticket + My Tickets List */}
        <div className="lg:col-span-5 space-y-5">
          <form
            onSubmit={(e) => void handleCreateTicket(e)}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4"
          >
            <h2 className="font-display font-bold text-sm">{t.community.newTicketHeading}</h2>

            <div className="space-y-1">
              <label className="block text-xs font-medium">{t.community.ticketSubjectLabel}</label>
              <input
                type="text"
                required
                maxLength={180}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-medium">
                  {t.community.ticketCategoryLabel}
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as SupportTicketCategory)}
                  className="w-full h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  <option value="technical">{t.community.catTechnical}</option>
                  <option value="course_content">{t.community.catCourse}</option>
                  <option value="certificate">{t.community.catCertificate}</option>
                  <option value="account">{t.community.catAccount}</option>
                  <option value="other">{t.community.catOther}</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium">
                  {t.community.ticketPriorityLabel}
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as SupportTicketPriority)}
                  className="w-full h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  <option value="low">{t.community.prioLow}</option>
                  <option value="medium">{t.community.prioMedium}</option>
                  <option value="high">{t.community.prioHigh}</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium">
                {t.community.ticketDescriptionLabel}
              </label>
              <textarea
                rows={4}
                required
                maxLength={3000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm resize-y"
              />
            </div>

            <button
              type="submit"
              disabled={!subject.trim() || !description.trim() || submitting}
              className="w-full h-10 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{submitting ? t.common.loading : t.community.submitTicket}</span>
            </button>
          </form>

          {/* My Tickets List */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-display font-bold text-sm">
              {t.community.myTicketsHeading} ({supportTickets.length})
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
              {supportTickets.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-400">{t.community.noTicketsYet}</p>
              ) : (
                supportTickets.map((tkt) => {
                  const active = selectedTicket?.id === tkt.id;
                  return (
                    <button
                      key={tkt.id}
                      type="button"
                      onClick={() => setSelectedTicketId(tkt.id)}
                      className={`w-full px-4 py-3 text-start space-y-1 transition-colors ${
                        active
                          ? 'bg-blue-50/90 dark:bg-blue-950/50'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {tkt.subject}
                        </p>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${getStatusStyle(
                            tkt.status
                          )}`}
                        >
                          {getStatusLabel(tkt.status)}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 truncate">
                        {getCategoryLabel(tkt.category)} ·{' '}
                        {new Date(tkt.updatedAt).toLocaleDateString()}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Right: Active Ticket Thread */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col min-h-[460px]">
          {!selectedTicket ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-2 text-slate-400">
              <LifeBuoy className="w-8 h-8" />
              <p className="text-xs">{t.community.noTicketsYet}</p>
            </div>
          ) : (
            <>
              <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <h2 className="font-display font-bold text-base break-words">
                      {selectedTicket.subject}
                    </h2>
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${getStatusStyle(
                          selectedTicket.status
                        )}`}
                      >
                        {getStatusLabel(selectedTicket.status)}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {getCategoryLabel(selectedTicket.category)}
                      </span>
                      <span className="font-mono text-slate-400">
                        {new Date(selectedTicket.createdAt).toLocaleString()}
                      </span>
                    </div>
                  </div>

                  {selectedTicket.status !== 'closed' && (
                    <button
                      type="button"
                      onClick={() =>
                        void updateSupportTicketStatusDoc({
                          ticketId: selectedTicket.id,
                          status: 'closed',
                        })
                      }
                      className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      {t.community.closeTicket}
                    </button>
                  )}
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs sm:text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                  {selectedTicket.description}
                </div>
              </div>

              <div className="flex-1 p-4 sm:p-5 space-y-3 overflow-y-auto max-h-80">
                {replies.map((rep) => {
                  const isAdminMsg = rep.senderRole === 'admin';
                  return (
                    <div
                      key={rep.id}
                      className={`p-3 rounded-xl border space-y-1 ${
                        isAdminMsg
                          ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900'
                          : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200/70 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold inline-flex items-center gap-1.5">
                          <span>{rep.senderName}</span>
                          {isAdminMsg && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px]">
                              {t.community.adminResponderLabel}
                            </span>
                          )}
                        </span>
                        <span className="font-mono text-slate-400">
                          {new Date(rep.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                        {rep.message}
                      </p>
                    </div>
                  );
                })}
              </div>

              {selectedTicket.status === 'closed' ? (
                <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 text-center">
                  {t.community.ticketClosedNotice}
                </div>
              ) : (
                <form
                  onSubmit={(e) => void handleSendReply(e)}
                  className="p-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
                >
                  <input
                    type="text"
                    maxLength={2500}
                    value={replyDraft}
                    onChange={(e) => setReplyDraft(e.target.value)}
                    placeholder={t.community.replyPlaceholder}
                    className="flex-1 h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm"
                  />
                  <button
                    type="submit"
                    disabled={!replyDraft.trim() || sendingReply}
                    className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{t.community.sendReply}</span>
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
