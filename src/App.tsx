/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {useCallback, useEffect, useState} from 'react';
import {Download} from 'lucide-react';
import {AdminSyncView} from './components/AdminSyncView';
import {AuthProfileView} from './components/AuthProfileView';
import {FicgHeader} from './components/FicgHeader';
import {Gta6HubView} from './components/Gta6HubView';
import {HomeFeedView} from './components/HomeFeedView';
import {OfflineHubView} from './components/OfflineHubView';
import {DEFAULT_COUNTRIES} from './data/countries';
import {getLanguageDir} from './i18n/translations';
import {apiRequest} from './services/api';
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
  SyncManifest,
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

  // Live Community Feed state
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [friendSuggestions, setFriendSuggestions] = useState<FriendSuggestion[]>([]);
  const [communities, setCommunities] = useState<CountryCommunitySummary[]>([]);
  const [apkInfo, setApkInfo] = useState<{
    apkAvailable: boolean;
    sizeBytes: number;
    downloadUrl: string | null;
  }>({apkAvailable: false, sizeBytes: 0, downloadUrl: null});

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
  const syncOfflineBundle = useCallback(
    async (force = false) => {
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
    },
    []
  );

  const loadFeedAndDiscovery = useCallback(
    async (countryCode: string, currentScope: CountryScope) => {
      if (!navigator.onLine) return;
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
      } catch {
        // Keep last loaded community state if offline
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

  const handleUserChange = (nextUser: UserProfile | null) => {
    setUser(nextUser);
    if (nextUser) {
      setActiveCountryCode(nextUser.countryCode);
      setLanguage(nextUser.language);
    }
    loadFeedAndDiscovery(nextUser?.countryCode || activeCountryCode, scope);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-[#0D0D10] dark:text-[#F4F2ED] transition-colors">
      <FicgHeader
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        language={language}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        user={user}
      />

      {apkInfo.apkAvailable && apkInfo.downloadUrl && (
        <div className="border-b border-[#EC4899]/25 bg-gradient-to-r from-[#EC4899]/10 via-[#8B5CF6]/10 to-transparent">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6 lg:px-8">
            <div className="text-xs sm:text-sm font-medium text-slate-800 dark:text-[#F4F2ED]">
              {language === 'ar'
                ? `تطبيق Android جاهز للتثبيت (FICG-app.apk · ${(apkInfo.sizeBytes / (1024 * 1024)).toFixed(1)} MB)`
                : `Android App ready to install (FICG-app.apk · ${(apkInfo.sizeBytes / (1024 * 1024)).toFixed(1)} MB)`}
            </div>
            <a
              href={apkInfo.downloadUrl}
              download="FICG-app.apk"
              className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-[#EC4899] to-[#8B5CF6] px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:opacity-95 transition-opacity"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{language === 'ar' ? 'تحميل APK الآن' : 'Download APK'}</span>
            </a>
          </div>
        </div>
      )}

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
          <OfflineHubView
            language={language}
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

      <footer className="mt-16 border-t border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D0D10]">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8 text-xs text-slate-500 dark:text-[#9CA3AF]">
          <div>
            Face Intel Community Gaming (FICG) · PC · PlayStation · Xbox · Mobile
          </div>
          <div>
            نسخة احتياطية للأرشيف الأصلي محفوظة في <code className="font-mono">backup_gta6_v1/</code>
          </div>
        </div>
      </footer>
    </div>
  );
}
