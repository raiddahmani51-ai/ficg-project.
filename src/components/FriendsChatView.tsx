import {
  Ban,
  Bell,
  Check,
  CheckCheck,
  Flag,
  MessageCircle,
  Search,
  Send,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {FormEvent, useCallback, useEffect, useRef, useState} from 'react';
import {getTranslations, translateErrorCode} from '../i18n/translations';
import {ApiError, apiRequest} from '../services/api';
import {ficgChatSocket} from '../services/chatSocket';
import {
  AppTab,
  ChatConversationItem,
  FriendsOverviewResponse,
  GameInfo,
  LanguageCode,
  NotificationsResponse,
  PlayerSearchResult,
  PrivateMessageItem,
  UserNotificationItem,
  UserProfile,
} from '../types/ficg';
import {AvatarBadge} from './AvatarBadge';
import {StoriesBarView} from './StoriesBarView';
import {UserBadges} from './UserBadges';

interface FriendsChatViewProps {
  language: LanguageCode;
  user: UserProfile | null;
  games?: GameInfo[];
  onNavigateTab: (tab: AppTab) => void;
  onUnreadChange?: (count: number) => void;
}

type SubTab = 'chats' | 'friends' | 'requests' | 'find';

export function FriendsChatView({
  language,
  user,
  games = [],
  onNavigateTab,
  onUnreadChange,
}: FriendsChatViewProps) {
  const t = getTranslations(language);

  const [subTab, setSubTab] = useState<SubTab>('chats');
  const [conversations, setConversations] = useState<ChatConversationItem[]>([]);
  const [friendsData, setFriendsData] = useState<FriendsOverviewResponse>({
    friends: [],
    incomingRequests: [],
    outgoingRequests: [],
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PlayerSearchResult[]>([]);
  const [searching, setSearching] = useState(false);

  const [selectedPeerId, setSelectedPeerId] = useState<string | null>(null);
  const [messages, setMessages] = useState<PrivateMessageItem[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);
  const [messageInput, setMessageInput] = useState('');
  const [sending, setSending] = useState(false);
  const [peerTypingMap, setPeerTypingMap] = useState<Record<string, boolean>>({});

  const [notifications, setNotifications] = useState<UserNotificationItem[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [showNotifPanel, setShowNotifPanel] = useState(false);

  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const selectedPeerRef = useRef<string | null>(null);
  selectedPeerRef.current = selectedPeerId;
  const typingTimeoutRef = useRef<number | null>(null);

  const resolveErr = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError) {
        return translateErrorCode(err.errorCode || err.message, language);
      }
      if (err instanceof Error) {
        return translateErrorCode(err.message, language);
      }
      return t.errGeneric;
    },
    [language, t.errGeneric]
  );

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiRequest<NotificationsResponse>('/api/notifications');
      setNotifications(res.notifications);
      setUnreadNotifications(res.unreadNotifications);
      onUnreadChange?.(res.unreadMessages + res.pendingFriendRequests);
    } catch {
      // Ignore offline transient
    }
  }, [onUnreadChange, user]);

  const loadFriendsAndConversations = useCallback(async () => {
    if (!user) return;
    try {
      const [friendsRes, convRes] = await Promise.all([
        apiRequest<FriendsOverviewResponse>('/api/friends'),
        apiRequest<{conversations: ChatConversationItem[]}>('/api/chat/conversations'),
      ]);
      setFriendsData(friendsRes);
      setConversations(convRes.conversations);
    } catch {
      // Ignore transient error
    }
  }, [user]);

  const runPlayerSearch = useCallback(
    async (q: string) => {
      if (!user) return;
      setSearching(true);
      try {
        const res = await apiRequest<{players: PlayerSearchResult[]}>(
          `/api/users/search?q=${encodeURIComponent(q.trim())}`
        );
        setSearchResults(res.players);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    },
    [user]
  );

  const openConversation = useCallback(
    async (peerId: string) => {
      if (!user) return;
      setSelectedPeerId(peerId);
      setErrorMsg('');
      setLoadingThread(true);
      try {
        const res = await apiRequest<{messages: PrivateMessageItem[]}>(
          `/api/messages/${encodeURIComponent(peerId)}`
        );
        setMessages(res.messages);
        await apiRequest(`/api/messages/${encodeURIComponent(peerId)}/read`, {method: 'POST'});
        ficgChatSocket.markRead(peerId);
        setConversations((prev) =>
          prev.map((c) => (c.peerId === peerId ? {...c, unreadCount: 0} : c))
        );
        await loadNotifications();
      } catch (err) {
        setMessages([]);
        setErrorMsg(resolveErr(err));
      } finally {
        setLoadingThread(false);
      }
    },
    [loadNotifications, resolveErr, user]
  );

  useEffect(() => {
    if (!user) return;
    loadFriendsAndConversations();
    loadNotifications();
    runPlayerSearch('');
  }, [user, loadFriendsAndConversations, loadNotifications, runPlayerSearch]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({behavior: 'smooth'});
  }, [messages.length, selectedPeerId]);

  // Real-time WebSocket subscription
  useEffect(() => {
    if (!user) return;
    const unsub = ficgChatSocket.subscribe((ev) => {
      if (ev.type === 'chat:message') {
        const msg = ev.message;
        const activePeer = selectedPeerRef.current;
        const otherId = msg.senderId === user.id ? msg.receiverId : msg.senderId;

        if (activePeer === otherId) {
          setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
          if (msg.senderId === otherId) {
            apiRequest(`/api/messages/${encodeURIComponent(otherId)}/read`, {
              method: 'POST',
            }).catch(() => {});
            ficgChatSocket.markRead(otherId);
          }
        }
        loadFriendsAndConversations();
        loadNotifications();
      } else if (ev.type === 'chat:status') {
        const ids = new Set(ev.messageIds || []);
        setMessages((prev) =>
          prev.map((m) => {
            if (m.senderId !== user.id || m.receiverId !== ev.peerId) return m;
            if (ids.size > 0 && !ids.has(m.id)) return m;
            return {...m, status: ev.status};
          })
        );
        loadFriendsAndConversations();
      } else if (ev.type === 'chat:typing') {
        setPeerTypingMap((prev) => ({...prev, [ev.fromUserId]: ev.isTyping}));
      } else if (ev.type === 'presence:update') {
        setFriendsData((prev) => ({
          ...prev,
          friends: prev.friends.map((f) =>
            f.id === ev.userId ? {...f, isOnline: ev.online} : f
          ),
        }));
        setConversations((prev) =>
          prev.map((c) =>
            c.peerId === ev.userId ? {...c, peerIsOnline: ev.online} : c
          )
        );
        setSearchResults((prev) =>
          prev.map((p) => (p.id === ev.userId ? {...p, isOnline: ev.online} : p))
        );
      } else if (
        ev.type === 'friend:request' ||
        ev.type === 'friend:accepted' ||
        ev.type === 'friend:removed'
      ) {
        if (ev.type === 'friend:removed' && selectedPeerRef.current === ev.peerId) {
          setSelectedPeerId(null);
          setMessages([]);
        }
        loadFriendsAndConversations();
        loadNotifications();
        runPlayerSearch(searchQuery);
      } else if (ev.type === 'notification:new') {
        loadNotifications();
      } else if (ev.type === 'chat:error') {
        setErrorMsg(translateErrorCode(ev.errorCode || ev.error, language));
      }
    });
    return unsub;
  }, [
    user,
    language,
    loadFriendsAndConversations,
    loadNotifications,
    runPlayerSearch,
    searchQuery,
  ]);

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <div className="rounded-3xl border border-slate-200 dark:border-[#9333EA]/35 bg-white dark:bg-[#090612] p-8 space-y-4 shadow-[0_0_32px_-14px_rgba(147,51,234,0.45)]">
          <MessageCircle className="mx-auto h-10 w-10 text-[#EC4899]" />
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-[#F4F2ED]">
            {t.navChat}
          </h1>
          <p className="text-sm text-slate-600 dark:text-[#9CA3AF]">{t.chatSignInPrompt}</p>
          <button
            type="button"
            onClick={() => onNavigateTab('profile')}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#EC4899] px-6 py-2.5 text-sm font-semibold text-white cursor-pointer"
          >
            {t.loginTitle}
          </button>
        </div>
      </div>
    );
  }

  const handleSendFriendRequest = async (targetUserId: string) => {
    setErrorMsg('');
    setNoticeMsg('');
    try {
      await apiRequest('/api/friends/request', {
        method: 'POST',
        body: JSON.stringify({targetUserId}),
      });
      await Promise.all([loadFriendsAndConversations(), runPlayerSearch(searchQuery)]);
    } catch (err) {
      setErrorMsg(resolveErr(err));
    }
  };

  const handleRespondRequest = async (requestId: string, accept: boolean) => {
    setErrorMsg('');
    try {
      await apiRequest('/api/friends/respond', {
        method: 'POST',
        body: JSON.stringify({requestId, accept}),
      });
      await Promise.all([
        loadFriendsAndConversations(),
        loadNotifications(),
        runPlayerSearch(searchQuery),
      ]);
    } catch (err) {
      setErrorMsg(resolveErr(err));
    }
  };

  const handleRemoveFriend = async (friendId: string) => {
    setErrorMsg('');
    try {
      await apiRequest(`/api/friends/${encodeURIComponent(friendId)}`, {
        method: 'DELETE',
      });
      if (selectedPeerId === friendId) {
        setSelectedPeerId(null);
        setMessages([]);
      }
      await Promise.all([loadFriendsAndConversations(), runPlayerSearch(searchQuery)]);
    } catch (err) {
      setErrorMsg(resolveErr(err));
    }
  };

  const handleBlockPeer = async (peerId: string) => {
    setErrorMsg('');
    try {
      await apiRequest(`/api/users/${encodeURIComponent(peerId)}/block`, {
        method: 'POST',
      });
      if (selectedPeerId === peerId) {
        setSelectedPeerId(null);
        setMessages([]);
      }
      setNoticeMsg(
        language === 'ar'
          ? 'تم حظر المستخدم وإزالته من قائمة الأصدقاء والمحادثات.'
          : 'User blocked and removed from friends & chats.'
      );
      await Promise.all([loadFriendsAndConversations(), runPlayerSearch(searchQuery)]);
    } catch (err) {
      setErrorMsg(resolveErr(err));
    }
  };

  const handleReportTarget = async (targetType: 'user' | 'message', targetId: string) => {
    setErrorMsg('');
    try {
      await apiRequest('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          targetType,
          targetId,
          reason:
            targetType === 'message'
              ? 'Reported private message for safety review'
              : 'Reported user in private chat',
        }),
      });
      setNoticeMsg(
        language === 'ar'
          ? 'تم إرسال البلاغ للمراجعة وحماية الحسابات.'
          : 'Report submitted for safety review.'
      );
    } catch (err) {
      setErrorMsg(resolveErr(err));
    }
  };

  const handleSendMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedPeerId) return;
    const text = messageInput.trim();
    if (!text || sending) return;
    setErrorMsg('');
    setMessageInput('');
    ficgChatSocket.sendTyping(selectedPeerId, false);

    // Send via HTTP REST to guarantee authoritative validation, status code, and persistence,
    // while WebSocket emits instant delivery to both sockets automatically.
    setSending(true);
    try {
      const saved = await apiRequest<PrivateMessageItem>(
        `/api/messages/${encodeURIComponent(selectedPeerId)}`,
        {
          method: 'POST',
          body: JSON.stringify({content: text}),
        }
      );
      setMessages((prev) => (prev.some((m) => m.id === saved.id) ? prev : [...prev, saved]));
      await loadFriendsAndConversations();
    } catch (err) {
      setMessageInput(text);
      setErrorMsg(resolveErr(err));
    } finally {
      setSending(false);
    }
  };

  const handleMessageDraftChange = (val: string) => {
    setMessageInput(val);
    if (!selectedPeerId) return;
    ficgChatSocket.sendTyping(selectedPeerId, Boolean(val.trim()));
    if (typingTimeoutRef.current !== null) {
      window.clearTimeout(typingTimeoutRef.current);
    }
    typingTimeoutRef.current = window.setTimeout(() => {
      if (selectedPeerRef.current) {
        ficgChatSocket.sendTyping(selectedPeerRef.current, false);
      }
    }, 1800);
  };

  const handleMarkAllNotificationsRead = async () => {
    await apiRequest('/api/notifications/read', {
      method: 'POST',
      body: JSON.stringify({}),
    }).catch(() => {});
    setNotifications((prev) => prev.map((n) => ({...n, isRead: true})));
    setUnreadNotifications(0);
    await loadNotifications();
  };

  const activeFriend =
    friendsData.friends.find((f) => f.id === selectedPeerId) || null;
  const activeConv =
    conversations.find((c) => c.peerId === selectedPeerId) || null;
  const peerTitle = activeFriend?.displayName || activeConv?.peerDisplayName || '';
  const peerUsername = activeFriend?.username || activeConv?.peerUsername || '';
  const peerAvatarColor = activeFriend?.avatarColor || activeConv?.peerAvatarColor || '#EC4899';
  const peerAvatarUrl = activeFriend?.avatarUrl || activeConv?.peerAvatarUrl || '';
  const peerIsVip = activeFriend?.isVip ?? activeConv?.peerIsVip ?? false;
  const peerPlatforms = activeFriend?.platforms || activeConv?.peerPlatforms || [];
  const peerOnline = activeFriend?.isOnline ?? activeConv?.peerIsOnline ?? false;
  const isPeerTyping = selectedPeerId ? Boolean(peerTypingMap[selectedPeerId]) : false;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-5">
      {/* Top Toolbar with Notifications */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 dark:border-[#9333EA]/35 bg-white dark:bg-[#090612] px-5 py-4 shadow-[0_0_24px_-14px_rgba(147,51,234,0.45)]">
        <div className="flex items-center gap-3">
          <Users className="h-5 w-5 text-[#EC4899]" />
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-[#F4F2ED]">
            {t.navChat}
          </h1>
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setShowNotifPanel((prev) => !prev)}
            className="relative inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-[#F4F2ED] cursor-pointer"
          >
            <Bell className="h-4 w-4 text-[#EC4899]" />
            <span>{t.notificationsLabel}</span>
            {unreadNotifications > 0 && (
              <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#EC4899] px-1.5 text-[10px] font-bold text-white tabular-nums">
                {unreadNotifications}
              </span>
            )}
          </button>

          {showNotifPanel && (
            <div className="absolute end-0 top-12 z-30 w-80 rounded-xl border border-slate-200 dark:border-[#9333EA]/40 bg-white dark:bg-[#090612] p-4 shadow-xl space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900 dark:text-[#F4F2ED]">
                  {t.notificationsLabel}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleMarkAllNotificationsRead}
                    className="text-[11px] font-semibold text-[#EC4899] hover:underline cursor-pointer"
                  >
                    {t.markAllReadBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNotifPanel(false)}
                    className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="max-h-72 space-y-2 overflow-y-auto">
                {notifications.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-[#9CA3AF]">
                    {t.noConversationsYet}
                  </p>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`rounded-lg border px-3 py-2 text-xs ${
                        n.isRead
                          ? 'border-slate-200 dark:border-white/10 opacity-75'
                          : 'border-[#EC4899]/40 bg-[#EC4899]/5'
                      }`}
                    >
                      <div className="font-semibold text-slate-900 dark:text-[#F4F2ED]">
                        {n.title}
                      </div>
                      <div className="text-slate-600 dark:text-[#D1D5DB]">{n.body}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-4 py-3 text-xs font-medium text-[#F43F5E]"
        >
          {errorMsg}
        </div>
      )}

      {noticeMsg && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-600 dark:text-emerald-400">
          {noticeMsg}
        </div>
      )}

      {/* TikTok-Style Friend Stories Strip inside Chats */}
      <div className="rounded-2xl border border-slate-200 dark:border-[#9333EA]/30 bg-white dark:bg-[#090612] px-4 py-3.5 shadow-[0_0_24px_-14px_rgba(236,72,153,0.35)]">
        <StoriesBarView
          language={language}
          user={user}
          games={games}
          scope="friends"
          onRequireAuth={() => onNavigateTab('profile')}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left Navigation Panel: Chats / Friends / Requests / Find Players */}
        <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-[#9333EA]/35 bg-white dark:bg-[#090612] p-4 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-xl bg-slate-100 dark:bg-black p-1 border border-slate-200 dark:border-white/10">
            {(
              [
                {id: 'chats', label: t.chatsTab},
                {id: 'friends', label: `${t.friendsListTab} (${friendsData.friends.length})`},
                {
                  id: 'requests',
                  label: `${t.friendRequestsTab} (${friendsData.incomingRequests.length})`,
                },
                {id: 'find', label: t.findPlayersTab},
              ] as {id: SubTab; label: string}[]
            ).map((tabItem) => (
              <button
                key={tabItem.id}
                type="button"
                onClick={() => setSubTab(tabItem.id)}
                className={`rounded-lg px-2 py-2 text-[11px] font-semibold cursor-pointer transition-colors truncate ${
                  subTab === tabItem.id
                    ? 'bg-gradient-to-r from-[#7C3AED] to-[#EC4899] text-white shadow-[0_0_12px_rgba(236,72,153,0.45)]'
                    : 'text-slate-600 dark:text-[#9CA3AF]'
                }`}
              >
                {tabItem.label}
              </button>
            ))}
          </div>

          {subTab === 'chats' && (
            <div className="space-y-2 max-h-[520px] overflow-y-auto">
              {conversations.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-white/15 p-6 text-center text-xs text-slate-500 dark:text-[#9CA3AF]">
                  {t.noConversationsYet}
                </div>
              ) : (
                conversations.map((conv) => (
                  <button
                    key={conv.peerId}
                    type="button"
                    onClick={() => openConversation(conv.peerId)}
                    className={`w-full flex items-center justify-between gap-3 rounded-xl border p-3 text-start transition-colors cursor-pointer ${
                      selectedPeerId === conv.peerId
                        ? 'border-[#EC4899] bg-[#EC4899]/10'
                        : 'border-slate-200 dark:border-white/10 hover:border-[#EC4899]/50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <AvatarBadge
                        displayName={conv.peerDisplayName}
                        avatarUrl={conv.peerAvatarUrl}
                        avatarColor={conv.peerAvatarColor}
                        size="md"
                        isOnline={conv.peerIsOnline}
                        ringState={conv.peerIsVip ? 'vip' : 'none'}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-900 dark:text-[#F4F2ED] truncate">
                            {conv.peerDisplayName}
                          </span>
                          <UserBadges
                            isVip={conv.peerIsVip}
                            platforms={conv.peerPlatforms}
                            compact
                          />
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-[#9CA3AF] truncate">
                          {conv.lastMessage || `@${conv.peerUsername}`}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="text-[10px] text-slate-400 font-mono">
                        {conv.lastMessageAt ? conv.lastMessageAt.slice(11, 16) : ''}
                      </span>
                      {conv.unreadCount > 0 && (
                        <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#EC4899] px-1.5 text-[10px] font-bold text-white tabular-nums">
                          {conv.unreadCount}
                        </span>
                      )}
                    </div>
                  </button>
                ))
              )}
            </div>
          )}

          {subTab === 'friends' && (
            <div className="space-y-2 max-h-[520px] overflow-y-auto">
              {friendsData.friends.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-white/15 p-6 text-center text-xs text-slate-500 dark:text-[#9CA3AF]">
                  {t.noFriendsYet}
                </div>
              ) : (
                friendsData.friends.map((friend) => (
                  <div
                    key={friend.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-white/10 p-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AvatarBadge
                        displayName={friend.displayName}
                        avatarUrl={friend.avatarUrl}
                        avatarColor={friend.avatarColor}
                        size="sm"
                        isOnline={friend.isOnline}
                        ringState={friend.isVip ? 'vip' : 'none'}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="text-xs font-bold text-slate-900 dark:text-[#F4F2ED] truncate">
                            {friend.displayName}
                          </span>
                          <UserBadges
                            isVip={friend.isVip}
                            platforms={friend.platforms}
                            compact
                          />
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-[#9CA3AF] truncate">
                          @{friend.username} · {friend.isOnline ? t.onlineLabel : t.offlineLabel}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSubTab('chats');
                          openConversation(friend.id);
                        }}
                        className="rounded-lg bg-[#EC4899] px-2.5 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
                      >
                        {t.messageFriendBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveFriend(friend.id)}
                        title={t.removeFriendBtn}
                        className="rounded-lg border border-slate-200 dark:border-white/15 p-1.5 text-slate-500 hover:text-[#F43F5E] cursor-pointer"
                      >
                        <UserMinus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {subTab === 'requests' && (
            <div className="space-y-4 max-h-[520px] overflow-y-auto">
              {friendsData.incomingRequests.length === 0 &&
              friendsData.outgoingRequests.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-white/15 p-6 text-center text-xs text-slate-500 dark:text-[#9CA3AF]">
                  {t.noFriendsYet}
                </div>
              ) : (
                <>
                  {friendsData.incomingRequests.map((req) => (
                    <div
                      key={req.requestId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#EC4899]/35 bg-[#EC4899]/5 p-3"
                    >
                      <div className="flex items-center gap-2.5">
                        <AvatarBadge
                          displayName={req.displayName}
                          avatarUrl={req.avatarUrl}
                          avatarColor={req.avatarColor}
                          size="sm"
                          ringState={req.isVip ? 'vip' : 'none'}
                        />
                        <div>
                          <div className="text-xs font-bold text-slate-900 dark:text-[#F4F2ED]">
                            {req.displayName}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-[#9CA3AF]">
                            @{req.username}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleRespondRequest(req.requestId, true)}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
                        >
                          {t.acceptBtn}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRespondRequest(req.requestId, false)}
                          className="rounded-lg border border-slate-300 dark:border-white/15 px-3 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-[#D1D5DB] cursor-pointer"
                        >
                          {t.declineBtn}
                        </button>
                      </div>
                    </div>
                  ))}

                  {friendsData.outgoingRequests.map((req) => (
                    <div
                      key={req.requestId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-white/10 p-3"
                    >
                      <div className="flex items-center gap-2.5">
                        <AvatarBadge
                          displayName={req.displayName}
                          avatarUrl={req.avatarUrl}
                          avatarColor={req.avatarColor}
                          size="sm"
                          ringState={req.isVip ? 'vip' : 'none'}
                        />
                        <div>
                          <div className="text-xs font-bold text-slate-900 dark:text-[#F4F2ED]">
                            {req.displayName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                            @{req.username} · {t.pendingRequestLabel}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRespondRequest(req.requestId, false)}
                        className="rounded-lg border border-slate-300 dark:border-white/15 px-3 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-[#D1D5DB] cursor-pointer"
                      >
                        {t.declineBtn}
                      </button>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}

          {subTab === 'find' && (
            <div className="space-y-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runPlayerSearch(searchQuery);
                }}
                className="flex items-center gap-2"
              >
                <div className="relative flex-1">
                  <Search className="absolute start-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t.searchPlayersPlaceholder}
                    className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] ps-9 pe-3 py-2 text-xs text-slate-900 dark:text-[#F4F2ED]"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-[#EC4899] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  {searching ? '...' : t.findPlayersTab}
                </button>
              </form>

              <div className="space-y-2 max-h-[450px] overflow-y-auto">
                {searchResults.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-white/10 p-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AvatarBadge
                        displayName={p.displayName}
                        avatarUrl={p.avatarUrl}
                        avatarColor={p.avatarColor}
                        size="sm"
                        isOnline={p.isOnline}
                        ringState={p.isVip ? 'vip' : 'none'}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="text-xs font-bold text-slate-900 dark:text-[#F4F2ED] truncate">
                            {p.displayName}
                          </span>
                          <UserBadges isVip={p.isVip} platforms={p.platforms} compact />
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-[#9CA3AF] truncate">
                          @{p.username} · {p.countryName}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {p.relation === 'friends' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSubTab('chats');
                            openConversation(p.id);
                          }}
                          className="rounded-lg bg-[#EC4899] px-2.5 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
                        >
                          {t.messageFriendBtn}
                        </button>
                      ) : p.relation === 'outgoing_pending' ? (
                        <span className="rounded-lg border border-slate-200 dark:border-white/15 px-2.5 py-1 text-[11px] text-slate-500">
                          {t.pendingRequestLabel}
                        </span>
                      ) : p.relation === 'incoming_pending' && p.requestId ? (
                        <button
                          type="button"
                          onClick={() => handleRespondRequest(p.requestId!, true)}
                          className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
                        >
                          {t.acceptBtn}
                        </button>
                      ) : p.allowFriendRequestsFrom === 'nobody' ? (
                        <span className="text-[11px] text-slate-400">{t.nobodyLabel}</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSendFriendRequest(p.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-[#7C3AED] to-[#EC4899] px-2.5 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
                        >
                          <UserPlus className="h-3 w-3" />
                          <span>{t.addFriendBtn}</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Right 1-to-1 Real-Time Chat Thread */}
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-[#9333EA]/35 bg-white dark:bg-[#090612] flex flex-col min-h-[540px] max-h-[680px]">
          {!selectedPeerId ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center space-y-3">
              <MessageCircle className="h-10 w-10 text-[#EC4899]/70" />
              <p className="text-sm text-slate-600 dark:text-[#9CA3AF]">
                {t.noConversationsYet}
              </p>
            </div>
          ) : (
            <>
              {/* Active Chat Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-white/10 p-4">
                <div className="flex items-center gap-3">
                  <AvatarBadge
                    displayName={peerTitle}
                    avatarUrl={peerAvatarUrl}
                    avatarColor={peerAvatarColor}
                    size="md"
                    isOnline={peerOnline}
                    ringState={peerIsVip ? 'vip' : 'none'}
                  />
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h2 className="text-sm font-bold text-slate-900 dark:text-[#F4F2ED]">
                        {peerTitle}
                      </h2>
                      <UserBadges isVip={peerIsVip} platforms={peerPlatforms} compact />
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                      @{peerUsername} ·{' '}
                      {isPeerTyping ? (
                        <span className="text-[#EC4899] font-semibold">{t.typingLabel}</span>
                      ) : peerOnline ? (
                        <span className="text-emerald-500">{t.onlineLabel}</span>
                      ) : (
                        t.offlineLabel
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleRemoveFriend(selectedPeerId)}
                    title={t.removeFriendBtn}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/15 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 dark:text-[#D1D5DB] hover:text-[#F43F5E] cursor-pointer"
                  >
                    <UserMinus className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{t.removeFriendBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReportTarget('user', selectedPeerId)}
                    title={t.reportWord}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-white/15 text-slate-500 hover:text-[#F43F5E] cursor-pointer"
                  >
                    <Flag className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBlockPeer(selectedPeerId)}
                    title={t.blockAuthorWord}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-white/15 text-slate-500 hover:text-[#F43F5E] cursor-pointer"
                  >
                    <Ban className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Messages Stream */}
              <div className="flex-1 space-y-3 overflow-y-auto p-4 bg-slate-50/70 dark:bg-black/80">
                {loadingThread ? (
                  <div className="py-12 text-center text-xs text-slate-500">
                    {t.loadingLabel}
                  </div>
                ) : (
                  messages.map((m) => {
                    const isMine = m.senderId === user.id;
                    return (
                      <div
                        key={m.id}
                        className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`group max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm space-y-1 ${
                            isMine
                              ? 'bg-gradient-to-r from-[#7C3AED] to-[#EC4899] text-white'
                              : 'border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612] text-slate-900 dark:text-[#F4F2ED]'
                          }`}
                        >
                          <p className="whitespace-pre-wrap break-words leading-relaxed">
                            {m.content}
                          </p>
                          <div
                            className={`flex items-center justify-end gap-1.5 text-[10px] ${
                              isMine ? 'text-white/80' : 'text-slate-400'
                            }`}
                          >
                            <span className="font-mono">{m.createdAt.slice(11, 16)}</span>
                            {isMine ? (
                              m.status === 'read' ? (
                                <CheckCheck
                                  aria-label={t.statusRead}
                                  className="h-3.5 w-3.5 text-emerald-200"
                                />
                              ) : m.status === 'delivered' ? (
                                <CheckCheck
                                  aria-label={t.statusDelivered}
                                  className="h-3.5 w-3.5 text-white/75"
                                />
                              ) : (
                                <Check
                                  aria-label={t.statusSent}
                                  className="h-3.5 w-3.5 text-white/75"
                                />
                              )
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleReportTarget('message', m.id)}
                                title={t.reportWord}
                                className="opacity-0 group-hover:opacity-100 hover:text-[#F43F5E] transition-opacity cursor-pointer"
                              >
                                <Flag className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Message Composer */}
              <form
                onSubmit={handleSendMessage}
                className="flex items-center gap-2 border-t border-slate-200 dark:border-white/10 p-3.5"
              >
                <input
                  type="text"
                  value={messageInput}
                  onChange={(e) => handleMessageDraftChange(e.target.value)}
                  maxLength={1000}
                  placeholder={t.typeMessagePlaceholder}
                  className="flex-1 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] px-4 py-2.5 text-sm text-slate-900 dark:text-[#F4F2ED] focus:border-[#EC4899] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sending || !messageInput.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#EC4899] px-4 py-2.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
                >
                  <Send className="h-4 w-4" />
                  <span>{t.sendMessageBtn}</span>
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
