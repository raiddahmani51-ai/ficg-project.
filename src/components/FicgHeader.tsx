import {
  Bell,
  Check,
  ChevronDown,
  Compass,
  Download,
  Film,
  Gamepad2,
  Home,
  MessageCircle,
  Moon,
  Radio,
  Search,
  ShoppingBag,
  Sun,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import {FormEvent, useEffect, useMemo, useRef, useState} from 'react';
import {getTranslations} from '../i18n/translations';
import {apiRequest} from '../services/api';
import {
  AppTab,
  GameInfo,
  LanguageCode,
  PlayerSearchResult,
  UserNotificationItem,
  UserProfile,
} from '../types/ficg';
import {AvatarBadge} from './AvatarBadge';
import {FicgBrandLogo} from './FicgBrandLogo';

interface FicgHeaderProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  language: LanguageCode;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  user: UserProfile | null;
  games: GameInfo[];
  onSelectGameHub: (gameId: string) => void;
  chatUnreadCount?: number;
  notifications?: UserNotificationItem[];
  unreadNotificationsCount?: number;
  onMarkNotificationsRead?: () => void;
  apkInfo?: {
    apkAvailable: boolean;
    sizeBytes: number;
    downloadUrl: string | null;
  };
}

export function FicgHeader({
  activeTab,
  onSelectTab,
  language,
  theme,
  onToggleTheme,
  user,
  games,
  onSelectGameHub,
  chatUnreadCount = 0,
  notifications = [],
  unreadNotificationsCount = 0,
  onMarkNotificationsRead,
  apkInfo,
}: FicgHeaderProps) {
  const t = getTranslations(language);

  const [gamesMenuOpen, setGamesMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [playerResults, setPlayerResults] = useState<PlayerSearchResult[]>([]);
  const [searchingPlayers, setSearchingPlayers] = useState(false);
  const [sentFriendIds, setSentFriendIds] = useState<Record<string, boolean>>({});

  const gamesMenuRef = useRef<HTMLDivElement | null>(null);
  const notifRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (ev: MouseEvent) => {
      if (gamesMenuRef.current && !gamesMenuRef.current.contains(ev.target as Node)) {
        setGamesMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(ev.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return games.slice(0, 6);
    return games.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        (g.category || '').toLowerCase().includes(q) ||
        (g.genre || '').toLowerCase().includes(q)
    );
  }, [games, searchQuery]);

  const handleSearchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !searchQuery.trim()) return;
    setSearchingPlayers(true);
    try {
      const res = await apiRequest<{players: PlayerSearchResult[]}>(
        `/api/users/search?q=${encodeURIComponent(searchQuery.trim())}`
      );
      setPlayerResults(res.players);
    } catch {
      setPlayerResults([]);
    } finally {
      setSearchingPlayers(false);
    }
  };

  useEffect(() => {
    if (!searchOpen) return;
    const q = searchQuery.trim();
    if (!user || q.length < 2) {
      setPlayerResults([]);
      return;
    }
    const timer = window.setTimeout(() => {
      setSearchingPlayers(true);
      apiRequest<{players: PlayerSearchResult[]}>(
        `/api/users/search?q=${encodeURIComponent(q)}`
      )
        .then((res) => setPlayerResults(res.players))
        .catch(() => setPlayerResults([]))
        .finally(() => setSearchingPlayers(false));
    }, 260);
    return () => window.clearTimeout(timer);
  }, [searchOpen, searchQuery, user]);

  const handleQuickAddFriend = async (targetUserId: string) => {
    try {
      await apiRequest('/api/friends/request', {
        method: 'POST',
        body: JSON.stringify({targetUserId}),
      });
      setSentFriendIds((prev) => ({...prev, [targetUserId]: true}));
    } catch {
      // Ignore duplicate or privacy restriction cleanly
    }
  };

  const totalNotifBadge = unreadNotificationsCount + chatUnreadCount;

  const desktopExtraItems: {id: AppTab; label: string; badge?: number}[] = [
    {id: 'explore', label: t.navExplore},
    {id: 'community', label: t.navCommunity},
    {id: 'marketplace', label: t.navMarketplace},
    {id: 'chat', label: t.navChat, badge: chatUnreadCount},
    {id: 'gta6', label: t.navGta6},
    {id: 'admin', label: t.navAdmin},
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-[#9333EA]/25 bg-white/95 dark:bg-black/95 backdrop-blur-xl transition-colors shadow-sm dark:shadow-[0_4px_24px_-12px_rgba(147,51,234,0.4)]">
      {/* Row 1: Brand Mark + Utility Actions (Search, Notifications Bell, Theme, Account) */}
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          className="flex items-center cursor-pointer focus:outline-none shrink-0"
          aria-label="FICG Home"
        >
          <FicgBrandLogo />
        </button>

        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {apkInfo?.apkAvailable && apkInfo.downloadUrl && (
            <a
              href={apkInfo.downloadUrl}
              download="FICG-app.apk"
              title={`${t.downloadApkShort} (${(apkInfo.sizeBytes / (1024 * 1024)).toFixed(1)} MB)`}
              className="hidden sm:inline-flex h-10 items-center gap-1.5 rounded-full border border-[#A855F7]/35 bg-[#7C3AED]/12 px-3 text-xs font-semibold text-[#7C3AED] dark:text-[#DDD6FE] hover:bg-[#7C3AED]/20 transition-colors whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t.downloadApkShort}</span>
            </a>
          )}

          {/* Global Search Trigger */}
          <button
            type="button"
            onClick={() => {
              setSearchOpen((prev) => !prev);
              setNotifOpen(false);
              setGamesMenuOpen(false);
            }}
            aria-label={t.searchEverywherePlaceholder}
            className={`inline-flex h-10 w-10 items-center justify-center rounded-full border transition-colors cursor-pointer ${
              searchOpen
                ? 'border-[#A855F7] bg-[#7C3AED]/20 text-[#9333EA] dark:text-white'
                : 'border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#141024] text-slate-700 dark:text-white hover:border-[#A855F7]/50'
            }`}
          >
            <Search className="h-4 w-4 sm:h-5 sm:w-5" />
          </button>

          {/* Notification Bell with Red/Magenta Unread Badge */}
          <div className="relative" ref={notifRef}>
            <button
              type="button"
              onClick={() => {
                setNotifOpen((prev) => !prev);
                setSearchOpen(false);
                setGamesMenuOpen(false);
              }}
              aria-label={t.notificationsLabel}
              className={`relative inline-flex h-10 w-10 items-center justify-center rounded-full border transition-colors cursor-pointer ${
                notifOpen
                  ? 'border-[#EC4899] bg-[#9333EA]/25 text-[#9333EA] dark:text-white shadow-[0_0_16px_rgba(236,72,153,0.4)]'
                  : 'border-slate-200 dark:border-[#9333EA]/30 bg-slate-100 dark:bg-[#0B0814] text-slate-700 dark:text-white hover:border-[#EC4899]/60'
              }`}
            >
              <Bell className="h-4 w-4 sm:h-5 sm:w-5" />
              {totalNotifBadge > 0 && (
                <span className="absolute -top-0.5 -end-0.5 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-gradient-to-r from-[#EF4444] to-[#EC4899] px-1 text-[10px] font-bold text-white shadow-[0_0_10px_rgba(239,68,68,0.65)] tabular-nums">
                  {totalNotifBadge > 99 ? '99+' : totalNotifBadge}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute end-0 top-12 z-50 w-80 sm:w-96 rounded-2xl border border-slate-200 dark:border-[#9333EA]/40 bg-white dark:bg-[#090612] p-4 shadow-2xl space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-2.5">
                  <span className="font-display text-xs font-bold text-slate-900 dark:text-white">
                    {t.notificationsLabel}
                  </span>
                  <div className="flex items-center gap-2">
                    {user && onMarkNotificationsRead && (
                      <button
                        type="button"
                        onClick={onMarkNotificationsRead}
                        className="text-[11px] font-semibold text-[#A855F7] hover:underline cursor-pointer"
                      >
                        {t.markAllReadBtn}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {!user ? (
                  <div className="space-y-2 py-2 text-center">
                    <p className="text-xs text-slate-500 dark:text-[#9CA3AF]">
                      {t.chatSignInPrompt}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        onSelectTab('profile');
                      }}
                      className="rounded-lg bg-gradient-to-r from-[#7C3AED] to-[#EC4899] px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
                    >
                      {t.loginTitle}
                    </button>
                  </div>
                ) : notifications.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-500 dark:text-[#9CA3AF]">
                    {t.noConversationsYet}
                  </p>
                ) : (
                  <div className="max-h-72 overflow-y-auto space-y-2">
                    {notifications.slice(0, 12).map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          onSelectTab('chat');
                        }}
                        className={`w-full rounded-xl border p-2.5 text-start transition-colors cursor-pointer ${
                          n.isRead
                            ? 'border-slate-100 dark:border-white/5 bg-slate-50 dark:bg-[#0B0815]/60'
                            : 'border-[#9333EA]/40 bg-[#9333EA]/12'
                        }`}
                      >
                        <div className="text-xs font-bold text-slate-900 dark:text-white">
                          {n.title}
                        </div>
                        {n.body && (
                          <div className="mt-0.5 text-[11px] text-slate-600 dark:text-[#C4B5FD]/85 line-clamp-2">
                            {n.body}
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                )}

                {user && (
                  <button
                    type="button"
                    onClick={() => {
                      setNotifOpen(false);
                      onSelectTab('chat');
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#9333EA]/35 bg-[#7C3AED]/12 py-2 text-xs font-semibold text-[#7C3AED] dark:text-[#DDD6FE] cursor-pointer"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>{t.navChat}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? t.lightMode : t.darkMode}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 dark:border-[#9333EA]/30 bg-slate-100 dark:bg-[#0B0814] text-slate-700 dark:text-[#F4F2ED] hover:border-[#EC4899]/60 cursor-pointer"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4 text-[#F59E0B]" />
            ) : (
              <Moon className="h-4 w-4 text-slate-700" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('profile')}
            className="hidden md:inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#7C3AED] via-[#9333EA] to-[#EC4899] ps-1.5 pe-3.5 py-1 text-xs font-semibold text-white shadow-[0_0_18px_rgba(236,72,153,0.45)] hover:opacity-95 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {user ? (
              <AvatarBadge
                displayName={user.displayName}
                avatarUrl={user.avatarUrl}
                avatarColor={user.avatarColor}
                size="xs"
              />
            ) : (
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-black/25">
                <User className="h-3.5 w-3.5" />
              </span>
            )}
            <span className="max-w-[110px] truncate">
              {user ? user.displayName : t.loginTitle}
            </span>
          </button>
        </div>
      </div>

      {/* Expandable Search Bar Overlay */}
      {searchOpen && (
        <div className="border-t border-slate-200 dark:border-[#9333EA]/25 bg-slate-50/95 dark:bg-[#07050D]/98 px-4 py-3 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-4xl space-y-3">
            <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A855F7]" />
                <input
                  type="text"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.searchEverywherePlaceholder}
                  className="w-full rounded-full border border-slate-200 dark:border-[#9333EA]/35 bg-white dark:bg-[#08060F] py-2.5 ps-10 pe-4 text-xs sm:text-sm text-slate-900 dark:text-white focus:border-[#A855F7] focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#9CA3AF] hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-2">
              {filteredGames.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    onSelectGameHub(g.id);
                    setSearchOpen(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#9333EA]/30 bg-white dark:bg-[#18122B] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-[#E9D5FF] hover:border-[#A855F7] cursor-pointer"
                >
                  <Gamepad2 className="h-3.5 w-3.5 text-[#A855F7]" />
                  <span>{g.name}</span>
                </button>
              ))}
            </div>

            {searchingPlayers && (
              <p className="text-xs text-[#A855F7]">{t.loadingLabel}</p>
            )}

            {playerResults.length > 0 && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {playerResults.slice(0, 4).map((p) => {
                  const sent = sentFriendIds[p.id] || p.relation === 'outgoing_pending';
                  const isFriend = p.relation === 'friends';
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161028] px-3 py-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AvatarBadge
                          displayName={p.displayName}
                          avatarUrl={p.avatarUrl}
                          avatarColor={p.avatarColor}
                          size="sm"
                          isOnline={p.isOnline}
                        />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-slate-900 dark:text-white">
                            {p.displayName}
                          </div>
                          <div className="truncate text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                            @{p.username} · {p.countryName}
                          </div>
                        </div>
                      </div>
                      {user && p.id !== user.id && !isFriend && (
                        <button
                          type="button"
                          disabled={sent}
                          onClick={() => handleQuickAddFriend(p.id)}
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                            sent
                              ? 'bg-emerald-500/20 text-emerald-400'
                              : 'bg-[#9333EA] text-white'
                          }`}
                        >
                          {sent ? (
                            <>
                              <Check className="h-3 w-3" />
                              <span>{t.pendingRequestLabel}</span>
                            </>
                          ) : (
                            <>
                              <UserPlus className="h-3 w-3" />
                              <span>{t.addFriendBtn}</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Row 2: Mockup Quick Category Strip (Home Pill | Short Videos Underline | Games Dropdown) */}
      <div className="border-t border-slate-200/70 dark:border-white/10 bg-slate-50/80 dark:bg-black/95">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2 sm:px-6 lg:px-8">
          <div className="flex flex-1 md:flex-none items-center justify-between md:justify-start gap-2 sm:gap-4">
            {/* Home Pill */}
            <button
              type="button"
              onClick={() => onSelectTab('home')}
              className={`inline-flex items-center gap-1.5 sm:gap-2 rounded-full px-3.5 sm:px-4 py-1.5 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                activeTab === 'home'
                  ? 'bg-gradient-to-r from-[#7C3AED] via-[#9333EA] to-[#EC4899] text-white shadow-[0_0_20px_rgba(236,72,153,0.55)]'
                  : 'text-slate-600 dark:text-[#C4B5FD]/80 hover:bg-slate-200/60 dark:hover:bg-white/5'
              }`}
            >
              <Home className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              <span>{t.navHomeFull}</span>
            </button>

            {/* Short Videos with Glowing Underline */}
            <button
              type="button"
              onClick={() => onSelectTab('reels')}
              className={`relative inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === 'reels'
                  ? 'text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-[#C4B5FD]/80 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Film
                className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${
                  activeTab === 'reels' ? 'text-[#A855F7]' : ''
                }`}
              />
              <span>{t.navReelsFull}</span>
              {activeTab === 'reels' && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-1 -bottom-[8px] h-[3px] rounded-full bg-gradient-to-r from-[#7C3AED] via-[#A855F7] to-[#EC4899] shadow-[0_0_10px_rgba(168,85,247,0.85)]"
                />
              )}
            </button>

            {/* Games Dropdown Trigger */}
            <div className="relative shrink-0" ref={gamesMenuRef}>
              <button
                type="button"
                onClick={() => setGamesMenuOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  activeTab === 'games'
                    ? 'border border-[#A855F7]/60 bg-[#7C3AED]/20 text-[#7C3AED] dark:text-white'
                    : 'text-slate-600 dark:text-[#C4B5FD]/85 hover:bg-slate-200/60 dark:hover:bg-white/5'
                }`}
              >
                <Gamepad2 className="h-4 w-4 text-[#A855F7]" />
                <span>{t.navGamesShort}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${
                    gamesMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {gamesMenuOpen && (
                <div className="absolute end-0 sm:start-0 top-10 z-50 w-64 rounded-2xl border border-slate-200 dark:border-[#9333EA]/35 bg-white dark:bg-[#130F21] p-2 shadow-2xl space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectGameHub('all');
                      setGamesMenuOpen(false);
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-bold text-[#7C3AED] dark:text-[#DDD6FE] bg-[#7C3AED]/10 hover:bg-[#7C3AED]/20 cursor-pointer"
                  >
                    <span>{t.allGames}</span>
                    <span>({games.length})</span>
                  </button>
                  <div className="max-h-64 overflow-y-auto space-y-0.5 pt-1">
                    {games.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          onSelectGameHub(g.id);
                          setGamesMenuOpen(false);
                        }}
                        className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-slate-700 dark:text-[#E5E7EB] hover:bg-slate-100 dark:hover:bg-[#1E1736] cursor-pointer text-start"
                      >
                        <span className="truncate">{g.name}</span>
                        <span className="text-[10px] text-[#A855F7] shrink-0 ms-2">
                          {g.category || g.genre}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Desktop Extra Navigation (Explore, Community, Marketplace, Friends/Chat, GTA 6 Hub, Admin Sync) */}
          <nav className="hidden md:flex items-center gap-2 overflow-x-auto">
            {desktopExtraItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#7C3AED]/20 text-[#7C3AED] dark:text-white border border-[#A855F7]/40'
                      : 'text-slate-600 dark:text-[#9CA3AF] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.badge && item.badge > 0 ? (
                    <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#EF4444] px-1 text-[10px] font-bold text-white tabular-nums">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Mobile Quick Hub Strip (Games, Explore, Community, Marketplace) */}
        <div className="md:hidden flex items-center gap-1.5 overflow-x-auto px-3 pb-2 border-t border-slate-200/50 dark:border-white/5 pt-1.5">
          <button
            type="button"
            onClick={() => onSelectTab('games')}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'games'
                ? 'bg-[#7C3AED] text-white'
                : 'bg-slate-200/70 dark:bg-[#161129] text-slate-700 dark:text-[#C4B5FD]'
            }`}
          >
            <Gamepad2 className="h-3 w-3" />
            <span>{t.navGamesShort}</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('explore')}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'explore'
                ? 'bg-[#7C3AED] text-white'
                : 'bg-slate-200/70 dark:bg-[#161129] text-slate-700 dark:text-[#C4B5FD]'
            }`}
          >
            <Compass className="h-3 w-3" />
            <span>{t.navExplore}</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('community')}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'community'
                ? 'bg-[#7C3AED] text-white'
                : 'bg-slate-200/70 dark:bg-[#161129] text-slate-700 dark:text-[#C4B5FD]'
            }`}
          >
            <Radio className="h-3 w-3" />
            <span>{t.navCommunity}</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('marketplace')}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'marketplace'
                ? 'bg-[#7C3AED] text-white'
                : 'bg-slate-200/70 dark:bg-[#161129] text-slate-700 dark:text-[#C4B5FD]'
            }`}
          >
            <ShoppingBag className="h-3 w-3" />
            <span>{t.navMarketplace}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
