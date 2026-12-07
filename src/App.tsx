/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {useCallback, useEffect, useState} from 'react';
import {Film, Home, PenSquare, Plus, User, Users, X} from 'lucide-react';
import {AdminSyncView} from './components/AdminSyncView';
import {AuthProfileView} from './components/AuthProfileView';
import {AvatarBadge} from './components/AvatarBadge';
import {CommunityHubView} from './components/CommunityHubView';
import {ExploreKnowledgeView} from './components/ExploreKnowledgeView';
import {FicgHeader} from './components/FicgHeader';
import {FriendsChatView} from './components/FriendsChatView';
import {GameSectionsView} from './components/GameSectionsView';
import {Gta6HubView} from './components/Gta6HubView';
import {HomeFeedView} from './components/HomeFeedView';
import {MarketplaceView} from './components/MarketplaceView';
import {ReelsView} from './components/ReelsView';
import {DEFAULT_COUNTRIES} from './data/countries';
import {getLanguageDir, getTranslations} from './i18n/translations';
import {apiRequest} from './services/api';
import {ficgChatSocket} from './services/chatSocket';
import {
  readOfflineSnapshot,
  toggleSavedOfflineItem,
  writeOfflineBundle,
} from './services/offlineDb';
import {
  AppTab,
  CommunityPost,
  CountryCommunitySummary,
  CountryOption,
  CountryScope,
  FriendSuggestion,
  GameCode,
  GameInfo,
  LanguageCode,
  NewsArticle,
  NotificationsResponse,
  SyncManifest,
  UserNotificationItem,
  UserProfile,
} from './types/ficg';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [language, setLanguage] = useState<LanguageCode>('ar');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  // Auth & Location Scope (Arabic default on initial launch; fallback country list included)
  const [user, setUser] = useState<UserProfile | null>(null);
  const [countries, setCountries] = useState<CountryOption[]>(DEFAULT_COUNTRIES);
  const [activeCountryCode, setActiveCountryCode] = useState<string>('DZ');
  const [scope, setScope] = useState<CountryScope>('world');

  // Offline-first News, Codes & Games state (sourced from IndexedDB + synced from server)
  const [manifest, setManifest] = useState<SyncManifest | null>(null);
  const [games, setGames] = useState<GameInfo[]>([]);
  const [news, setNews] = useState<NewsArticle[]>([]);
  const [codes, setCodes] = useState<GameCode[]>([]);
  const [savedOfflineKeys, setSavedOfflineKeys] = useState<string[]>([]);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [hubGameFilter, setHubGameFilter] = useState<string>('all');
  const [reelsGameFilter, setReelsGameFilter] = useState<string>('all');

  // Live Community Feed state
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [friendSuggestions, setFriendSuggestions] = useState<FriendSuggestion[]>([]);
  const [communities, setCommunities] = useState<CountryCommunitySummary[]>([]);
  const [isLoadingFeed, setIsLoadingFeed] = useState<boolean>(false);
  const [feedError, setFeedError] = useState<string>('');
  const [apkInfo, setApkInfo] = useState<{
    apkAvailable: boolean;
    sizeBytes: number;
    downloadUrl: string | null;
  }>({apkAvailable: false, sizeBytes: 0, downloadUrl: null});

  // Notifications, Chat Unread & Quick Create Modal
  const [chatUnreadCount, setChatUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<UserNotificationItem[]>([]);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);
  const [createSheetOpen, setCreateSheetOpen] = useState(false);
  const [reelsUploadNonce, setReelsUploadNonce] = useState(0);

  const t = getTranslations(language);

  // Apply RTL/LTR and language attribute to <html>
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = getLanguageDir(language);
  }, [language]);

  // Apply Tailwind v4 .dark class on <html>
  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  // Load IndexedDB cache immediately on boot (works offline with zero network)
  const loadLocalCache = useCallback(async () => {
    const snap = await readOfflineSnapshot();
    if (snap.manifest) setManifest(snap.manifest);
    if (snap.games.length > 0) setGames(snap.games);
    if (snap.news.length > 0) setNews(snap.news);
    if (snap.codes.length > 0) setCodes(snap.codes);
    setSavedOfflineKeys(snap.savedKeys);
    return snap;
  }, []);

  // Sync bundle with backend when online and new version is available (or cache empty)
  const syncOfflineBundle = useCallback(async (force = false) => {
    if (!navigator.onLine) return;
    setIsSyncing(true);
    try {
      const localSnap = await readOfflineSnapshot();
      const serverManifest = await apiRequest<
        SyncManifest & {newsCount: number; codesCount: number}
      >('/api/sync/manifest');

      const needsSync =
        force ||
        !localSnap.manifest ||
        localSnap.news.length === 0 ||
        serverManifest.releaseVersion > localSnap.manifest.releaseVersion;

      if (needsSync) {
        const bundle = await apiRequest<{
          manifest: SyncManifest;
          games: GameInfo[];
          news: NewsArticle[];
          codes: GameCode[];
        }>('/api/sync/bundle');
        const syncedManifest = await writeOfflineBundle(bundle);
        setManifest(syncedManifest);
        setGames(bundle.games);
        setNews(bundle.news);
        setCodes(bundle.codes);
      }
    } catch {
      // Offline or network drop: preserve existing local IndexedDB cache
    } finally {
      setIsSyncing(false);
    }
  }, []);

  const loadFeedAndDiscovery = useCallback(
    async (countryCode: string, currentScope: CountryScope) => {
      if (!navigator.onLine) return;
      setIsLoadingFeed(true);
      setFeedError('');
      try {
        const [homeRes, postsRes] = await Promise.all([
          apiRequest<{
            games: GameInfo[];
            friendSuggestions: FriendSuggestion[];
            communities: CountryCommunitySummary[];
          }>(`/api/home?country=${encodeURIComponent(countryCode)}`),
          apiRequest<{posts: CommunityPost[]}>(
            `/api/posts?scope=${encodeURIComponent(currentScope)}&country=${encodeURIComponent(
              countryCode
            )}`
          ),
        ]);
        if (homeRes.games.length > 0) setGames(homeRes.games);
        setFriendSuggestions(homeRes.friendSuggestions);
        setCommunities(homeRes.communities);
        setPosts(postsRes.posts);
      } catch (err) {
        setFeedError(
          err instanceof Error
            ? err.message
            : 'Unable to sync community feed right now.'
        );
      } finally {
        setIsLoadingFeed(false);
      }
    },
    []
  );

  // Initial bootstrap: load IndexedDB first, then hydrate auth, countries, sync & feed
  useEffect(() => {
    let active = true;
    (async () => {
      await loadLocalCache();
      if (!navigator.onLine) return;

      try {
        const [countriesRes, meRes, androidRes] = await Promise.all([
          apiRequest<{countries: CountryOption[]}>('/api/countries'),
          apiRequest<{user: UserProfile | null}>('/api/auth/me'),
          apiRequest<{
            apkAvailable: boolean;
            sizeBytes: number;
            downloadUrl: string | null;
          }>('/api/android/status').catch(() => ({
            apkAvailable: false,
            sizeBytes: 0,
            downloadUrl: null,
          })),
        ]);
        if (!active) return;
        if (countriesRes.countries.length > 0) {
          setCountries(countriesRes.countries);
        }
        if (meRes.user) {
          setUser(meRes.user);
          setActiveCountryCode(meRes.user.countryCode);
          setLanguage(meRes.user.language);
        }
        setApkInfo(androidRes);
      } catch {
        // Offline fallback
      }

      if (active) {
        await syncOfflineBundle(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [loadLocalCache, syncOfflineBundle]);

  // Reload community posts when scope or country changes
  useEffect(() => {
    loadFeedAndDiscovery(activeCountryCode, scope);
  }, [activeCountryCode, scope, loadFeedAndDiscovery]);

  // Auto-sync listener when internet connection is restored
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      syncOfflineBundle(false);
      loadFeedAndDiscovery(activeCountryCode, scope);
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [activeCountryCode, scope, syncOfflineBundle, loadFeedAndDiscovery]);

  const handleToggleSaveOffline = async (type: 'news' | 'code', id: string) => {
    const updatedKeys = await toggleSavedOfflineItem(type, id);
    setSavedOfflineKeys(updatedKeys);
  };

  const refreshNotificationsAndBadges = useCallback(async () => {
    if (!user || !navigator.onLine) {
      setChatUnreadCount(0);
      setNotifications([]);
      setUnreadNotificationsCount(0);
      return;
    }
    try {
      const res = await apiRequest<NotificationsResponse>('/api/notifications');
      setNotifications(res.notifications || []);
      setUnreadNotificationsCount(res.unreadNotifications || 0);
      setChatUnreadCount(res.unreadMessages + res.pendingFriendRequests);
    } catch {
      // Ignore offline transient
    }
  }, [user]);

  const handleMarkNotificationsRead = useCallback(async () => {
    if (!user) return;
    try {
      await apiRequest('/api/notifications/read', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setUnreadNotificationsCount(0);
      setNotifications((prev) => prev.map((n) => ({...n, isRead: true})));
    } catch {
      // Ignore transient
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      ficgChatSocket.disconnect();
      setChatUnreadCount(0);
      setNotifications([]);
      setUnreadNotificationsCount(0);
      return;
    }
    ficgChatSocket.connect(user.id);
    refreshNotificationsAndBadges();

    const unsub = ficgChatSocket.subscribe((ev) => {
      if (
        ev.type === 'chat:message' ||
        ev.type === 'chat:status' ||
        ev.type === 'friend:request' ||
        ev.type === 'friend:accepted' ||
        ev.type === 'friend:removed' ||
        ev.type === 'notification:new'
      ) {
        refreshNotificationsAndBadges();
      }
    });
    return () => {
      unsub();
    };
  }, [user, refreshNotificationsAndBadges]);

  const handleUserChange = (nextUser: UserProfile | null) => {
    setUser(nextUser);
    if (nextUser) {
      setActiveCountryCode(nextUser.countryCode);
      setLanguage(nextUser.language);
    } else {
      ficgChatSocket.disconnect();
      setChatUnreadCount(0);
      setNotifications([]);
      setUnreadNotificationsCount(0);
    }
    loadFeedAndDiscovery(nextUser?.countryCode || activeCountryCode, scope);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-black dark:text-[#F8FAFC] transition-colors pb-20 md:pb-0">
      <FicgHeader
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        language={language}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        user={user}
        games={games}
        onSelectGameHub={(gameId) => {
          setHubGameFilter(gameId);
          setActiveTab('games');
        }}
        chatUnreadCount={chatUnreadCount}
        notifications={notifications}
        unreadNotificationsCount={unreadNotificationsCount}
        onMarkNotificationsRead={handleMarkNotificationsRead}
        apkInfo={apkInfo}
      />

      <main className="flex-1">
        {activeTab === 'home' && (
          <HomeFeedView
            language={language}
            user={user}
            countries={countries}
            activeCountryCode={activeCountryCode}
            onChangeCountryCode={setActiveCountryCode}
            scope={scope}
            onChangeScope={setScope}
            games={games}
            posts={posts}
            trendingNews={news.filter((n) => n.isTrending).slice(0, 4)}
            friendSuggestions={friendSuggestions}
            communities={communities}
            isOnline={isOnline}
            manifest={manifest}
            isSyncing={isSyncing}
            isLoadingFeed={isLoadingFeed}
            feedError={feedError}
            onRetryFeed={() => loadFeedAndDiscovery(activeCountryCode, scope)}
            onSyncNow={() => syncOfflineBundle(true)}
            onPostCreated={() => loadFeedAndDiscovery(activeCountryCode, scope)}
            onSelectGameForHub={(gameId) => {
              setHubGameFilter(gameId);
              setActiveTab('games');
            }}
            onNavigateTab={setActiveTab}
            onOpenNewsArticle={(article) => {
              setHubGameFilter(article.gameId);
              setActiveTab('games');
            }}
          />
        )}

        {activeTab === 'games' && (
          <GameSectionsView
            language={language}
            user={user}
            games={games}
            news={news}
            codes={codes}
            savedKeys={savedOfflineKeys}
            onToggleSaveOffline={handleToggleSaveOffline}
            manifest={manifest}
            isOnline={isOnline}
            isSyncing={isSyncing}
            onSyncNow={() => syncOfflineBundle(true)}
            initialGameFilter={hubGameFilter}
            onNavigateTab={setActiveTab}
            onOpenVideoFeedForGame={(gameId) => {
              setReelsGameFilter(gameId);
              setActiveTab('reels');
            }}
          />
        )}

        {activeTab === 'reels' && (
          <ReelsView
            language={language}
            user={user}
            games={games}
            initialGameFilter={reelsGameFilter}
            openUploadNonce={reelsUploadNonce}
            onNavigateTab={setActiveTab}
            onOpenGameHub={(gameId) => {
              setHubGameFilter(gameId);
              setActiveTab('games');
            }}
          />
        )}

        {activeTab === 'chat' && (
          <FriendsChatView
            language={language}
            user={user}
            games={games}
            onNavigateTab={setActiveTab}
            onUnreadChange={setChatUnreadCount}
          />
        )}

        {activeTab === 'explore' && (
          <ExploreKnowledgeView
            language={language}
            user={user}
            games={games}
            onNavigateTab={setActiveTab}
            onOpenGameHub={(gameId) => {
              setHubGameFilter(gameId);
              setActiveTab('games');
            }}
            onOpenReelsForGame={(gameId) => {
              setReelsGameFilter(gameId);
              setActiveTab('reels');
            }}
          />
        )}

        {activeTab === 'community' && (
          <CommunityHubView
            language={language}
            user={user}
            games={games}
            onNavigateTab={setActiveTab}
          />
        )}

        {activeTab === 'marketplace' && (
          <MarketplaceView
            language={language}
            user={user}
            onNavigateTab={setActiveTab}
          />
        )}

        {activeTab === 'gta6' && <Gta6HubView />}

        {activeTab === 'profile' && (
          <AuthProfileView
            user={user}
            onUserChange={handleUserChange}
            countries={countries}
            language={language}
            onChangeLanguage={setLanguage}
            theme={theme}
            onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
          />
        )}

        {activeTab === 'admin' && (
          <AdminSyncView
            games={games}
            news={news}
            codes={codes}
            manifest={manifest}
            onAfterAdminMutation={() => syncOfflineBundle(true)}
          />
        )}
      </main>

      {/* Mobile Mockup 5-Slot Bottom Navigation Bar (Home | Short Videos | + FAB | Friends | Profile) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 dark:border-[#9333EA]/30 bg-white/95 dark:bg-black/95 backdrop-blur-xl px-2 py-1.5"
      >
        <div className="mx-auto grid max-w-md grid-cols-5 items-center">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className={`flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-semibold cursor-pointer ${
              activeTab === 'home'
                ? 'text-[#7C3AED] dark:text-white'
                : 'text-slate-500 dark:text-[#9CA3AF]'
            }`}
          >
            <Home className={`h-5 w-5 ${activeTab === 'home' ? 'text-[#A855F7]' : ''}`} />
            <span className="truncate max-w-[64px]">{t.navHomeFull}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('reels')}
            className={`relative flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-semibold cursor-pointer ${
              activeTab === 'reels'
                ? 'text-[#7C3AED] dark:text-white'
                : 'text-slate-500 dark:text-[#9CA3AF]'
            }`}
          >
            <Film className={`h-5 w-5 ${activeTab === 'reels' ? 'text-[#A855F7]' : ''}`} />
            <span className="truncate max-w-[68px]">{t.navReelsFull}</span>
            {activeTab === 'reels' && (
              <span className="mt-0.5 h-0.5 w-7 rounded-full bg-gradient-to-r from-[#7C3AED] to-[#EC4899]" />
            )}
          </button>

          {/* Elevated Center Glowing + Button */}
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setCreateSheetOpen(true)}
              aria-label={t.createActionTitle}
              className="-mt-4 flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-tr from-[#7C3AED] via-[#A855F7] to-[#EC4899] text-white shadow-[0_0_22px_rgba(168,85,247,0.75)] ring-4 ring-white dark:ring-[#08060F] active:scale-95 transition-transform cursor-pointer"
            >
              <Plus className="h-6 w-6" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className={`relative flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-semibold cursor-pointer ${
              activeTab === 'chat'
                ? 'text-[#7C3AED] dark:text-white'
                : 'text-slate-500 dark:text-[#9CA3AF]'
            }`}
          >
            <div className="relative">
              <Users className={`h-5 w-5 ${activeTab === 'chat' ? 'text-[#A855F7]' : ''}`} />
              {chatUnreadCount > 0 && (
                <span className="absolute -top-1 -end-2 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-gradient-to-r from-[#EF4444] to-[#EC4899] px-1 text-[9px] font-bold text-white tabular-nums">
                  {chatUnreadCount > 99 ? '99+' : chatUnreadCount}
                </span>
              )}
            </div>
            <span className="truncate max-w-[64px]">{t.navFriendsShort}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-semibold cursor-pointer ${
              activeTab === 'profile'
                ? 'text-[#EC4899] dark:text-white'
                : 'text-slate-500 dark:text-[#9CA3AF]'
            }`}
          >
            {user ? (
              <AvatarBadge
                displayName={user.displayName}
                avatarUrl={user.avatarUrl}
                avatarColor={user.avatarColor}
                size="xs"
                ringState={activeTab === 'profile' ? 'neon' : 'none'}
              />
            ) : (
              <User className={`h-5 w-5 ${activeTab === 'profile' ? 'text-[#EC4899]' : ''}`} />
            )}
            <span className="truncate max-w-[64px]">{t.navProfileFull}</span>
          </button>
        </div>
      </nav>

      {/* Center '+' Quick Create Action Sheet */}
      {createSheetOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-3xl border border-[#9333EA]/40 bg-white dark:bg-[#130F21] p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-2.5">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {t.createActionTitle}
              </h3>
              <button
                type="button"
                onClick={() => setCreateSheetOpen(false)}
                className="rounded-full p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setCreateSheetOpen(false);
                if (!user) {
                  setActiveTab('profile');
                } else {
                  setActiveTab('reels');
                  setReelsUploadNonce((n) => n + 1);
                }
              }}
              className="flex w-full items-center gap-3 rounded-2xl bg-gradient-to-r from-[#7C3AED] via-[#9333EA] to-[#EC4899] px-4 py-3 text-start text-white shadow-lg cursor-pointer"
            >
              <Film className="h-5 w-5 shrink-0" />
              <div>
                <div className="text-xs font-bold">{t.uploadVideoBtn}</div>
                <div className="text-[11px] text-white/80">{t.videoUploadTitle}</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setCreateSheetOpen(false);
                setActiveTab(user ? 'home' : 'profile');
              }}
              className="flex w-full items-center gap-3 rounded-2xl border border-[#9333EA]/35 bg-slate-50 dark:bg-[#0B0815] px-4 py-3 text-start text-slate-900 dark:text-white cursor-pointer"
            >
              <PenSquare className="h-5 w-5 shrink-0 text-[#A855F7]" />
              <div>
                <div className="text-xs font-bold">{t.createPostOption}</div>
                <div className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                  {t.createPostPlaceholder}
                </div>
              </div>
            </button>
          </div>
        </div>
      )}

      <footer className="hidden md:block mt-16 border-t border-slate-200 dark:border-[#9333EA]/25 bg-white dark:bg-black">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8 text-xs text-slate-500 dark:text-[#9CA3AF]">
          <div className="font-semibold text-slate-700 dark:text-[#DDD6FE]">
            Face Intel Community Gaming (FICG) · PC · PlayStation · Xbox · Mobile
          </div>
          <div className="text-[#EC4899] font-medium">
            {t.heroTagline}
          </div>
        </div>
      </footer>
    </div>
  );
}
