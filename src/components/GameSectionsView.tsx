import {
  ArrowLeft,
  Bell,
  BellRing,
  Bookmark,
  Film,
  Gamepad2,
  Heart,
  MessageSquare,
  Newspaper,
  RefreshCw,
  Search,
  Send,
  Sparkles,
} from 'lucide-react';
import {FormEvent, useCallback, useEffect, useMemo, useState} from 'react';
import {getLanguageDir, getTranslations, translateErrorCode} from '../i18n/translations';
import {ApiError, apiRequest} from '../services/api';
import {
  AppTab,
  GameCode,
  GameInfo,
  GameSectionDetail,
  LanguageCode,
  NewsArticle,
  SyncManifest,
  UserProfile,
} from '../types/ficg';
import {AvatarBadge} from './AvatarBadge';
import {MediaFrame} from './MediaFrame';
import {OfflineHubView} from './OfflineHubView';
import {UserBadges} from './UserBadges';

interface GameSectionsViewProps {
  language: LanguageCode;
  user: UserProfile | null;
  games: GameInfo[];
  news: NewsArticle[];
  codes: GameCode[];
  savedKeys: string[];
  onToggleSaveOffline: (type: 'news' | 'code', id: string) => void;
  manifest: SyncManifest | null;
  isOnline: boolean;
  isSyncing: boolean;
  onSyncNow: () => void;
  initialGameFilter?: string;
  onNavigateTab: (tab: AppTab) => void;
  onOpenVideoFeedForGame?: (gameId: string) => void;
}

type ViewSurface = 'sections' | 'offline';
type DetailTab = 'news' | 'discussions' | 'videos' | 'codes';

export function GameSectionsView({
  language,
  user,
  games,
  news,
  codes,
  savedKeys,
  onToggleSaveOffline,
  manifest,
  isOnline,
  isSyncing,
  onSyncNow,
  initialGameFilter = 'all',
  onNavigateTab,
  onOpenVideoFeedForGame,
}: GameSectionsViewProps) {
  const t = getTranslations(language);
  const isRtl = getLanguageDir(language) === 'rtl';

  const [surface, setSurface] = useState<ViewSurface>('sections');
  const [directoryGames, setDirectoryGames] = useState<GameInfo[]>(games);
  const [categories, setCategories] = useState<string[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [onlyFollowed, setOnlyFollowed] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingDirectory, setLoadingDirectory] = useState(false);
  const [directoryError, setDirectoryError] = useState('');

  // Active Game Detail Page state
  const [selectedGameSlug, setSelectedGameSlug] = useState<string | null>(
    initialGameFilter && initialGameFilter !== 'all' ? initialGameFilter : null
  );
  const [detail, setDetail] = useState<GameSectionDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [detailTab, setDetailTab] = useState<DetailTab>('news');

  // Inline Discussion composer inside the Game Section
  const [newPostContent, setNewPostContent] = useState('');
  const [postError, setPostError] = useState('');
  const [submittingPost, setSubmittingPost] = useState(false);

  // Sync external filter selection (e.g. clicking Popular Game card or Trending News)
  useEffect(() => {
    if (initialGameFilter && initialGameFilter !== 'all') {
      setSurface('sections');
      setSelectedGameSlug(initialGameFilter);
    }
  }, [initialGameFilter]);

  useEffect(() => {
    if (games.length > 0 && directoryGames.length === 0) {
      setDirectoryGames(games);
    }
  }, [games, directoryGames.length]);

  const loadDirectory = useCallback(async () => {
    if (!navigator.onLine) {
      setDirectoryGames(games);
      return;
    }
    setLoadingDirectory(true);
    setDirectoryError('');
    try {
      const res = await apiRequest<{games: GameInfo[]; categories: string[]}>('/api/games');
      setDirectoryGames(res.games);
      setCategories(res.categories);
    } catch (err) {
      setDirectoryGames(games);
      setDirectoryError(
        err instanceof ApiError
          ? translateErrorCode(err.errorCode || err.message, language)
          : t.errGeneric
      );
    } finally {
      setLoadingDirectory(false);
    }
  }, [games, language, t.errGeneric]);

  useEffect(() => {
    loadDirectory();
  }, [loadDirectory, user?.id]);

  const loadGameDetail = useCallback(
    async (slugOrId: string) => {
      const localGame =
        directoryGames.find((g) => g.id === slugOrId || g.slug === slugOrId) ||
        games.find((g) => g.id === slugOrId || g.slug === slugOrId);

      if (!navigator.onLine) {
        if (localGame) {
          setDetail({
            game: localGame,
            news: news.filter((n) => n.gameId === localGame.id),
            codes: codes.filter((c) => c.gameId === localGame.id),
            posts: [],
            videos: [],
          });
          setDetailError('');
        }
        return;
      }

      setLoadingDetail(true);
      setDetailError('');
      try {
        const res = await apiRequest<GameSectionDetail>(
          `/api/games/${encodeURIComponent(slugOrId)}`
        );
        setDetail(res);
      } catch (err) {
        if (localGame) {
          setDetail({
            game: localGame,
            news: news.filter((n) => n.gameId === localGame.id),
            codes: codes.filter((c) => c.gameId === localGame.id),
            posts: [],
            videos: [],
          });
        }
        setDetailError(
          err instanceof ApiError
            ? translateErrorCode(err.errorCode || err.message, language)
            : t.errGeneric
        );
      } finally {
        setLoadingDetail(false);
      }
    },
    [codes, directoryGames, games, language, news, t.errGeneric]
  );

  useEffect(() => {
    if (selectedGameSlug) {
      loadGameDetail(selectedGameSlug);
    } else {
      setDetail(null);
    }
  }, [selectedGameSlug, loadGameDetail]);

  const handleToggleFollow = async (gameId: string) => {
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    try {
      const res = await apiRequest<{following: boolean; followersCount: number}>(
        `/api/games/${encodeURIComponent(gameId)}/follow`,
        {method: 'POST'}
      );
      setDirectoryGames((prev) =>
        prev.map((g) =>
          g.id === gameId
            ? {...g, isFollowing: res.following, followersCount: res.followersCount}
            : g
        )
      );
      setDetail((prev) =>
        prev && prev.game.id === gameId
          ? {
              ...prev,
              game: {
                ...prev.game,
                isFollowing: res.following,
                followersCount: res.followersCount,
              },
            }
          : prev
      );
    } catch (err) {
      setDirectoryError(
        err instanceof ApiError
          ? translateErrorCode(err.errorCode || err.message, language)
          : t.errGeneric
      );
    }
  };

  const handleCreateGamePost = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    setPostError('');
    if (newPostContent.trim().length < 3) {
      setPostError(t.errPostLength);
      return;
    }
    setSubmittingPost(true);
    try {
      await apiRequest('/api/posts', {
        method: 'POST',
        body: JSON.stringify({
          content: newPostContent.trim(),
          gameId: detail.game.id,
        }),
      });
      setNewPostContent('');
      await loadGameDetail(detail.game.slug || detail.game.id);
    } catch (err) {
      setPostError(
        err instanceof ApiError
          ? translateErrorCode(err.errorCode || err.message, language)
          : t.errGeneric
      );
    } finally {
      setSubmittingPost(false);
    }
  };

  const handleLikeGamePost = async (postId: string) => {
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    try {
      const res = await apiRequest<{liked: boolean; likesCount: number}>(
        `/api/posts/${encodeURIComponent(postId)}/like`,
        {method: 'POST'}
      );
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              posts: prev.posts.map((p) =>
                p.id === postId
                  ? {...p, likedByMe: res.liked, likesCount: res.likesCount}
                  : p
              ),
            }
          : prev
      );
    } catch {
      // ignore transient error
    }
  };

  const derivedCategories = useMemo(() => {
    if (categories.length > 0) return categories;
    return Array.from(
      new Set(directoryGames.map((g) => g.category || 'Action').filter(Boolean))
    );
  }, [categories, directoryGames]);

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return directoryGames.filter((g) => {
      const matchCat = selectedCategory === 'all' || (g.category || 'Action') === selectedCategory;
      const matchFollow = !onlyFollowed || Boolean(g.isFollowing);
      const matchQ =
        !q ||
        g.name.toLowerCase().includes(q) ||
        g.genre.toLowerCase().includes(q) ||
        (g.category || '').toLowerCase().includes(q);
      return matchCat && matchFollow && matchQ;
    });
  }, [directoryGames, onlyFollowed, searchQuery, selectedCategory]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
      {/* Top Surface Switcher: Game Sections vs Offline Library */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-white/10 pb-4">
        <div className="flex items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-[#130F21] p-1 border border-slate-200 dark:border-white/10">
          <button
            type="button"
            onClick={() => {
              setSurface('sections');
            }}
            className={`min-h-[40px] inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer transition-colors ${
              surface === 'sections'
                ? 'bg-gradient-to-r from-[#7C3AED] to-[#EC4899] text-white'
                : 'text-slate-600 dark:text-[#9CA3AF]'
            }`}
          >
            <Gamepad2 className="h-4 w-4" />
            <span>{t.gameSectionsTab} ({directoryGames.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSurface('offline')}
            className={`min-h-[40px] inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer transition-colors ${
              surface === 'offline'
                ? 'bg-gradient-to-r from-[#7C3AED] to-[#EC4899] text-white'
                : 'text-slate-600 dark:text-[#9CA3AF]'
            }`}
          >
            <Bookmark className="h-4 w-4" />
            <span>{t.offlineArchiveTab}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            onSyncNow();
            if (selectedGameSlug) {
              loadGameDetail(selectedGameSlug);
            } else {
              loadDirectory();
            }
          }}
          disabled={!isOnline || isSyncing || loadingDirectory}
          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#130F21] px-3.5 py-2 text-xs font-semibold text-slate-900 dark:text-[#F4F2ED] disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isSyncing || loadingDirectory ? 'animate-spin' : ''}`}
          />
          <span>{t.syncNow}</span>
        </button>
      </div>

      {surface === 'offline' ? (
        <OfflineHubView
          language={language}
          games={directoryGames.length > 0 ? directoryGames : games}
          news={news}
          codes={codes}
          savedKeys={savedKeys}
          onToggleSaveOffline={onToggleSaveOffline}
          manifest={manifest}
          isOnline={isOnline}
          isSyncing={isSyncing}
          onSyncNow={onSyncNow}
          initialGameFilter={selectedGameSlug || initialGameFilter}
        />
      ) : selectedGameSlug && detail ? (
        /* Dedicated Game Section Page */
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setSelectedGameSlug(null)}
              className="min-h-[40px] inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#130F21] px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-[#F4F2ED] hover:border-[#EC4899]/50 cursor-pointer"
            >
              <ArrowLeft className={`h-4 w-4 ${isRtl ? 'rotate-180' : ''}`} />
              <span>{t.allGames}</span>
            </button>

            {onOpenVideoFeedForGame && (
              <button
                type="button"
                onClick={() => onOpenVideoFeedForGame(detail.game.id)}
                className="min-h-[40px] inline-flex items-center gap-2 rounded-lg border border-[#8B5CF6]/40 bg-[#8B5CF6]/10 px-3.5 py-2 text-xs font-semibold text-[#8B5CF6] dark:text-[#C4B5FD] cursor-pointer"
              >
                <Film className="h-4 w-4" />
                <span>{t.navReels}</span>
              </button>
            )}
          </div>

          {detailError && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-4 py-3 text-xs text-[#F43F5E]">
              <span>{detailError}</span>
              <button
                type="button"
                onClick={() => loadGameDetail(selectedGameSlug)}
                className="rounded-md bg-[#F43F5E] px-3 py-1.5 font-semibold text-white cursor-pointer"
              >
                {t.retryBtn}
              </button>
            </div>
          )}

          {/* Game Hero Banner */}
          <section className="overflow-hidden rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#130F21]">
            <div className="grid grid-cols-1 lg:grid-cols-12">
              <div className="lg:col-span-5 relative min-h-[220px]">
                <MediaFrame
                  src={detail.game.coverImage}
                  alt={detail.game.name}
                  className="h-full w-full"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#08060F]/85 via-transparent to-transparent" />
              </div>

              <div className="lg:col-span-7 p-6 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded-md bg-[#EC4899]/15 px-2.5 py-1 font-semibold text-[#EC4899]">
                        {detail.game.category || detail.game.genre}
                      </span>
                      {detail.game.developer && (
                        <span className="text-slate-500 dark:text-[#9CA3AF]">
                          {detail.game.developer}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleFollow(detail.game.id)}
                      className={`min-h-[40px] inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer transition-colors ${
                        detail.game.isFollowing
                          ? 'border border-[#EC4899]/50 bg-[#EC4899]/15 text-[#EC4899]'
                          : 'bg-gradient-to-r from-[#7C3AED] to-[#EC4899] text-white'
                      }`}
                    >
                      {detail.game.isFollowing ? (
                        <BellRing className="h-4 w-4" />
                      ) : (
                        <Bell className="h-4 w-4" />
                      )}
                      <span>
                        {detail.game.isFollowing ? t.followingGame : t.followGame} ·{' '}
                        {detail.game.followersCount ?? 0}
                      </span>
                    </button>
                  </div>

                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-[#F4F2ED]">
                    {detail.game.name}
                  </h1>

                  {detail.game.description && (
                    <p className="text-sm leading-relaxed text-slate-600 dark:text-[#D1D5DB]">
                      {detail.game.description}
                    </p>
                  )}
                </div>

                {detail.game.latestUpdateNote && (
                  <div className="rounded-xl border border-[#F59E0B]/30 bg-[#F59E0B]/10 p-3.5 text-xs text-slate-800 dark:text-[#FDE68A]">
                    <span className="font-bold text-[#F59E0B]">
                      <Sparkles className="inline h-3.5 w-3.5 me-1" />
                      {t.latestUpdateLabel}:{' '}
                    </span>
                    <span>{detail.game.latestUpdateNote}</span>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Game Section Inner Tabs */}
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-white/10 pb-3">
            {(
              [
                {id: 'news', label: `${t.newsTab} (${detail.news.length})`, icon: Newspaper},
                {
                  id: 'discussions',
                  label: `${t.communityFeed} (${detail.posts.length})`,
                  icon: MessageSquare,
                },
                {id: 'videos', label: `${t.navReels} (${detail.videos.length})`, icon: Film},
                {id: 'codes', label: `${t.codesTab} (${detail.codes.length})`, icon: Gamepad2},
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDetailTab(tab.id)}
                  className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                    detailTab === tab.id
                      ? 'bg-[#EC4899] text-white'
                      : 'border border-slate-200 dark:border-white/10 bg-white dark:bg-[#130F21] text-slate-600 dark:text-[#9CA3AF]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {loadingDetail && (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-[#9CA3AF]">
              {t.loadingLabel}
            </div>
          )}

          {/* Tab: Game News */}
          {detailTab === 'news' && (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {detail.news.length === 0 ? (
                <div className="col-span-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#130F21] p-8 text-center text-sm text-slate-500 dark:text-[#9CA3AF]">
                  {t.noNewsOffline}
                </div>
              ) : (
                detail.news.map((article) => (
                  <article
                    key={article.id}
                    className="overflow-hidden rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#130F21] flex flex-col justify-between"
                  >
                    <div>
                      <MediaFrame
                        src={article.imageUrl}
                        alt={article.title}
                        className="aspect-[4/3] w-full"
                      />
                      <div className="p-4 space-y-2">
                        <div className="text-[11px] text-[#EC4899] font-semibold">
                          {article.category} · {article.publishedAt}
                        </div>
                        <h3 className="font-display text-base font-bold text-slate-900 dark:text-[#F4F2ED]">
                          {article.title}
                        </h3>
                        <p className="text-xs leading-relaxed text-slate-600 dark:text-[#9CA3AF]">
                          {article.summary}
                        </p>
                      </div>
                    </div>
                  </article>
                ))
              )}
            </div>
          )}

          {/* Tab: Game Discussions + Inline Composer */}
          {detailTab === 'discussions' && (
            <div className="space-y-5">
              <form
                onSubmit={handleCreateGamePost}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#130F21] p-4 space-y-3"
              >
                <textarea
                  rows={2}
                  value={newPostContent}
                  onChange={(e) => setNewPostContent(e.target.value)}
                  placeholder={user ? t.createPostPlaceholder : t.guestPostPrompt}
                  className="w-full resize-none rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#08060F] p-3 text-sm text-slate-900 dark:text-[#F4F2ED]"
                />
                {postError && <p className="text-xs text-[#F43F5E]">{postError}</p>}
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={submittingPost}
                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#7C3AED] to-[#EC4899] px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{user ? t.publishPost : t.loginTitle}</span>
                  </button>
                </div>
              </form>

              {detail.posts.length === 0 ? (
                <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#130F21] p-8 text-center text-sm text-slate-500 dark:text-[#9CA3AF]">
                  {t.noPostsFound}
                </div>
              ) : (
                <div className="space-y-4">
                  {detail.posts.map((post) => (
                    <article
                      key={post.id}
                      className={`rounded-2xl border p-4 space-y-3 bg-white dark:bg-[#090612] ${
                        post.authorIsVip
                          ? 'border-[#F59E0B]/50'
                          : 'border-slate-200 dark:border-[#9333EA]/25'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <AvatarBadge
                          displayName={post.authorDisplayName}
                          avatarUrl={post.authorAvatarUrl}
                          avatarColor={post.authorAvatarColor}
                          size="md"
                          ringState={post.authorIsVip ? 'vip' : 'none'}
                        />
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-bold text-slate-900 dark:text-[#F4F2ED]">
                              {post.authorDisplayName}
                            </span>
                            <UserBadges
                              isVip={post.authorIsVip}
                              platforms={post.authorPlatforms}
                              compact
                            />
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                            {post.countryName} · {post.createdAt.slice(0, 10)}
                          </div>
                        </div>
                      </div>
                      <p className="text-sm leading-relaxed text-slate-800 dark:text-[#E5E7EB]">
                        {post.content}
                      </p>
                      <div className="flex items-center gap-4 pt-2 border-t border-slate-200 dark:border-white/10 text-xs text-slate-500 dark:text-[#9CA3AF]">
                        <button
                          type="button"
                          onClick={() => handleLikeGamePost(post.id)}
                          className={`inline-flex items-center gap-1 cursor-pointer ${
                            post.likedByMe ? 'text-[#EC4899] font-semibold' : ''
                          }`}
                        >
                          <Heart className={`h-3.5 w-3.5 ${post.likedByMe ? 'fill-current' : ''}`} />
                          <span>
                            {post.likesCount} {t.likesWord}
                          </span>
                        </button>
                        <span>
                          {post.commentsCount} {t.commentsWord}
                        </span>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab: Game Short Videos */}
          {detailTab === 'videos' && (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {detail.videos.length === 0 ? (
                <div className="col-span-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#130F21] p-8 text-center text-sm text-slate-500 dark:text-[#9CA3AF]">
                  {t.noPostsFound}
                </div>
              ) : (
                detail.videos.map((v) => (
                  <div
                    key={v.id}
                    className="overflow-hidden rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#130F21] space-y-3"
                  >
                    <video
                      src={v.videoUrl}
                      poster={v.coverUrl || undefined}
                      controls
                      playsInline
                      preload="metadata"
                      className="aspect-[9/14] w-full bg-black object-cover"
                    />
                    <div className="p-4 space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-900 dark:text-[#F4F2ED]">
                          {v.authorDisplayName}
                        </span>
                        <UserBadges
                          isVip={v.authorIsVip}
                          platforms={v.authorPlatforms}
                          compact
                        />
                      </div>
                      <h4 className="font-display text-sm font-bold text-slate-900 dark:text-[#F4F2ED]">
                        {v.title}
                      </h4>
                      {v.caption && (
                        <p className="text-xs text-slate-600 dark:text-[#9CA3AF] line-clamp-2">
                          {v.caption}
                        </p>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Tab: Game Codes */}
          {detailTab === 'codes' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {detail.codes.length === 0 ? (
                <div className="col-span-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#130F21] p-8 text-center text-sm text-slate-500 dark:text-[#9CA3AF]">
                  {t.noNewsOffline}
                </div>
              ) : (
                detail.codes.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#130F21] p-4 space-y-2"
                  >
                    <div className="text-xs text-[#F59E0B] font-semibold">
                      {c.status} · {c.updatedAt}
                    </div>
                    <h4 className="font-display text-base font-bold text-slate-900 dark:text-[#F4F2ED]">
                      {c.title}
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-[#D1D5DB]">{c.effect}</p>
                    <div
                      dir="ltr"
                      className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#08060F] px-3 py-2 font-mono text-xs font-bold text-[#EC4899]"
                    >
                      PC: {c.pcCode} · Mobile: {c.mobileCode}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      ) : (
        /* Game Categories & All Games Grid */
        <div className="space-y-6">
          {directoryError && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-4 py-3 text-xs text-[#F43F5E]">
              <span>{directoryError}</span>
              <button
                type="button"
                onClick={loadDirectory}
                className="rounded-md bg-[#F43F5E] px-3 py-1.5 font-semibold text-white cursor-pointer"
              >
                {t.retryBtn}
              </button>
            </div>
          )}

          {/* Filter & Search Bar */}
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className={`min-h-[38px] rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                  selectedCategory === 'all'
                    ? 'bg-slate-900 dark:bg-white/15 text-white'
                    : 'border border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#9CA3AF]'
                }`}
              >
                {t.allGames}
              </button>
              {derivedCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`min-h-[38px] rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                    selectedCategory === cat
                      ? 'bg-[#EC4899] text-white'
                      : 'border border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#9CA3AF]'
                  }`}
                >
                  {cat}
                </button>
              ))}
              {user && (
                <button
                  type="button"
                  onClick={() => setOnlyFollowed((prev) => !prev)}
                  className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                    onlyFollowed
                      ? 'bg-[#8B5CF6] text-white'
                      : 'border border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#9CA3AF]'
                  }`}
                >
                  <BellRing className="h-3.5 w-3.5" />
                  <span>{t.followingGame}</span>
                </button>
              )}
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.searchOfflinePlaceholder}
                className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#130F21] py-2 ps-9 pe-3 text-sm text-slate-900 dark:text-[#F4F2ED]"
              />
            </div>
          </div>

          {/* Responsive Games Poster Grid Matching Mockup (3 cols on mobile/tablet, 4 cols on xl) */}
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
            {filteredGames.map((game) => (
              <div
                key={game.id}
                className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 dark:border-[#9333EA]/30 bg-white dark:bg-[#090612] transition-all hover:border-[#EC4899] hover:shadow-[0_0_24px_-8px_rgba(236,72,153,0.6)]"
              >
                <button
                  type="button"
                  onClick={() => setSelectedGameSlug(game.slug || game.id)}
                  className="text-start cursor-pointer"
                >
                  <div className="relative overflow-hidden">
                    <MediaFrame
                      src={game.coverImage}
                      alt={game.name}
                      className="aspect-[4/3] w-full"
                      imgClassName="group-hover:scale-105"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                  </div>
                  <div className="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold text-[#EC4899]">
                        {game.category || game.genre}
                      </span>
                      <span className="font-mono text-slate-500 dark:text-[#9CA3AF] tabular-nums">
                        {game.followersCount ?? 0} {t.followersWord}
                      </span>
                    </div>
                    <h3 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white group-hover:text-[#EC4899] transition-colors">
                      {game.name}
                    </h3>
                    {game.description && (
                      <p className="text-xs text-slate-600 dark:text-[#9CA3AF] line-clamp-2">
                        {game.description}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-slate-500 dark:text-[#9CA3AF] tabular-nums">
                      <span>{game.newsCount ?? 0} {t.newsTab}</span>
                      <span>·</span>
                      <span>{game.postsCount ?? 0} {t.communityFeed}</span>
                      <span>·</span>
                      <span>{game.codesCount ?? 0} {t.codesTab}</span>
                    </div>
                  </div>
                </button>

                <div className="flex items-center justify-between gap-2 border-t border-slate-200 dark:border-white/10 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => handleToggleFollow(game.id)}
                    className={`min-h-[38px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                      game.isFollowing
                        ? 'border border-[#EC4899]/45 bg-[#EC4899]/10 text-[#EC4899]'
                        : 'border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] text-slate-800 dark:text-[#F4F2ED]'
                    }`}
                  >
                    {game.isFollowing ? (
                      <BellRing className="h-3.5 w-3.5" />
                    ) : (
                      <Bell className="h-3.5 w-3.5" />
                    )}
                    <span>{game.isFollowing ? t.followingGame : t.followGame}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedGameSlug(game.slug || game.id)}
                    className="min-h-[38px] rounded-lg bg-gradient-to-r from-[#7C3AED] to-[#EC4899] px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    {t.gameSectionsTab}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
