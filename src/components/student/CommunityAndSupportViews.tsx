import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Flame,
  LifeBuoy,
  Lock,
  LogOut as LeaveIcon,
  MessageCircle,
  MessageSquare,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Sliders,
  Sparkles,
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
  leaveGroupChatRoom,
  sendChatMessageDoc,
  sendSupportTicketReplyDoc,
  subscribeChatRoomMessages,
  subscribeSupportTicketReplies,
  updateSupportTicketStatusDoc,
} from '../../lib/firestoreService.ts';
import {
  formatPublicHandle,
  sanitizePublicDisplayName,
} from '../../shared/publicProfile.ts';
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

export function CommunityView({
  onNavigate,
}: {
  onNavigate: (route: AppRoute) => void;
}) {
  const { t } = useI18n();
  const { firebaseUser, profile, account } = useAuth();
  const { publicProfiles, chatRooms, openDirectChat } = usePlatform();

  const [activeTab, setActiveTab] = useState<'learners' | 'chats'>('learners');
  const [searchQuery, setSearchQuery] = useState('');
  const [inspectPeer, setInspectPeer] = useState<PublicLearnerProfile | null>(null);

  // Conversations & Group Chat state
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messageDraft, setMessageDraft] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  // New Direct Chat Modal state
  const [newDirectChatOpen, setNewDirectChatOpen] = useState(false);
  const [directChatQuery, setDirectChatQuery] = useState('');

  // New Group Modal state
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [creatingGroup, setCreatingGroup] = useState(false);

  // Add Members Modal state
  const [addMembersOpen, setAddMembersOpen] = useState(false);
  const [addMemberIds, setAddMemberIds] = useState<string[]>([]);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const currentUid = firebaseUser?.uid || '';
  const currentName = profile?.fullName || account?.displayName || 'Student';

  const activeRoom = useMemo(
    () => chatRooms.find((r) => r.id === activeRoomId) || null,
    [activeRoomId, chatRooms]
  );

  // Keep selected room valid
  useEffect(() => {
    if (activeRoomId && !chatRooms.some((r) => r.id === activeRoomId)) {
      setActiveRoomId(null);
    }
  }, [activeRoomId, chatRooms]);

  // Real-time messages for active chat room
  useEffect(() => {
    if (!activeRoomId) {
      setMessages([]);
      return;
    }
    const unsub = subscribeChatRoomMessages(activeRoomId, setMessages);
    return () => unsub();
  }, [activeRoomId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, activeRoomId]);

  const filteredPeers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sorted = [...publicProfiles].sort((a, b) => {
      if (a.uid === currentUid) return -1;
      if (b.uid === currentUid) return 1;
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
  }, [currentUid, publicProfiles, searchQuery]);

  const otherPeers = useMemo(
    () => publicProfiles.filter((p) => p.uid !== currentUid),
    [currentUid, publicProfiles]
  );

  const handleMessagePeer = async (peer: PublicLearnerProfile) => {
    if (!firebaseUser || peer.uid === currentUid) return;
    setChatError(null);
    try {
      const room = await openDirectChat({ uid: peer.uid, fullName: peer.fullName });
      setInspectPeer(null);
      setActiveRoomId(room.id);
      setActiveTab('chats');
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to start conversation');
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !groupName.trim()) return;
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
      setChatError(err instanceof Error ? err.message : 'Unable to create group chat');
    } finally {
      setCreatingGroup(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoom || !firebaseUser || !messageDraft.trim() || sendingMsg) return;
    const text = messageDraft.trim();
    setMessageDraft('');
    setSendingMsg(true);
    setChatError(null);
    try {
      await sendChatMessageDoc({
        roomId: activeRoom.id,
        senderId: currentUid,
        senderName: currentName,
        senderAvatarUrl: profile?.avatarUrl,
        text,
      });
    } catch (err) {
      setMessageDraft(text);
      setChatError(err instanceof Error ? err.message : 'Unable to send message');
    } finally {
      setSendingMsg(false);
    }
  };

  const handleAddMembers = async () => {
    if (!activeRoom || addMemberIds.length === 0) return;
    try {
      const members = addMemberIds
        .map((uid) => publicProfiles.find((p) => p.uid === uid))
        .filter((p): p is PublicLearnerProfile => Boolean(p))
        .map((p) => ({ uid: p.uid, fullName: p.fullName }));
      await addMembersToGroupChatRoom(activeRoom, members);
      setAddMembersOpen(false);
      setAddMemberIds([]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to add members');
    }
  };

  const handleLeaveGroup = async (room: ChatRoom) => {
    if (!firebaseUser) return;
    try {
      await leaveGroupChatRoom(room, firebaseUser.uid);
      if (activeRoomId === room.id) {
        setActiveRoomId(null);
      }
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to leave group');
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
            onClick={() => {
              setChatError(null);
              setDirectChatQuery('');
              setNewDirectChatOpen(true);
            }}
            className="h-9 px-3 sm:px-3.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-950/70 text-blue-700 dark:text-blue-300 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <MessageCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{t.community.newChatButton}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setChatError(null);
              setNewGroupOpen(true);
            }}
            className="h-9 px-3 sm:px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>{t.community.newGroupButton}</span>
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
            {t.community.learnersTab} ({publicProfiles.length})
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
            {t.community.chatsTab} ({chatRooms.length})
          </span>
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
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {filteredPeers.length} {t.community.peersCountLabel}
            </span>
          </div>

          {filteredPeers.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center text-sm text-slate-500">
              {t.common.noResults}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredPeers.map((peer) => {
                const isSelf = peer.uid === currentUid;
                const canDm = !isSelf && peer.privacy.allowDirectMessages;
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

                      {!isSelf && (
                        <button
                          type="button"
                          disabled={!canDm}
                          title={!canDm ? t.community.dmDisabledNotice : t.community.messagePeer}
                          onClick={() => void handleMessagePeer(peer)}
                          className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                            canDm
                              ? 'bg-blue-600 hover:bg-blue-700 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                          }`}
                        >
                          <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {canDm ? t.community.messagePeer : t.community.hiddenByLearner}
                          </span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CONVERSATIONS & GROUPS */}
      {activeTab === 'chats' && (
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
                  onClick={() => {
                    setChatError(null);
                    setDirectChatQuery('');
                    setNewDirectChatOpen(true);
                  }}
                  className="h-8 px-2.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-950/70 text-blue-700 dark:text-blue-300 text-[11px] sm:text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <MessageCircle className="w-3 h-3 shrink-0" />
                  <span>{t.community.newChatButton}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setNewGroupOpen(true)}
                  className="h-8 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] sm:text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3 h-3 shrink-0" />
                  <span>{t.community.newGroupButton}</span>
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {chatRooms.length === 0 ? (
                <div className="p-8 text-center space-y-3 text-xs text-slate-500">
                  <MessageSquare className="w-7 h-7 mx-auto text-slate-300 dark:text-slate-600" />
                  <p>{t.community.noRoomsYet}</p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setDirectChatQuery('');
                        setNewDirectChatOpen(true);
                      }}
                      className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{t.community.newChatButton}</span>
                    </button>
                  </div>
                </div>
              ) : (
                chatRooms.map((room) => {
                  const selected = room.id === activeRoomId;
                  const title = getRoomDisplayName(room, currentUid);
                  return (
                    <button
                      key={room.id}
                      type="button"
                      onClick={() => setActiveRoomId(room.id)}
                      className={`w-full px-4 py-3 text-start flex items-start gap-3 transition-colors ${
                        selected
                          ? 'bg-blue-50/90 dark:bg-blue-950/50'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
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
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {title}
                          </p>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 shrink-0">
                            {room.type === 'group'
                              ? t.community.groupChatBadge
                              : t.community.directChatBadge}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {room.lastMessageText || room.description || `${room.participantIds.length} ${t.community.participantsLabel}`}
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
                <MessageSquare className="w-9 h-9 text-slate-300 dark:text-slate-700" />
                <p className="text-sm">{t.community.selectConversationHint}</p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setDirectChatQuery('');
                      setNewDirectChatOpen(true);
                    }}
                    className="h-9 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.community.newChatButton}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewGroupOpen(true)}
                    className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.community.newGroupButton}</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Room Header */}
                <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => setActiveRoomId(null)}
                      className="lg:hidden w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center shrink-0"
                      aria-label={t.common.back}
                    >
                      <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
                    </button>
                    <div className="min-w-0">
                      <h3 className="font-display font-bold text-sm truncate">
                        {getRoomDisplayName(activeRoom, currentUid)}
                      </h3>
                      <p className="text-[11px] text-slate-500 truncate">
                        {activeRoom.participantIds.length} {t.community.participantsLabel}
                        {activeRoom.description ? ` · ${activeRoom.description}` : ''}
                      </p>
                    </div>
                  </div>

                  {activeRoom.type === 'group' && (
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setAddMemberIds([]);
                          setAddMembersOpen(true);
                        }}
                        className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] sm:text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                      >
                        <UserPlus className="w-3.5 h-3.5 shrink-0" />
                        <span>{t.community.addMembers}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleLeaveGroup(activeRoom)}
                        className="h-8 px-2.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 text-[11px] sm:text-xs font-medium inline-flex items-center gap-1.5 hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap shrink-0"
                      >
                        <LeaveIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>{t.community.leaveGroup}</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Message Feed */}
                <div className="flex-1 p-4 overflow-y-auto space-y-3 max-h-[420px]">
                  {messages.length === 0 ? (
                    <p className="text-center text-xs text-slate-400 py-8">
                      {t.community.typeMessagePlaceholder}
                    </p>
                  ) : (
                    messages.map((msg) => {
                      const mine = msg.senderId === currentUid;
                      return (
                        <div
                          key={msg.id}
                          className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
                        >
                          <div
                            className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-3.5 py-2.5 space-y-1 ${
                              mine
                                ? 'bg-blue-600 text-white rounded-be-xs'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-bs-xs'
                            }`}
                          >
                            {!mine && (
                              <p className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                                {msg.senderName}
                              </p>
                            )}
                            <p className="text-xs sm:text-sm whitespace-pre-wrap break-words">
                              {msg.text}
                            </p>
                            <p
                              className={`text-[10px] font-mono ${
                                mine ? 'text-blue-100/80' : 'text-slate-400'
                              }`}
                            >
                              {new Date(msg.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </p>
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Composer */}
                <form
                  onSubmit={(e) => void handleSendMessage(e)}
                  className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
                >
                  <input
                    type="text"
                    maxLength={2000}
                    value={messageDraft}
                    onChange={(e) => setMessageDraft(e.target.value)}
                    placeholder={t.community.typeMessagePlaceholder}
                    className="flex-1 h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm"
                  />
                  <button
                    type="submit"
                    disabled={!messageDraft.trim() || sendingMsg}
                    className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Send className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">{t.community.sendMessage}</span>
                  </button>
                </form>
              </>
            )}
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
                inspectPeer.privacy.allowDirectMessages && (
                  <button
                    type="button"
                    onClick={() => void handleMessagePeer(inspectPeer)}
                    className="min-h-[40px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.community.messagePeer}</span>
                  </button>
                )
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
                      <button
                        type="button"
                        disabled={!canDm}
                        title={!canDm ? t.community.dmDisabledNotice : t.community.messagePeer}
                        onClick={() => {
                          setNewDirectChatOpen(false);
                          void handleMessagePeer(peer);
                        }}
                        className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                          canDm
                            ? 'bg-blue-600 hover:bg-blue-700 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                        }`}
                      >
                        <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{canDm ? t.community.messagePeer : t.community.hiddenByLearner}</span>
                      </button>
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
                disabled={addMemberIds.length === 0}
                onClick={() => void handleAddMembers()}
                className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                {t.common.confirm}
              </button>
            </div>
          </div>
        </div>
      )}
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
