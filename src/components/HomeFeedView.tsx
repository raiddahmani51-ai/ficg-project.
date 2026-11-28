import {
  ArrowLeft,
  Gamepad2,
  Globe2,
  Languages,
  MapPin,
  RefreshCw,
  Send,
  Users,
  WifiOff,
} from 'lucide-react';
import {FormEvent, useState} from 'react';
import {
  getLanguageDir,
  getTranslations,
  translateContentOnly,
  translateErrorCode,
} from '../i18n/translations';
import {ApiError, apiRequest} from '../services/api';
import {
  AppTab,
  CommunityPost,
  CountryCommunitySummary,
  CountryOption,
  CountryScope,
  FriendSuggestion,
  GameInfo,
  LanguageCode,
  NewsArticle,
  SyncManifest,
  UserProfile,
} from '../types/ficg';
import {MediaFrame} from './MediaFrame';

interface HomeFeedViewProps {
  language: LanguageCode;
  user: UserProfile | null;
  countries: CountryOption[];
  activeCountryCode: string;
  onChangeCountryCode: (code: string) => void;
  scope: CountryScope;
  onChangeScope: (scope: CountryScope) => void;
  games: GameInfo[];
  posts: CommunityPost[];
  trendingNews: NewsArticle[];
  friendSuggestions: FriendSuggestion[];
  communities: CountryCommunitySummary[];
  isOnline: boolean;
  manifest: SyncManifest | null;
  isSyncing: boolean;
  onSyncNow: () => void;
  onPostCreated: () => void;
  onSelectGameForHub: (gameId: string) => void;
  onNavigateTab: (tab: AppTab) => void;
  onOpenNewsArticle: (article: NewsArticle) => void;
}

export function HomeFeedView({
  language,
  user,
  countries,
  activeCountryCode,
  onChangeCountryCode,
  scope,
  onChangeScope,
  games,
  posts,
  trendingNews,
  friendSuggestions,
  communities,
  isOnline,
  manifest,
  isSyncing,
  onSyncNow,
  onPostCreated,
  onSelectGameForHub,
  onNavigateTab,
  onOpenNewsArticle,
}: HomeFeedViewProps) {
  const t = getTranslations(language);
  const isRtl = getLanguageDir(language) === 'rtl';

  const getCountryDisplay = (code: string, fallbackName: string) => {
    const match = countries.find((c) => c.code === code);
    if (!match) return fallbackName;
    return language === 'ar' ? match.nameAr : match.nameEn;
  };

  const [postContent, setPostContent] = useState('');
  const [postGameId, setPostGameId] = useState('gta6');
  const [postError, setPostError] = useState('');
  const [submittingPost, setSubmittingPost] = useState(false);
  const [translatedPostIds, setTranslatedPostIds] = useState<Record<string, boolean>>({});
  const [selectedGameFilter, setSelectedGameFilter] = useState('all');

  const visiblePosts =
    selectedGameFilter === 'all'
      ? posts
      : posts.filter((p) => p.gameId === selectedGameFilter);

  const activeCountry =
    countries.find((c) => c.code === activeCountryCode) || countries[0];

  const handlePublishPost = async (e: FormEvent) => {
    e.preventDefault();
    setPostError('');
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    if (postContent.trim().length < 3) {
      setPostError(t.errPostLength);
      return;
    }
    setSubmittingPost(true);
    try {
      await apiRequest('/api/posts', {
        method: 'POST',
        body: JSON.stringify({
          content: postContent.trim(),
          gameId: postGameId,
        }),
      });
      setPostContent('');
      onPostCreated();
    } catch (err) {
      if (err instanceof ApiError) {
        setPostError(translateErrorCode(err.errorCode || err.message, language));
      } else {
        setPostError(t.errGeneric);
      }
    } finally {
      setSubmittingPost(false);
    }
  };

  const toggleTranslatePost = (id: string) => {
    setTranslatedPostIds((prev) => ({...prev, [id]: !prev[id]}));
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-10">
      {/* Offline / Sync Status Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#16161C] px-4 py-3 text-xs">
        <div className="flex items-center gap-2 text-slate-700 dark:text-[#D1D5DB]">
          {!isOnline ? (
            <>
              <WifiOff className="h-4 w-4 text-[#F59E0B] shrink-0" />
              <span>{t.offlineModeNotice}</span>
            </>
          ) : (
            <span>
              {t.offlineReady}
              {manifest?.lastClientSyncedAt && (
                <span className="text-slate-500 dark:text-[#9CA3AF]">
                  {' '}
                  · {t.lastUpdated}:{' '}
                  {new Date(manifest.lastClientSyncedAt).toLocaleString(
                    language === 'ar' ? 'ar-DZ' : language
                  )}
                </span>
              )}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onSyncNow}
          disabled={!isOnline || isSyncing}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] px-3 py-1.5 font-medium text-slate-900 dark:text-[#F4F2ED] hover:bg-slate-100 dark:hover:bg-white/5 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
          <span>{t.syncNow}</span>
        </button>
      </div>

      {/* Hero Split */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-center space-y-4">
          <div className="text-xs font-semibold text-[#EC4899]">
            {t.heroTagline}
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold leading-tight text-slate-900 dark:text-[#F4F2ED] text-balance">
            {t.heroTitle}
          </h1>
          <p className="text-sm sm:text-base leading-relaxed text-slate-600 dark:text-[#9CA3AF] max-w-2xl">
            {t.heroSubtitle}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigateTab('games')}
              className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-[#EC4899] to-[#8B5CF6] px-5 py-2.5 text-sm font-semibold text-white hover:opacity-95 cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>{t.navGamesCodes}</span>
              <ArrowLeft className="h-4 w-4 ltr:rotate-180" />
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('gta6')}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#18181D] px-5 py-2.5 text-sm font-semibold text-slate-900 dark:text-[#F4F2ED] hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>{t.navGta6}</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 relative min-h-[220px] overflow-hidden rounded-2xl border border-slate-200 dark:border-white/10">
          <MediaFrame
            src="/src/assets/images/hero_vice_sunset_1795272301879.jpg"
            alt="Face Intel Community Gaming"
            className="h-full w-full"
            imgClassName="h-full w-full object-cover"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0D0D10]/90 via-[#0D0D10]/20 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-4 flex items-center justify-between text-xs text-[#F4F2ED]">
            <span>PC · PlayStation · Xbox · Mobile</span>
            <span className="font-mono text-[#F59E0B]">FICG 2026</span>
          </div>
        </div>
      </section>

      {/* Popular Games Strip */}
      <section className="space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3">
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-[#F4F2ED]">
            {t.popularGames}
          </h2>
          <button
            type="button"
            onClick={() => onNavigateTab('games')}
            className="text-xs font-semibold text-[#EC4899] hover:underline cursor-pointer"
          >
            {t.allGames} {isRtl ? '←' : '→'}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {games.slice(0, 5).map((game) => (
            <button
              key={game.id}
              type="button"
              onClick={() => onSelectGameForHub(game.id)}
              className="group relative overflow-hidden rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#18181D] text-start transition-colors hover:border-[#EC4899]/60 cursor-pointer"
            >
              <MediaFrame
                src={game.coverImage}
                alt={game.name}
                className="aspect-[4/3] w-full"
                imgClassName="group-hover:scale-105"
              />
              <div className="p-3">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-[#F4F2ED] truncate">
                  {game.name}
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#9CA3AF] truncate">
                  {game.genre}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Main 2-Column Layout: Community Feed + Sidebar Discovery */}
      <section className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        {/* Main Feed Column */}
        <div className="lg:col-span-8 space-y-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 dark:border-white/10 pb-3">
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-[#F4F2ED]">
              {t.communityFeed}
            </h2>

            {/* Country / Neighbors / World Scope Filter */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#18181D] p-1 border border-slate-200 dark:border-white/10">
                {(
                  [
                    {id: 'country', label: t.scopeCountry},
                    {id: 'neighbors', label: t.scopeNeighbors},
                    {id: 'world', label: t.scopeWorld},
                  ] as {id: CountryScope; label: string}[]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onChangeScope(item.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      scope === item.id
                        ? 'bg-[#EC4899] text-white'
                        : 'text-slate-600 dark:text-[#9CA3AF] hover:text-slate-900 dark:hover:text-[#F4F2ED]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {!user && countries.length > 0 && (
                <select
                  aria-label={t.selectCountryAria}
                  value={activeCountryCode}
                  onChange={(e) => onChangeCountryCode(e.target.value)}
                  className="rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#18181D] px-2.5 py-1.5 text-xs text-slate-900 dark:text-[#F4F2ED]"
                >
                  {countries.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.flag} {language === 'ar' ? c.nameAr : c.nameEn}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* Game Filter Bar for Posts */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedGameFilter('all')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                selectedGameFilter === 'all'
                  ? 'bg-slate-900 dark:bg-white/15 text-white'
                  : 'border border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#9CA3AF]'
              }`}
            >
              {t.allGames}
            </button>
            {games.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setSelectedGameFilter(g.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedGameFilter === g.id
                    ? 'bg-slate-900 dark:bg-white/15 text-white'
                    : 'border border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#9CA3AF]'
                }`}
              >
                {g.name}
              </button>
            ))}
          </div>

          {/* Post Composer */}
          <form
            onSubmit={handlePublishPost}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#18181D] p-4 space-y-3"
          >
            <textarea
              value={postContent}
              onChange={(e) => setPostContent(e.target.value)}
              rows={2}
              placeholder={user ? t.createPostPlaceholder : t.guestPostPrompt}
              className="w-full resize-none rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D10] p-3 text-sm text-slate-900 dark:text-[#F4F2ED] placeholder-slate-400 focus:border-[#EC4899] focus:outline-none"
            />
            {postError && <p className="text-xs text-[#F43F5E]">{postError}</p>}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Gamepad2 className="h-4 w-4 text-[#EC4899]" />
                <select
                  value={postGameId}
                  onChange={(e) => setPostGameId(e.target.value)}
                  className="rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D10] px-2.5 py-1.5 text-xs text-slate-900 dark:text-[#F4F2ED]"
                >
                  {games.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
                {activeCountry && (
                  <span className="text-xs text-slate-500 dark:text-[#9CA3AF]">
                    {activeCountry.flag} {language === 'ar' ? activeCountry.nameAr : activeCountry.nameEn}
                  </span>
                )}
              </div>

              {user ? (
                <button
                  type="submit"
                  disabled={submittingPost}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#EC4899] to-[#8B5CF6] px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{t.publishPost}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigateTab('profile')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#EC4899] to-[#8B5CF6] px-4 py-2 text-xs font-semibold text-white hover:opacity-95 cursor-pointer"
                >
                  <span>{t.loginTitle}</span>
                </button>
              )}
            </div>
          </form>

          {/* Posts List */}
          <div className="space-y-4">
            {visiblePosts.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#18181D] p-8 text-center text-sm text-slate-500 dark:text-[#9CA3AF]">
                {t.noPostsFound}
              </div>
            ) : (
              visiblePosts.map((post) => {
                const isTranslated = Boolean(translatedPostIds[post.id]);
                const displayedText = isTranslated
                  ? translateContentOnly(post.content, language)
                  : post.content;

                return (
                  <article
                    key={post.id}
                    className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#18181D] p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
                          style={{backgroundColor: post.authorAvatarColor}}
                        >
                          {post.authorDisplayName.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-[#F4F2ED]">
                            {/* Usernames are never translated */}
                            <span>{post.authorDisplayName}</span>
                            {post.authorIsVip && (
                              <span className="text-xs font-semibold text-[#F59E0B]">
                                · VIP
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-[#9CA3AF]">
                            <span>{post.gameName}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {getCountryDisplay(post.countryCode, post.countryName)}
                              {post.regionState ? ` (${post.regionState})` : ''}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{post.authorPlatforms.join(' / ')}</span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => toggleTranslatePost(post.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-white/10 px-2.5 py-1 text-xs text-slate-600 dark:text-[#D1D5DB] hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer shrink-0"
                      >
                        <Languages className="h-3.5 w-3.5 text-[#EC4899]" />
                        <span>{isTranslated ? t.showOriginalBtn : t.translateBtn}</span>
                      </button>
                    </div>

                    <p className="text-sm sm:text-[15px] leading-relaxed text-slate-800 dark:text-[#E5E7EB]">
                      {displayedText}
                    </p>

                    {isTranslated && (
                      <div className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D10] p-2.5 text-xs text-slate-500 dark:text-[#9CA3AF]">
                        <span className="font-semibold">{t.translatedLabel}: </span>
                        <span>{post.content}</span>
                      </div>
                    )}

                    {post.mediaUrl && (
                      <MediaFrame
                        src={post.mediaUrl}
                        alt={post.gameName}
                        className="aspect-video w-full rounded-lg"
                      />
                    )}

                    <div className="flex items-center justify-between border-t border-slate-200 dark:border-white/10 pt-3 text-xs text-slate-500 dark:text-[#9CA3AF] tabular-nums">
                      <span>
                        {post.likesCount} {t.likesWord} · {post.commentsCount} {t.commentsWord}
                      </span>
                      <span>{post.createdAt.slice(0, 10)}</span>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </div>

        {/* Discovery Sidebar: Trending News, Friend Suggestions, Communities */}
        <aside className="lg:col-span-4 space-y-6">
          {/* Trending News */}
          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#18181D] p-5 space-y-4">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-[#F4F2ED]">
              {t.trendingPosts}
            </h3>
            <div className="divide-y divide-slate-200 dark:divide-white/10">
              {trendingNews.map((article) => (
                <button
                  key={article.id}
                  type="button"
                  onClick={() => onOpenNewsArticle(article)}
                  className="block w-full py-3 text-start first:pt-0 last:pb-0 group cursor-pointer"
                >
                  <div className="text-[11px] text-[#EC4899]">
                    {article.category} · {article.publishedAt}
                  </div>
                  <h4 className="mt-1 text-sm font-semibold text-slate-900 dark:text-[#F4F2ED] group-hover:text-[#EC4899] transition-colors line-clamp-2">
                    {article.title}
                  </h4>
                </button>
              ))}
            </div>
          </div>

          {/* Friend Suggestions (Privacy-safe: country/general region only) */}
          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#18181D] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-[#F4F2ED]">
                {t.friendSuggestions}
              </h3>
              <Users className="h-4 w-4 text-[#EC4899]" />
            </div>
            <div className="space-y-3">
              {friendSuggestions.map((player) => (
                <div
                  key={player.id}
                  className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-white/5 pb-3 last:border-0 last:pb-0"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                      style={{backgroundColor: player.avatarColor}}
                    >
                      {player.displayName.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-[#F4F2ED] truncate">
                        {player.displayName}
                      </div>
                      <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-[#9CA3AF] truncate">
                        <MapPin className="h-3 w-3 shrink-0" />
                        <span>
                          {getCountryDisplay(player.countryCode, player.countryName)}
                          {player.regionState ? ` · ${player.regionState}` : ''}
                        </span>
                      </div>
                    </div>
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-[#9CA3AF] shrink-0">
                    {player.platforms[0]}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Country Communities */}
          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#18181D] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-[#F4F2ED]">
                {t.discoverCommunities}
              </h3>
              <Globe2 className="h-4 w-4 text-[#8B5CF6]" />
            </div>
            <div className="space-y-2">
              {communities.map((comm) => (
                <button
                  key={comm.countryCode}
                  type="button"
                  onClick={() => {
                    onChangeCountryCode(comm.countryCode);
                    onChangeScope('country');
                  }}
                  className="flex w-full items-center justify-between rounded-lg border border-slate-200 dark:border-white/10 px-3 py-2 text-xs hover:border-[#EC4899]/50 cursor-pointer"
                >
                  <span className="font-semibold text-slate-900 dark:text-[#F4F2ED]">
                    {getCountryDisplay(comm.countryCode, comm.countryName)}
                  </span>
                  <span className="font-mono text-slate-500 dark:text-[#9CA3AF] tabular-nums">
                    {comm.membersCount} {t.playersCountWord}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </aside>
      </section>
    </div>
  );
}
