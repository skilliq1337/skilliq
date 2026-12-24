import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ChatMessage, ChatRoom, PublicLearnerProfile } from '../../../../packages/shared-core/src/index.ts';
import {
  CHAT_QUICK_REACTIONS,
  computeNextMessageReactions,
  formatRoomLastMessagePreview,
  isChatAttachmentExpired,
} from '../../../../src/shared/chatMedia.ts';
import { formatChatErrorMessage } from '../../../../src/shared/chatUnread.ts';
import { computeUserUnlockStatus } from '../../../../src/shared/unlocks.ts';
import { useMobileApp } from '../context/MobileAppContext.tsx';
import {
  createOrOpenMobileDirectChat,
  deleteMobileChatMessage,
  expireMobileChatAttachment,
  sendMobileChatMessage,
  subscribeMobileChatMessages,
  subscribeMobileChatRooms,
  subscribeMobilePublicProfiles,
  toggleMobileMessageReaction,
} from '../services/mobileFirestore.ts';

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
    user,
    profile,
    unlocks,
    certificates,
    isAdmin,
    resendVerificationEmail,
    refreshVerificationState,
  } = useMobileApp();

  const [tab, setTab] = useState<'chats' | 'learners'>('chats');
  const [peers, setPeers] = useState<PublicLearnerProfile[]>([]);
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [activeRoom, setActiveRoom] = useState<ChatRoom | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [roomError, setRoomError] = useState<string | null>(null);

  const rowDir = isRtl ? 'row-reverse' : 'row';
  const textAlign = isRtl ? 'right' : 'left';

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
            'Conversations require a verified email.',
            'Verify your email to access participant-only conversations.'
          )
        );
      }
    );
    return () => {
      unsubPeers();
      unsubRooms();
    };
  }, [user]);

  useEffect(() => {
    if (!activeRoom || !user) {
      setMessages([]);
      return;
    }
    return subscribeMobileChatMessages(activeRoom.id, (list) => {
      setMessages(list);
      // Opportunistically mark expired 24h screenshot attachments
      for (const msg of list) {
        if (msg.attachmentDataUrl && isChatAttachmentExpired(msg)) {
          void expireMobileChatAttachment(activeRoom.id, msg.id);
        }
      }
    });
  }, [activeRoom, user]);

  const filteredPeers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return peers
      .filter((p) => p.uid !== user?.uid)
      .filter((p) => !q || p.fullName.toLowerCase().includes(q));
  }, [peers, user?.uid, search]);

  const handleStartDm = async (peer: PublicLearnerProfile) => {
    if (!user) return;
    if (!user.emailVerified) {
      Alert.alert('Email Verification Required', 'Verify your email before starting conversations.');
      return;
    }
    if (!unlockStatus.canUseDirectMessages) {
      Alert.alert(
        t.community.featureLockedTitle,
        `Earn ${unlockStatus.dmProgress.required} certificates (or VIP unlock) to start direct messages (${unlockStatus.dmProgress.current}/${unlockStatus.dmProgress.required}).`
      );
      return;
    }
    try {
      const room = await createOrOpenMobileDirectChat({
        currentUser: { uid: user.uid, fullName: profile?.fullName || user.displayName || 'Student' },
        peer: { uid: peer.uid, fullName: peer.fullName },
      });
      setActiveRoom(room);
      setTab('chats');
    } catch (err) {
      Alert.alert('Cannot Start Chat', err instanceof Error ? err.message : 'Unable to open chat.');
    }
  };

  const handleSend = async () => {
    if (!user || !activeRoom || !draft.trim()) return;
    const text = draft;
    setDraft('');
    try {
      await sendMobileChatMessage({
        roomId: activeRoom.id,
        senderId: user.uid,
        senderName: profile?.fullName || user.displayName || 'Student',
        text,
      });
    } catch (err) {
      setDraft(text);
      Alert.alert('Send Failed', formatChatErrorMessage(err, 'Unable to send message.', 'Permission denied.'));
    }
  };

  const handleReact = (msg: ChatMessage, emoji: string) => {
    if (!user || !activeRoom) return;
    const next = computeNextMessageReactions(msg.reactions, emoji, user.uid);
    void toggleMobileMessageReaction(activeRoom.id, msg.id, next).catch(() => {});
  };

  const handleDeleteMsg = (msg: ChatMessage) => {
    if (!user || !activeRoom || msg.senderId !== user.uid) return;
    Alert.alert('Delete Message', 'Delete your message from this conversation?', [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.delete,
        style: 'destructive',
        onPress: () => {
          void deleteMobileChatMessage(activeRoom.id, msg.id).catch(() => {});
        },
      },
    ]);
  };

  if (!user) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]} edges={['top']}>
        <View style={styles.authGate}>
          <Ionicons name="chatbubbles-outline" size={48} color={palette.accent} />
          <Text style={[styles.authTitle, { color: palette.textPrimary }]}>{t.community.title}</Text>
          <Text style={[styles.authSub, { color: palette.textSecondary }]}>
            Sign in with a verified account to join participant-only learner conversations.
          </Text>
          <Pressable
            onPress={onOpenAuth}
            style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
          >
            <Text style={[styles.primaryBtnText, { color: palette.accentText }]}>{t.nav.signIn}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (activeRoom) {
    const otherTitle =
      activeRoom.type === 'direct'
        ? Object.entries(activeRoom.participantNames || {}).find(([uid]) => uid !== user.uid)?.[1] ||
          activeRoom.name
        : activeRoom.name;

    return (
      <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]} edges={['top']}>
        <View
          style={[
            styles.chatHeader,
            { backgroundColor: palette.surface, borderBottomColor: palette.border, flexDirection: rowDir },
          ]}
        >
          <Pressable onPress={() => setActiveRoom(null)} hitSlop={10}>
            <Ionicons name={isRtl ? 'arrow-forward' : 'arrow-back'} size={24} color={palette.textPrimary} />
          </Pressable>
          <View style={styles.chatHeaderMeta}>
            <Text style={[styles.roomTitle, { color: palette.textPrimary, textAlign }]} numberOfLines={1}>
              {otherTitle}
            </Text>
            <Text style={[styles.roomSub, { color: palette.textMuted, textAlign }]}>
              Participant-only · {activeRoom.participantIds.length} members
            </Text>
          </View>
        </View>

        <FlatList
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={styles.msgList}
          renderItem={({ item }) => {
            const mine = item.senderId === user.uid;
            const expired = isChatAttachmentExpired(item);
            return (
              <Pressable
                onLongPress={() => handleDeleteMsg(item)}
                style={[
                  styles.msgBubble,
                  mine ? styles.msgMine : styles.msgTheirs,
                  {
                    backgroundColor: mine ? palette.accent : palette.surface,
                    borderColor: mine ? palette.accent : palette.border,
                  },
                ]}
              >
                {!mine && (
                  <Text style={[styles.senderLabel, { color: palette.accent }]}>
                    {item.senderName}
                  </Text>
                )}
                {item.attachmentDataUrl && !expired ? (
                  <Text style={[styles.msgText, { color: mine ? '#FFFFFF' : palette.textSecondary }]}>
                    [Screenshot attachment — view on desktop/web]
                  </Text>
                ) : item.attachmentExpired ? (
                  <Text style={[styles.msgText, { color: mine ? '#DBEAFE' : palette.textMuted }]}>
                    Screenshot expired (24h limit)
                  </Text>
                ) : null}
                {item.text ? (
                  <Text style={[styles.msgText, { color: mine ? '#FFFFFF' : palette.textPrimary, textAlign }]}>
                    {item.text}
                  </Text>
                ) : null}
                <View style={styles.reactionsRow}>
                  {CHAT_QUICK_REACTIONS.slice(0, 3).map((emoji) => {
                    const count = item.reactions?.[emoji]?.length ?? 0;
                    if (count === 0) return null;
                    return (
                      <Pressable
                        key={emoji}
                        onPress={() => handleReact(item, emoji)}
                        style={[styles.reactionChip, { backgroundColor: palette.surfaceElevated }]}
                      >
                        <Text style={styles.reactionText}>
                          {emoji} {count}
                        </Text>
                      </Pressable>
                    );
                  })}
                  <Pressable onPress={() => handleReact(item, '👍')} hitSlop={8}>
                    <Ionicons
                      name="happy-outline"
                      size={14}
                      color={mine ? '#DBEAFE' : palette.textMuted}
                    />
                  </Pressable>
                </View>
              </Pressable>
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
            placeholder="Write a message..."
            placeholderTextColor={palette.textMuted}
            style={[
              styles.composerInput,
              {
                backgroundColor: palette.inputBg,
                color: palette.textPrimary,
                textAlign,
              },
            ]}
          />
          <Pressable
            onPress={() => void handleSend()}
            style={[styles.sendBtn, { backgroundColor: palette.accent }]}
          >
            <Ionicons name="send" size={18} color="#FFFFFF" />
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]} edges={['top']}>
      <View style={styles.header}>
        <View style={{ flexDirection: rowDir, alignItems: 'center', gap: 10 }}>
          {onBack && (
            <Pressable onPress={onBack} hitSlop={10}>
              <Ionicons
                name={isRtl ? 'arrow-forward' : 'arrow-back'}
                size={24}
                color={palette.textPrimary}
              />
            </Pressable>
          )}
          <Text style={[styles.heading, { color: palette.textPrimary, textAlign }]}>
            {t.community.title}
          </Text>
        </View>

        {!user.emailVerified && (
          <View style={[styles.warnBox, { backgroundColor: palette.warningSoft }]}>
            <Text style={[styles.warnText, { color: palette.warning }]}>
              Email verification is required for private conversations.
            </Text>
            <View style={styles.warnActions}>
              <Pressable onPress={() => void resendVerificationEmail()}>
                <Text style={[styles.warnLink, { color: palette.warning }]}>Resend</Text>
              </Pressable>
              <Pressable onPress={() => void refreshVerificationState()}>
                <Text style={[styles.warnLink, { color: palette.warning }]}>Refresh</Text>
              </Pressable>
            </View>
          </View>
        )}

        <View style={[styles.tabsRow, { flexDirection: rowDir }]}>
          {(
            [
              { id: 'chats', label: `${t.community.chatsTab} (${rooms.length})` },
              { id: 'learners', label: `${t.community.learnersTab} (${filteredPeers.length})` },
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
              </Pressable>
            );
          })}
        </View>

        {tab === 'learners' && (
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
                textAlign,
              },
            ]}
          />
        )}
      </View>

      {roomError && tab === 'chats' && (
        <Text style={[styles.errorText, { color: palette.error }]}>{roomError}</Text>
      )}

      {tab === 'chats' ? (
        <FlatList
          data={rooms}
          keyExtractor={(r) => r.id}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <Text style={[styles.emptyText, { color: palette.textSecondary }]}>
              {t.community.noRoomsYet}
            </Text>
          }
          renderItem={({ item }) => {
            const displayName =
              item.type === 'direct'
                ? Object.entries(item.participantNames || {}).find(([uid]) => uid !== user.uid)?.[1] ||
                  item.name
                : item.name;
            const preview = formatRoomLastMessagePreview(item, user.uid, t.community.youLabel);
            return (
              <Pressable
                onPress={() => setActiveRoom(item)}
                style={[
                  styles.card,
                  { backgroundColor: palette.surface, borderColor: palette.border, flexDirection: rowDir },
                ]}
              >
                <View style={[styles.avatar, { backgroundColor: palette.accentSoft }]}>
                  <Ionicons
                    name={item.type === 'group' ? 'people' : 'person'}
                    size={20}
                    color={palette.accent}
                  />
                </View>
                <View style={styles.cardInfo}>
                  <Text style={[styles.roomTitle, { color: palette.textPrimary, textAlign }]}>
                    {displayName}
                  </Text>
                  <Text
                    style={[styles.roomSub, { color: palette.textSecondary, textAlign }]}
                    numberOfLines={1}
                  >
                    {preview || `${item.participantIds.length} participants`}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={palette.textMuted} />
              </Pressable>
            );
          }}
        />
      ) : (
        <FlatList
          data={filteredPeers}
          keyExtractor={(p) => p.uid}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <Text style={[styles.emptyText, { color: palette.textSecondary }]}>
              {t.community.noOtherLearnersYet}
            </Text>
          }
          renderItem={({ item }) => {
            const canDm = item.privacy?.allowDirectMessages === true;
            return (
              <View
                style={[
                  styles.card,
                  { backgroundColor: palette.surface, borderColor: palette.border, flexDirection: rowDir },
                ]}
              >
                <View style={[styles.avatar, { backgroundColor: palette.accentSoft }]}>
                  <Text style={[styles.avatarText, { color: palette.accent }]}>
                    {item.fullName.charAt(0).toUpperCase()}
                  </Text>
                </View>
                <View style={styles.cardInfo}>
                  <Text style={[styles.roomTitle, { color: palette.textPrimary, textAlign }]}>
                    {item.fullName}
                  </Text>
                  <Text style={[styles.roomSub, { color: palette.textSecondary, textAlign }]}>
                    {item.level ? `Lvl ${item.level}` : 'Learner'}
                    {item.totalXp !== undefined ? ` · ${item.totalXp} XP` : ''}
                  </Text>
                </View>
                <Pressable
                  disabled={!canDm}
                  onPress={() => void handleStartDm(item)}
                  style={[
                    styles.dmBtn,
                    {
                      backgroundColor: canDm ? palette.accent : palette.surfaceElevated,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.dmBtnText,
                      { color: canDm ? '#FFFFFF' : palette.textMuted },
                    ]}
                  >
                    {canDm ? 'Message' : 'Closed'}
                  </Text>
                </Pressable>
              </View>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingHorizontal: 16, paddingTop: 10, gap: 12 },
  heading: { fontSize: 26, fontWeight: '800' },
  tabsRow: { gap: 8 },
  segmentBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
  },
  segmentText: { fontSize: 13, fontWeight: '700' },
  searchInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
  },
  warnBox: { borderRadius: 12, padding: 12, gap: 6 },
  warnText: { fontSize: 13, fontWeight: '600' },
  warnActions: { flexDirection: 'row', gap: 16 },
  warnLink: { fontSize: 13, fontWeight: '800' },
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
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 16, fontWeight: '800' },
  cardInfo: { flex: 1, gap: 2 },
  roomTitle: { fontSize: 15, fontWeight: '700' },
  roomSub: { fontSize: 12 },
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
  msgBubble: {
    maxWidth: '82%',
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
  reactionsRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  reactionChip: { borderRadius: 99, paddingHorizontal: 7, paddingVertical: 2 },
  reactionText: { fontSize: 11 },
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
  authGate: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 12 },
  authTitle: { fontSize: 22, fontWeight: '800' },
  authSub: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  primaryBtn: { paddingHorizontal: 28, paddingVertical: 13, borderRadius: 12, marginTop: 8 },
  primaryBtnText: { fontSize: 15, fontWeight: '700' },
});
