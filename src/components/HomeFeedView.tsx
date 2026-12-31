import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Bookmark,
  Check,
  Crown,
  Eye,
  Film,
  Flag,
  Gamepad2,
  Globe2,
  Heart,
  ImagePlus,
  Languages,
  MapPin,
  MessageCircle,
  Monitor,
  Pin,
  Play,
  RefreshCw,
  Repeat2,
  Rocket,
  Send,
  Share2,
  ShieldCheck,
  Smartphone,
  Trash2,
  Tv,
  UserPlus,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import {FormEvent, useEffect, useRef, useState} from 'react';
import {
  getLanguageDir,
  getTranslations,
  translateErrorCode,
} from '../i18n/translations';
import {ApiError, apiRequest} from '../services/api';
import {uploadMediaWithProgress} from '../utils/videoUpload';
import {translateTextViaServer} from '../services/translate';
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
  PostComment,
  ShortVideo,
  SyncManifest,
  UserProfile,
} from '../types/ficg';
import {AvatarBadge} from './AvatarBadge';
import {MediaFrame} from './MediaFrame';
import {MediaEditor} from './MediaEditor';
import {StoriesBarView} from './StoriesBarView';
import {UserBadges} from './UserBadges';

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
  isLoadingFeed?: boolean;
  feedError?: string;
  onRetryFeed?: () => void;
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
  isLoadingFeed = false,
  feedError = '',
  onRetryFeed,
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
  const [postImageFile, setPostImageFile] = useState<File | null>(null);
  const [showPostEditor, setShowPostEditor] = useState(false);
  const [postGameId, setPostGameId] = useState('gta6');
  const [postIsSpoiler, setPostIsSpoiler] = useState(false);
  const [postAllowComments, setPostAllowComments] = useState(true);
  const [postError, setPostError] = useState('');
  const [submittingPost, setSubmittingPost] = useState(false);
  const [translatedPosts, setTranslatedPosts] = useState<
    Record<string, {translatedText: string; detectedSourceLang: string}>
  >({});
  const [translatingPostIds, setTranslatingPostIds] = useState<Record<string, boolean>>({});
  const [translatePostErrors, setTranslatePostErrors] = useState<Record<string, string>>({});
  const [translatedComments, setTranslatedComments] = useState<
    Record<string, {translatedText: string; detectedSourceLang: string}>
  >({});
  const [translatingCommentIds, setTranslatingCommentIds] = useState<Record<string, boolean>>({});
  const [translateCommentErrors, setTranslateCommentErrors] = useState<Record<string, string>>({});
  const [revealedSpoilerIds, setRevealedSpoilerIds] = useState<Record<string, boolean>>({});
  const [repostedOverrides, setRepostedOverrides] = useState<Record<string, number>>({});
  const [savedPostIds, setSavedPostIds] = useState<Record<string, boolean>>({});
  const [postReactionState, setPostReactionState] = useState<Record<string, {reaction:string;counts:Record<string,number>}>>({});
  const [selectedGameFilter, setSelectedGameFilter] = useState('all');
  const [feedSectionFilter, setFeedSectionFilter] = useState<'all' | 'news' | 'community' | 'videos'>('all');
  const [previewVideos, setPreviewVideos] = useState<ShortVideo[]>([]);
  const [newPostsCount, setNewPostsCount] = useState(0);
  const [hiddenPostIds, setHiddenPostIds] = useState<Record<string, boolean>>({});
  const knownPostIdsRef = useRef<string[] | null>(null);

  useEffect(() => {
    const currentIds = posts.map((post) => post.id);
    if (currentIds.length === 0) return;
    if (knownPostIdsRef.current === null) {
      knownPostIdsRef.current = currentIds;
      return;
    }
    const known = new Set(knownPostIdsRef.current);
    const incoming = currentIds.filter((id) => !known.has(id)).length;
    if (incoming > 0) setNewPostsCount((count) => count + incoming);
    knownPostIdsRef.current = Array.from(new Set([...knownPostIdsRef.current, ...currentIds]));
  }, [posts]);

  useEffect(() => {
    if (!user || !navigator.onLine) { setSavedPostIds({}); return; }
    apiRequest<{posts: Array<{id:string}>}>('/api/saved/posts')
      .then((res) => setSavedPostIds(Object.fromEntries((res.posts || []).map((p) => [p.id, true]))))
      .catch(() => {});
  }, [user?.id]);

  useEffect(() => {
    if (!navigator.onLine) return;
    apiRequest<{videos: ShortVideo[]}>('/api/videos?limit=4')
      .then((res) => setPreviewVideos((res.videos || []).slice(0, 4)))
      .catch(() => {});
  }, [user?.id]);

  // Likes, comments, share, safety feedback
  const [likedOverrides, setLikedOverrides] = useState<
    Record<string, {liked: boolean; count: number}>
  >({});
  const [openCommentsPostId, setOpenCommentsPostId] = useState<string | null>(null);
  const [commentsByPost, setCommentsByPost] = useState<Record<string, PostComment[]>>({});
  const [loadingCommentsId, setLoadingCommentsId] = useState<string | null>(null);
  const [commentInputByPost, setCommentInputByPost] = useState<Record<string, string>>({});
  const [copiedPostId, setCopiedPostId] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState('');
  const [sentFriendIds, setSentFriendIds] = useState<Record<string, boolean>>({});

  const visiblePosts = (selectedGameFilter === 'all' ? posts : posts.filter((p) => p.gameId === selectedGameFilter))
    .filter((post) => !hiddenPostIds[post.id]);

  const activeCountry =
    countries.find((c) => c.code === activeCountryCode) || countries[0];

  const handlePublishPost = async (e: FormEvent) => {
    e.preventDefault();
    setPostError('');
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    if (postContent.trim().length < 3 && !postImageFile) {
      setPostError(t.errPostLength);
      return;
    }
    setSubmittingPost(true);
    try {
      const uploadedImage = postImageFile
        ? await uploadMediaWithProgress(postImageFile, postImageFile.type || 'image/jpeg', () => {}, 'general')
        : null;
      await apiRequest('/api/posts', {
        method: 'POST',
        body: JSON.stringify({
          content: postContent.trim(),
          gameId: postGameId,
          isSpoiler: postIsSpoiler,
          allowComments: postAllowComments,
          mediaUrl: uploadedImage?.url || '',
          mediaType: uploadedImage ? 'image' : 'none',
        }),
      });
      setPostContent('');
      setPostImageFile(null);
      setPostIsSpoiler(false);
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

  const toggleTranslatePost = async (post: CommunityPost) => {
    const cacheKey = `${post.id}:${language}`;
    if (translatedPosts[cacheKey]) {
      setTranslatedPosts((prev) => {
        const next = {...prev};
        delete next[cacheKey];
        return next;
      });
      setTranslatePostErrors((prev) => {
        const next = {...prev};
        delete next[cacheKey];
        return next;
      });
      return;
    }
    setTranslatingPostIds((prev) => ({...prev, [cacheKey]: true}));
    setTranslatePostErrors((prev) => {
      const next = {...prev};
      delete next[cacheKey];
      return next;
    });
    try {
      const res = await translateTextViaServer(post.content, language);
      setTranslatedPosts((prev) => ({
        ...prev,
        [cacheKey]: {
          translatedText: res.translatedText,
          detectedSourceLang: res.detectedSourceLang,
        },
      }));
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? translateErrorCode(err.errorCode || err.message, language)
          : t.errTranslationFailed;
      setTranslatePostErrors((prev) => ({...prev, [cacheKey]: msg}));
    } finally {
      setTranslatingPostIds((prev) => ({...prev, [cacheKey]: false}));
    }
  };

  const toggleTranslateComment = async (comment: PostComment) => {
    const cacheKey = `${comment.id}:${language}`;
    if (translatedComments[cacheKey]) {
      setTranslatedComments((prev) => {
        const next = {...prev};
        delete next[cacheKey];
        return next;
      });
      setTranslateCommentErrors((prev) => {
        const next = {...prev};
        delete next[cacheKey];
        return next;
      });
      return;
    }
    setTranslatingCommentIds((prev) => ({...prev, [cacheKey]: true}));
    setTranslateCommentErrors((prev) => {
      const next = {...prev};
      delete next[cacheKey];
      return next;
    });
    try {
      const res = await translateTextViaServer(comment.content, language);
      setTranslatedComments((prev) => ({
        ...prev,
        [cacheKey]: {
          translatedText: res.translatedText,
          detectedSourceLang: res.detectedSourceLang,
        },
      }));
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? translateErrorCode(err.errorCode || err.message, language)
          : t.errTranslationFailed;
      setTranslateCommentErrors((prev) => ({...prev, [cacheKey]: msg}));
    } finally {
      setTranslatingCommentIds((prev) => ({...prev, [cacheKey]: false}));
    }
  };

  const handleLikePost = async (post: CommunityPost) => {
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    try {
      const res = await apiRequest<{liked: boolean; likesCount: number}>(
        `/api/posts/${encodeURIComponent(post.id)}/like`,
        {method: 'POST'}
      );
      setLikedOverrides((prev) => ({
        ...prev,
        [post.id]: {liked: res.liked, count: res.likesCount},
      }));
    } catch {
      // Ignore transient error
    }
  };

  const handleToggleComments = async (postId: string) => {
    if (openCommentsPostId === postId) {
      setOpenCommentsPostId(null);
      return;
    }
    setOpenCommentsPostId(postId);
    setLoadingCommentsId(postId);
    try {
      const res = await apiRequest<{comments: PostComment[]}>(
        `/api/posts/${encodeURIComponent(postId)}/comments`
      );
      setCommentsByPost((prev) => ({...prev, [postId]: res.comments}));
    } catch {
      setCommentsByPost((prev) => ({...prev, [postId]: []}));
    } finally {
      setLoadingCommentsId(null);
    }
  };

  const handleAddComment = async (e: FormEvent, postId: string) => {
    e.preventDefault();
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    const text = (commentInputByPost[postId] || '').trim();
    if (!text) return;
    try {
      await apiRequest(`/api/posts/${encodeURIComponent(postId)}/comments`, {
        method: 'POST',
        body: JSON.stringify({content: text}),
      });
      setCommentInputByPost((prev) => ({...prev, [postId]: ''}));
      const res = await apiRequest<{comments: PostComment[]}>(
        `/api/posts/${encodeURIComponent(postId)}/comments`
      );
      setCommentsByPost((prev) => ({...prev, [postId]: res.comments}));
      onPostCreated();
    } catch {
      // Ignore transient failure
    }
  };

  const handleSharePost = async (post: CommunityPost) => {
    const shareUrl = `${window.location.origin}/?post=${encodeURIComponent(post.id)}`;
    if (navigator.share) {
      try {
        await navigator.share({title: post.gameName, text: post.content, url: shareUrl});
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedPostId(post.id);
      setTimeout(() => setCopiedPostId(null), 1500);
    } catch {
      // ignore
    }
  };

  const handleReportPost = async (postId: string) => {
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    try {
      await apiRequest('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          targetType: 'post',
          targetId: postId,
          reason: 'Reported from community feed',
        }),
      });
      setActionNotice(
        language === 'ar'
          ? 'تم إرسال البلاغ للمراجعة وحماية المجتمع.'
          : 'Report submitted for moderation review.'
      );
    } catch {
      // ignore
    }
  };

  const handleHidePost = (postId: string) => {
    setHiddenPostIds((prev) => ({...prev, [postId]: true}));
    setActionNotice(language === 'ar' ? 'تم إخفاء المنشور من خلاصتك.' : 'Post hidden from your feed.');
  };

  const handleBlockAuthor = async (authorId: string) => {
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    try {
      await apiRequest(`/api/users/${encodeURIComponent(authorId)}/block`, {
        method: 'POST',
      });
      setActionNotice(
        language === 'ar'
          ? 'تم حظر الحساب وإخفاء منشوراته.'
          : 'User blocked and hidden from your feed.'
      );
      onPostCreated();
    } catch {
      // ignore
    }
  };

  const handleRepostPost = async (post: CommunityPost) => {
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    try {
      const res = await apiRequest<{reposted: boolean}>('/api/reposts', {
        method: 'POST',
        body: JSON.stringify({targetType: 'post', targetId: post.id}),
      });
      setRepostedOverrides((prev) => ({
        ...prev,
        [post.id]: Math.max(0, (prev[post.id] ?? post.repostsCount ?? 0) + (res.reposted ? 1 : -1)),
      }));
      setActionNotice(
        res.reposted
          ? language === 'ar'
            ? 'تمت إعادة النشر في ملفك الشخصي.'
            : 'Reposted to your profile.'
          : language === 'ar'
            ? 'تمت إزالة إعادة النشر.'
            : 'Repost removed.'
      );
    } catch (err) {
      if (err instanceof ApiError) {
        setActionNotice(err.message);
      }
    }
  };

  const handleQuickReaction = async (post: CommunityPost, reaction: string) => {
    if (!user) { onNavigateTab('profile'); return; }
    try {
      const res = await apiRequest<{reaction:string;counts:Record<string,number>}>(`/api/posts/${encodeURIComponent(post.id)}/reaction`, {method:'POST',body:JSON.stringify({reaction})});
      setPostReactionState((prev)=>({...prev,[post.id]:{reaction:res.reaction,counts:res.counts}}));
    } catch { /* keep feed responsive if offline */ }
  };

  const handleSavePost = async (post: CommunityPost) => {
    if (!user) { onNavigateTab('profile'); return; }
    try {
      const res = await apiRequest<{saved:boolean}>('/api/saved/posts', {method:'POST', body:JSON.stringify({postId:post.id})});
      setSavedPostIds((prev) => ({...prev, [post.id]:res.saved}));
      setActionNotice(language === 'ar' ? (res.saved ? 'تم حفظ المنشور.' : 'تمت إزالة المنشور من المحفوظات.') : (res.saved ? 'Post saved.' : 'Post removed from saved.'));
    } catch (err) { if (err instanceof ApiError) setActionNotice(err.message); }
  };

  const handlePinPost = async (postId: string) => {
    if (!user) return;
    try {
      const res = await apiRequest<{isPinned: boolean}>(`/api/posts/${encodeURIComponent(postId)}/pin`, {
        method: 'POST',
      });
      setActionNotice(
        res.isPinned
          ? language === 'ar'
            ? 'تم تثبيت المنشور في أعلى ملفك.'
            : 'Post pinned.'
          : language === 'ar'
            ? 'تم إلغاء تثبيت المنشور.'
            : 'Post unpinned.'
      );
      onPostCreated();
    } catch {
      // ignore
    }
  };

  const handleDeletePost = async (postId: string) => {
    if (!user) return;
    try {
      await apiRequest(`/api/posts/${encodeURIComponent(postId)}`, {method: 'DELETE'});
      setActionNotice(language === 'ar' ? 'تم حذف المنشور.' : 'Post deleted.');
      onPostCreated();
    } catch {
      // ignore
    }
  };

  const handleQuickAddFriend = async (targetUserId: string) => {
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    try {
      await apiRequest('/api/friends/request', {
        method: 'POST',
        body: JSON.stringify({targetUserId}),
      });
      setSentFriendIds((prev) => ({...prev, [targetUserId]: true}));
      setActionNotice(
        language === 'ar'
          ? 'تم إرسال طلب الصداقة بنجاح.'
          : 'Friend request sent.'
      );
    } catch (err) {
      if (err instanceof ApiError) {
        setActionNotice(translateErrorCode(err.errorCode || err.message, language));
      }
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 lg:px-8 space-y-8">
      {/* Offline / Sync Status Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-[#9333EA]/25 bg-white dark:bg-[#090612] px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2 text-slate-700 dark:text-[#D1D5DB]">
          {!isOnline ? (
            <>
              <WifiOff className="h-4 w-4 text-[#F59E0B] shrink-0" />
              <span>{t.offlineModeNotice}</span>
            </>
          ) : (
            <span className="flex items-center gap-2">
              <span className="inline-block h-2 w-2 rounded-full bg-[#EC4899] shadow-[0_0_8px_#EC4899]" />
              <span>{t.offlineReady}</span>
              {manifest?.lastClientSyncedAt && (
                <span className="text-slate-500 dark:text-[#9CA3AF]">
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
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-[#9333EA]/35 bg-slate-50 dark:bg-black px-3.5 py-1.5 font-semibold text-slate-900 dark:text-[#F4F2ED] hover:border-[#EC4899] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-[#EC4899] ${isSyncing ? 'animate-spin' : ''}`} />
          <span>{t.syncNow}</span>
        </button>
      </div>

      {newPostsCount > 0 && (
        <button type="button" onClick={() => { setNewPostsCount(0); window.scrollTo({top: 0, behavior: 'smooth'}); }} className="sticky top-3 z-30 mx-auto flex items-center gap-2 rounded-full border border-[#A855F7]/40 bg-[#21113D] px-4 py-2 text-xs font-bold text-white shadow-lg">
          <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
          {language === 'ar' ? `${newPostsCount} منشور جديد — اعرض الجديد` : `${newPostsCount} new posts — show latest`}
        </button>
      )}

      {/* Hero Banner Matching FICG Reference Identity */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-200 dark:border-[#9333EA]/35 bg-white dark:bg-[#07040E] shadow-xl dark:shadow-[0_0_45px_-16px_rgba(236,72,153,0.45)]">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-center space-y-4">
            <div className="flex items-center gap-3">
              <img
                src="/assets/aistudio/file_0000000032d882469720a14fc0114d05_fb1f0afa.png"
                alt="FACE INTEL"
                className="h-9 w-auto rounded-lg object-contain bg-black px-2 py-1 border border-[#9333EA]/40"
              />
              <span className="text-xs font-bold tracking-wide text-[#EC4899]">
                {t.heroTagline}
              </span>
            </div>

            <h1 className="font-display text-2xl sm:text-4xl font-black leading-tight text-slate-900 dark:text-white text-balance">
              {t.heroTitle}
            </h1>
            <p className="text-sm sm:text-base leading-relaxed text-slate-600 dark:text-[#C4B5FD]/85 max-w-2xl">
              {t.heroSubtitle}
            </p>

            {/* 4 Platform Neon Cards (PC | PlayStation | Xbox | Mobile) */}
            <div className="grid grid-cols-4 gap-2 max-w-md pt-1">
              {(
                [
                  {label: 'PC', icon: Monitor, color: 'text-sky-400 border-sky-500/35'},
                  {label: 'PlayStation', icon: Gamepad2, color: 'text-indigo-400 border-indigo-500/35'},
                  {label: 'Xbox', icon: Tv, color: 'text-emerald-400 border-emerald-500/35'},
                  {label: 'Mobile', icon: Smartphone, color: 'text-[#EC4899] border-[#EC4899]/40'},
                ] as const
              ).map((p) => {
                const Icon = p.icon;
                return (
                  <div
                    key={p.label}
                    className={`flex flex-col items-center justify-center gap-1 rounded-xl border bg-slate-50 dark:bg-black/80 px-2 py-2 text-[10px] font-bold ${p.color}`}
                  >
                    <Icon className="h-4 w-4" />
                    <span className="truncate max-w-full text-slate-800 dark:text-white">{p.label}</span>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigateTab('games')}
                className="min-h-[42px] inline-flex items-center gap-2 rounded-full ficg-neon-pink-btn px-5 py-2.5 text-xs sm:text-sm font-bold text-white cursor-pointer whitespace-nowrap shrink-0 transition-all"
              >
                <span>{t.gameSectionsTab}</span>
                <ArrowLeft className="h-4 w-4 ltr:rotate-180" />
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('reels')}
                className="min-h-[42px] inline-flex items-center gap-2 rounded-full border border-[#A855F7]/45 bg-slate-100 dark:bg-black/80 px-5 py-2.5 text-xs sm:text-sm font-bold text-slate-900 dark:text-white hover:border-[#EC4899] cursor-pointer whitespace-nowrap shrink-0"
              >
                <Film className="h-4 w-4 text-[#EC4899]" />
                <span>{t.navReels}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('gta6')}
                className="min-h-[42px] inline-flex items-center gap-2 rounded-full border border-slate-200 dark:border-white/15 bg-white dark:bg-black/70 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 dark:text-[#DDD6FE] hover:border-[#A855F7] cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>{t.navGta6}</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 relative min-h-[220px] overflow-hidden">
            <MediaFrame
              src="/src/assets/images/hero_vice_sunset_1795272301879.jpg"
              alt="Face Intel Community Gaming"
              className="h-full w-full"
              imgClassName="h-full w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black via-black/25 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-4 flex items-center justify-between text-xs text-white">
              <span className="font-semibold">FACE INTEL · FICG</span>
              <span className="font-mono text-[#EC4899] font-bold">2026</span>
            </div>
          </div>
        </div>
      </section>

      {/* 24h Interactive Stories Strip */}
      <StoriesBarView
        language={language}
        user={user}
        games={games}
        onRequireAuth={() => onNavigateTab('profile')}
      />

      {/* Popular Games 3/6-Column Poster Grid Matching Mockup */}
      <section className="rounded-3xl border border-slate-200 dark:border-[#9333EA]/30 bg-white dark:bg-[#080510] p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Gamepad2 className="h-5 w-5 text-[#EC4899]" />
            <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
              {t.popularGames}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('games')}
            className="inline-flex items-center gap-1 rounded-full border border-[#9333EA]/40 px-3.5 py-1.5 text-xs font-bold text-[#EC4899] hover:bg-[#EC4899]/10 cursor-pointer"
          >
            <span>{t.viewMoreGamesBtn} ({games.length})</span>
            <span>{isRtl ? '←' : '→'}</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {games.slice(0, 6).map((game) => (
            <button
              key={game.id}
              type="button"
              onClick={() => onSelectGameForHub(game.id)}
              className="group relative overflow-hidden rounded-2xl border border-slate-200 dark:border-[#9333EA]/30 bg-slate-900 text-start transition-all hover:border-[#EC4899] hover:shadow-[0_0_20px_-6px_rgba(236,72,153,0.65)] cursor-pointer"
            >
              <MediaFrame
                src={game.coverImage}
                alt={game.name}
                className="aspect-[3/4] w-full"
                imgClassName="group-hover:scale-105"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-2.5">
                <h3 className="font-display text-xs sm:text-sm font-bold text-white truncate">
                  {game.name}
                </h3>
                <p className="text-[10px] text-[#EC4899] font-semibold truncate">
                  {game.category || game.genre}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Main 2-Column Layout: Community Feed + Sidebar Discovery */}
      <section className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        {/* Main Feed Column */}
        <div className="lg:col-span-8 space-y-5">
          {/* Mockup Feed Filter Pills: الكل | أخبار الألعاب | مجتمعي | فيديوهات */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-[#9333EA]/25 bg-white dark:bg-[#090612] p-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  {id: 'all', label: t.feedFilterAll},
                  {id: 'news', label: t.feedFilterNews},
                  {id: 'community', label: t.feedFilterCommunity},
                  {id: 'videos', label: t.feedFilterVideos},
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFeedSectionFilter(tab.id)}
                  className={`rounded-full px-4 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                    feedSectionFilter === tab.id
                      ? 'bg-gradient-to-r from-[#9333EA] to-[#EC4899] text-white shadow-[0_0_16px_rgba(236,72,153,0.5)]'
                      : 'border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black text-slate-600 dark:text-[#D1D5DB] hover:border-[#EC4899]/50'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Country / Neighbors / World Scope Filter */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-full bg-slate-100 dark:bg-black p-1 border border-slate-200 dark:border-[#9333EA]/30">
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
                    className={`rounded-full px-3 py-1 text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      scope === item.id
                        ? 'bg-[#EC4899] text-white shadow-[0_0_10px_rgba(236,72,153,0.5)]'
                        : 'text-slate-600 dark:text-[#9CA3AF] hover:text-slate-900 dark:hover:text-white'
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
                  className="rounded-full border border-slate-200 dark:border-[#9333EA]/35 bg-white dark:bg-black px-3 py-1.5 text-xs text-slate-900 dark:text-white"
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

          {feedSectionFilter === 'news' && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {trendingNews.map((article) => (
                <button
                  key={article.id}
                  type="button"
                  onClick={() => onOpenNewsArticle(article)}
                  className="overflow-hidden rounded-2xl border border-slate-200 dark:border-[#9333EA]/30 bg-white dark:bg-[#090612] text-start hover:border-[#EC4899] transition-colors cursor-pointer"
                >
                  <MediaFrame src={article.imageUrl} alt={article.title} className="aspect-video w-full" />
                  <div className="p-4 space-y-1.5">
                    <div className="text-[11px] font-bold text-[#EC4899]">
                      {article.category} · {article.publishedAt}
                    </div>
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white line-clamp-2">
                      {article.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-[#9CA3AF] line-clamp-2">
                      {article.summary}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}

          {feedSectionFilter === 'videos' && previewVideos.length > 0 && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {previewVideos.map((vid) => (
                <button
                  key={vid.id}
                  type="button"
                  onClick={() => onNavigateTab('reels')}
                  className="group relative overflow-hidden rounded-2xl border border-[#9333EA]/40 bg-black aspect-[9/14] text-start cursor-pointer"
                >
                  {vid.coverUrl ? (
                    <img src={vid.coverUrl} alt={vid.title} className="h-full w-full object-cover opacity-85 group-hover:scale-105 transition-transform" />
                  ) : (
                    <div className="h-full w-full bg-gradient-to-br from-[#2E1065] to-black" />
                  )}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black via-transparent to-black/30" />
                  <div className="absolute inset-0 flex items-center justify-center">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/60 border border-white/30 text-white group-hover:bg-[#EC4899] transition-colors">
                      <Play className="h-4 w-4 fill-current" />
                    </span>
                  </div>
                  <div className="absolute inset-x-0 bottom-0 p-2.5 space-y-0.5 text-white">
                    <div className="text-[11px] font-bold truncate">{vid.title}</div>
                    <div className="flex items-center justify-between text-[10px] text-white/80">
                      <span>@{vid.authorUsername}</span>
                      <span className="text-[#EC4899] font-bold">♥ {vid.likesCount}</span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {actionNotice && (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
              {actionNotice}
            </div>
          )}

          {feedError && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-4 py-3 text-xs text-[#F43F5E]">
              <span>{feedError}</span>
              {onRetryFeed && (
                <button
                  type="button"
                  onClick={onRetryFeed}
                  className="rounded-md bg-[#F43F5E] px-3 py-1.5 font-semibold text-white cursor-pointer"
                >
                  {t.retryBtn}
                </button>
              )}
            </div>
          )}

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
          {feedSectionFilter !== 'news' && feedSectionFilter !== 'videos' && (
          <form
            onSubmit={handlePublishPost}
            className="rounded-2xl border border-slate-200 dark:border-[#9333EA]/30 bg-white dark:bg-[#090612] p-4 space-y-3"
          >
            {showPostEditor && postImageFile && (
              <MediaEditor
                file={postImageFile}
                mediaType="image"
                language={language}
                onCancel={() => {
                  setShowPostEditor(false);
                  setPostImageFile(null);
                }}
                onApply={(editedFile) => {
                  setPostImageFile(editedFile);
                  setShowPostEditor(false);
                }}
              />
            )}
            <textarea
              value={postContent}
              onChange={(e) => setPostContent(e.target.value)}
              rows={2}
              placeholder={user ? t.createPostPlaceholder : t.guestPostPrompt}
              className="w-full resize-none rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black p-3 text-sm text-slate-900 dark:text-[#F4F2ED] placeholder-slate-400 focus:border-[#EC4899] focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#9333EA]/35 bg-[#9333EA]/10 px-3 py-2 text-xs font-semibold text-[#A855F7] hover:border-[#EC4899]">
                <ImagePlus className="h-4 w-4" />
                <span>{language === 'ar' ? 'إضافة صورة' : 'Add photo'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    if (file.size > 25 * 1024 * 1024) {
                      setPostError(language === 'ar' ? 'الصورة كبيرة جداً. اختر صورة أصغر.' : 'Image is too large. Choose a smaller image.');
                      event.target.value = '';
                      return;
                    }
                    setPostError('');
                    setPostImageFile(file);
                    setShowPostEditor(true);
                    event.target.value = '';
                  }}
                />
              </label>
              {postImageFile && (
                <span className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-2 text-[11px] text-slate-600 dark:bg-white/5 dark:text-slate-300">
                  {postImageFile.name}
                  <button type="button" onClick={() => setPostImageFile(null)} aria-label={language === 'ar' ? 'إزالة الصورة' : 'Remove photo'} className="text-rose-500"><X className="h-3.5 w-3.5" /></button>
                </span>
              )}
            </div>
            {postError && <p className="text-xs text-[#F43F5E]">{postError}</p>}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <Gamepad2 className="h-4 w-4 text-[#EC4899]" />
                <select
                  value={postGameId}
                  onChange={(e) => setPostGameId(e.target.value)}
                  className="rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-2.5 py-1.5 text-xs text-slate-900 dark:text-[#F4F2ED]"
                >
                  {games.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-[#C4B5FD] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={postIsSpoiler}
                    onChange={(e) => setPostIsSpoiler(e.target.checked)}
                    className="rounded accent-[#F59E0B]"
                  />
                  <span>{t.markSpoilerOption}</span>
                </label>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-[#C4B5FD] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={postAllowComments}
                    onChange={(e) => setPostAllowComments(e.target.checked)}
                    className="rounded accent-[#A855F7]"
                  />
                  <span>{t.commentsWord}</span>
                </label>
                {activeCountry && (
                  <span className="text-xs text-slate-500 dark:text-[#9CA3AF]">
                    {activeCountry.flag}{' '}
                    {language === 'ar' ? activeCountry.nameAr : activeCountry.nameEn}
                  </span>
                )}
              </div>

              {user ? (
                <button
                  type="submit"
                  disabled={submittingPost}
                  className="inline-flex items-center gap-1.5 rounded-full ficg-neon-pink-btn px-4 py-2 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{t.publishPost}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigateTab('profile')}
                  className="inline-flex items-center gap-1.5 rounded-full ficg-neon-pink-btn px-4 py-2 text-xs font-bold text-white cursor-pointer"
                >
                  <span>{t.loginTitle}</span>
                </button>
              )}
            </div>
          </form>
          )}

          {/* Posts List */}
          {(feedSectionFilter === 'all' || feedSectionFilter === 'community') && (
          <div className="space-y-4">
            {isLoadingFeed && posts.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 dark:border-[#9333EA]/25 bg-white dark:bg-[#090612] p-8 text-center text-sm text-slate-500 dark:text-[#9CA3AF]">
                {t.loadingLabel}
              </div>
            ) : visiblePosts.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 dark:border-[#9333EA]/25 bg-white dark:bg-[#090612] p-8 text-center text-sm text-slate-500 dark:text-[#9CA3AF]">
                {t.noPostsFound}
              </div>
            ) : (
              visiblePosts.map((post) => {
                const postCacheKey = `${post.id}:${language}`;
                const postTranslation = translatedPosts[postCacheKey];
                const isTranslated = Boolean(postTranslation);
                const isTranslating = Boolean(translatingPostIds[postCacheKey]);
                const postTranslateError = translatePostErrors[postCacheKey];
                const displayedText = postTranslation
                  ? postTranslation.translatedText
                  : post.content;
                const likeState = likedOverrides[post.id] || {
                  liked: Boolean(post.likedByMe),
                  count: post.likesCount,
                };
                const isCommentsOpen = openCommentsPostId === post.id;
                const postComments = commentsByPost[post.id] || [];

                return (
                  <article
                    key={post.id}
                    className={`rounded-2xl border bg-white dark:bg-[#090612] p-5 space-y-3 ${
                      post.authorIsVip
                        ? 'border-[#F59E0B]/55 shadow-[0_0_26px_-14px_rgba(245,158,11,0.45)]'
                        : 'border-slate-200 dark:border-[#9333EA]/25'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <AvatarBadge
                          displayName={post.authorDisplayName}
                          avatarUrl={post.authorAvatarUrl}
                          avatarColor={post.authorAvatarColor}
                          size="md"
                          ringState={post.authorIsVip ? 'vip' : 'neon'}
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-[#F4F2ED]">
                            <span>{post.authorDisplayName}</span>
                            <UserBadges
                              isVip={post.authorIsVip}
                              isCelebrityVerified={post.authorIsCelebrityVerified}
                              isCreator={post.authorIsCreator}
                              accountType={post.authorAccountType}
                              level={post.authorLevel}
                              platforms={post.authorPlatforms}
                              compact
                            />
                            {post.isPinned && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-[#7C3AED]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#A855F7]">
                                <Pin className="h-2.5 w-2.5" />
                                <span>Pinned</span>
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-[#9CA3AF]">
                            <button
                              type="button"
                              onClick={() => onSelectGameForHub(post.gameId)}
                              className="font-semibold text-[#EC4899] hover:underline cursor-pointer"
                            >
                              {post.gameName}
                            </button>
                            <span aria-hidden="true">·</span>
                            <span>
                              {getCountryDisplay(post.countryCode, post.countryName)}
                              {post.regionState ? ` (${post.regionState})` : ''}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isTranslating}
                          onClick={() => toggleTranslatePost(post)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-white/10 px-2.5 py-1 text-xs text-slate-600 dark:text-[#D1D5DB] hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer shrink-0 disabled:opacity-60"
                        >
                          <Languages className="h-3.5 w-3.5 text-[#EC4899]" />
                          <span>
                            {isTranslating
                              ? t.translatingLabel
                              : isTranslated
                                ? t.showOriginalBtn
                                : t.translateBtn}
                          </span>
                        </button>
                        {user && user.id === post.authorId && (
                          <>
                            <button
                              type="button"
                              onClick={() => handlePinPost(post.id)}
                              title="Pin"
                              className={`inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 dark:border-white/10 cursor-pointer ${
                                post.isPinned ? 'text-[#A855F7]' : 'text-slate-500'
                              }`}
                            >
                              <Pin className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePost(post.id)}
                              title="Delete"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 dark:border-white/10 text-slate-500 hover:text-[#F43F5E] cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                        {user && user.id !== post.authorId && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleReportPost(post.id)}
                              title={t.reportWord}
                              aria-label={t.reportWord}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 dark:border-white/10 text-slate-500 hover:text-[#F43F5E] cursor-pointer"
                            >
                              <Flag className="h-3.5 w-3.5" />
                            </button>
                            <button type="button" onClick={() => handleHidePost(post.id)} title={language === 'ar' ? 'إخفاء المنشور' : 'Hide post'} aria-label={language === 'ar' ? 'إخفاء المنشور' : 'Hide post'} className="inline-flex h-7 items-center justify-center rounded-md border border-slate-200 dark:border-white/10 px-2 text-[10px] text-slate-500 hover:text-[#A855F7] cursor-pointer">{language === 'ar' ? 'إخفاء' : 'Hide'}</button>
                            <button
                              type="button"
                              onClick={() => handleBlockAuthor(post.authorId)}
                              title={t.blockAuthorWord}
                              aria-label={t.blockAuthorWord}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 dark:border-white/10 text-slate-500 hover:text-[#F43F5E] cursor-pointer"
                            >
                              <Ban className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {post.isSpoiler && !revealedSpoilerIds[post.id] ? (
                      <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-300">
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                          <span>{t.spoilerWarningLabel}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedSpoilerIds((prev) => ({...prev, [post.id]: true}))
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-black cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>{t.revealSpoilerBtn}</span>
                        </button>
                      </div>
                    ) : (
                      <>
                        <p className="text-sm sm:text-[15px] leading-relaxed text-slate-800 dark:text-[#E5E7EB]">
                          {displayedText}
                        </p>

                        {postTranslateError && (
                          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-500 dark:text-rose-300">
                            {postTranslateError}
                          </div>
                        )}

                        {isTranslated && (
                          <div className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#08060F] p-2.5 text-xs text-slate-500 dark:text-[#9CA3AF]">
                            <span className="font-semibold">{t.translatedLabel}: </span>
                            <span>{post.content}</span>
                          </div>
                        )}

                        {post.mediaUrl && (
                          <MediaFrame
                            src={post.mediaUrl}
                            alt={post.gameName}
                            className={post.mediaType === 'image' ? 'max-h-[560px] w-full rounded-lg' : 'aspect-video w-full rounded-lg'}
                            imgClassName={post.mediaType === 'image' ? 'max-h-[560px] object-contain' : ''}
                          />
                        )}
                      </>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-white/10 pt-3 text-xs text-slate-500 dark:text-[#9CA3AF] tabular-nums">
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => handleLikePost(post)}
                          className={`inline-flex items-center gap-1.5 cursor-pointer ${
                            likeState.liked ? 'text-[#EC4899] font-semibold' : ''
                          }`}
                        >
                          <Heart className={`h-3.5 w-3.5 ${likeState.liked ? 'fill-current' : ''}`} />
                          <span>
                            {likeState.count} {t.likesWord}
                          </span>
                        </button>

                        <div className="flex items-center gap-1" aria-label={language === 'ar' ? 'تفاعلات سريعة' : 'Quick reactions'}>
                          {['❤️','🔥','😂','😮'].map((emoji) => <button key={emoji} type="button" onClick={() => handleQuickReaction(post,emoji)} aria-label={emoji} title={emoji} className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-1 text-[11px] cursor-pointer ${postReactionState[post.id]?.reaction === emoji ? 'bg-[#A855F7]/20 ring-1 ring-[#A855F7]/50' : 'hover:bg-slate-100 dark:hover:bg-white/10'}`}><span>{emoji}</span>{(postReactionState[post.id]?.counts?.[emoji] || 0) > 0 && <span className="text-[9px]">{postReactionState[post.id].counts[emoji]}</span>}</button>)}
                        </div>

                        {post.allowComments !== false && (
                          <button
                            type="button"
                            onClick={() => handleToggleComments(post.id)}
                            className="inline-flex items-center gap-1.5 hover:text-[#EC4899] cursor-pointer"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            <span>
                              {post.commentsCount} {t.commentsWord}
                            </span>
                          </button>
                        )}

                        {post.allowRepost !== false && (
                          <button
                            type="button"
                            onClick={() => handleRepostPost(post)}
                            className="inline-flex items-center gap-1.5 hover:text-[#A855F7] cursor-pointer"
                          >
                            <Repeat2 className="h-3.5 w-3.5" />
                            <span>
                              {repostedOverrides[post.id] ?? post.repostsCount ?? 0} {t.repostBtn}
                            </span>
                          </button>
                        )}

                        <button type="button" onClick={() => handleSavePost(post)} aria-label={language === 'ar' ? 'حفظ المنشور' : 'Save post'} title={language === 'ar' ? 'حفظ المنشور' : 'Save post'} className={`inline-flex items-center gap-1.5 cursor-pointer ${savedPostIds[post.id] ? 'text-[#A855F7] font-semibold' : 'hover:text-[#A855F7]'}`}>
                          <Bookmark className={`h-3.5 w-3.5 ${savedPostIds[post.id] ? 'fill-current' : ''}`} />
                          <span>{savedPostIds[post.id] ? (language === 'ar' ? 'محفوظ' : 'Saved') : (language === 'ar' ? 'حفظ' : 'Save')}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSharePost(post)}
                          className="inline-flex items-center gap-1.5 hover:text-[#EC4899] cursor-pointer"
                        >
                          {copiedPostId === post.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-500" />
                              <span>{t.copiedWord}</span>
                            </>
                          ) : (
                            <>
                              <Share2 className="h-3.5 w-3.5" />
                              <span>{t.shareWord}</span>
                            </>
                          )}
                        </button>
                      </div>

                      <span>{post.createdAt.slice(0, 10)}</span>
                    </div>

                    {/* Expandable Post Comments Section */}
                    {isCommentsOpen && (
                      <div className="mt-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#08060F] p-3.5 space-y-3">
                        {loadingCommentsId === post.id ? (
                          <div className="text-xs text-slate-500 dark:text-[#9CA3AF]">
                            {t.loadingLabel}
                          </div>
                        ) : postComments.length === 0 ? (
                          <div className="text-xs text-slate-500 dark:text-[#9CA3AF]">
                            {t.noPostsFound}
                          </div>
                        ) : (
                          <div className="space-y-2.5 max-h-56 overflow-y-auto">
                            {postComments.map((c) => {
                              const cKey = `${c.id}:${language}`;
                              const cTrans = translatedComments[cKey];
                              const cLoading = Boolean(translatingCommentIds[cKey]);
                              const cErr = translateCommentErrors[cKey];
                              return (
                                <div key={c.id} className="space-y-1 border-b border-slate-200/60 dark:border-white/5 pb-2 last:border-0 last:pb-0">
                                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <AvatarBadge
                                        displayName={c.authorDisplayName}
                                        avatarUrl={c.authorAvatarUrl}
                                        avatarColor={c.authorAvatarColor}
                                        size="xs"
                                      />
                                      <span className="text-xs font-bold text-slate-900 dark:text-[#F4F2ED]">
                                        {c.authorDisplayName}
                                      </span>
                                      <UserBadges
                                        isVip={c.authorIsVip}
                                        isSpecialFollower={c.authorIsSpecialFollower}
                                        platforms={c.authorPlatforms}
                                        compact
                                      />
                                      <span className="text-[10px] text-slate-400">
                                        {c.createdAt.slice(0, 10)}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      disabled={cLoading}
                                      onClick={() => toggleTranslateComment(c)}
                                      className="inline-flex items-center gap-1 text-[11px] text-[#EC4899] hover:underline cursor-pointer disabled:opacity-60"
                                    >
                                      <Languages className="h-3 w-3" />
                                      <span>
                                        {cLoading
                                          ? t.translatingLabel
                                          : cTrans
                                            ? t.showOriginalBtn
                                            : t.translateBtn}
                                      </span>
                                    </button>
                                  </div>
                                  <p className="text-xs text-slate-700 dark:text-[#D1D5DB]">
                                    {cTrans ? cTrans.translatedText : c.content}
                                  </p>
                                  {cErr && (
                                    <p className="text-[11px] text-rose-500 dark:text-rose-300">
                                      {cErr}
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        <form
                          onSubmit={(e) => handleAddComment(e, post.id)}
                          className="flex items-center gap-2"
                        >
                          <input
                            type="text"
                            value={commentInputByPost[post.id] || ''}
                            onChange={(e) =>
                              setCommentInputByPost((prev) => ({
                                ...prev,
                                [post.id]: e.target.value,
                              }))
                            }
                            placeholder={user ? t.replyPlaceholder : t.loginTitle}
                            className="flex-1 rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#130F21] px-3 py-1.5 text-xs text-slate-900 dark:text-[#F4F2ED]"
                          />
                          <button
                            type="submit"
                            className="inline-flex items-center gap-1 rounded-lg bg-[#EC4899] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                          >
                            <Send className="h-3 w-3" />
                          </button>
                        </form>
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>
          )}
        </div>

        {/* Discovery Sidebar: Short Videos Preview, Trending News, Friend Suggestions, Country Map & Communities, FICG Perks */}
        <aside className="lg:col-span-4 space-y-6">
          {/* Short Videos 2-Card Preview Matching Mockup */}
          {previewVideos.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-[#9333EA]/30 bg-white dark:bg-[#090612] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Film className="h-4 w-4 text-[#EC4899]" />
                  <span>{t.navReelsFull}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigateTab('reels')}
                  className="rounded-full border border-[#9333EA]/35 px-2.5 py-1 text-[11px] font-bold text-[#EC4899] hover:bg-[#EC4899]/10 cursor-pointer"
                >
                  {t.viewMoreGamesBtn} {isRtl ? '←' : '→'}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {previewVideos.slice(0, 2).map((vid) => (
                  <button
                    key={vid.id}
                    type="button"
                    onClick={() => onNavigateTab('reels')}
                    className="group relative overflow-hidden rounded-2xl border border-[#9333EA]/35 bg-black aspect-[9/14] text-start cursor-pointer"
                  >
                    {vid.coverUrl ? (
                      <img src={vid.coverUrl} alt={vid.title} className="h-full w-full object-cover opacity-85 group-hover:scale-105 transition-transform" />
                    ) : (
                      <div className="h-full w-full bg-gradient-to-br from-[#2E1065] to-black" />
                    )}
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black via-transparent to-black/25" />
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/65 border border-white/30 text-white group-hover:bg-[#EC4899] transition-colors">
                        <Play className="h-4 w-4 fill-current" />
                      </span>
                    </div>
                    <div className="absolute inset-x-0 bottom-0 p-2 flex items-center justify-between text-[10px] font-bold text-white">
                      <span className="truncate">{vid.gameName}</span>
                      <span className="text-[#EC4899] shrink-0">♥ {vid.likesCount}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Trending News */}
          <div className="rounded-2xl border border-slate-200 dark:border-[#9333EA]/25 bg-white dark:bg-[#090612] p-5 space-y-4">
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
                  <div className="text-[11px] font-semibold text-[#EC4899]">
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
          <div className="rounded-2xl border border-slate-200 dark:border-[#9333EA]/25 bg-white dark:bg-[#090612] p-5 space-y-4">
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
                    <AvatarBadge
                      displayName={player.displayName}
                      avatarUrl={player.avatarUrl}
                      avatarColor={player.avatarColor}
                      size="sm"
                      ringState={player.isVip ? 'vip' : 'none'}
                    />
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-xs font-bold text-slate-900 dark:text-[#F4F2ED] truncate">
                          {player.displayName}
                        </span>
                        <UserBadges
                          isVip={player.isVip}
                          platforms={player.platforms}
                          compact
                        />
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

                  {sentFriendIds[player.id] ? (
                    <span className="text-[11px] font-semibold text-emerald-500 shrink-0">
                      {t.pendingRequestLabel}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleQuickAddFriend(player.id)}
                      title={t.addFriendBtn}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-[#9333EA]/35 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-[#F4F2ED] hover:border-[#EC4899] cursor-pointer shrink-0"
                    >
                      <UserPlus className="h-3.5 w-3.5 text-[#EC4899]" />
                      <span>{t.addFriendBtn}</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('chat')}
              className="w-full rounded-full border border-[#9333EA]/40 bg-slate-50 dark:bg-black py-2 text-xs font-bold text-[#EC4899] hover:border-[#EC4899] cursor-pointer"
            >
              {t.navChat}
            </button>
          </div>

          {/* Country Communities with Neon World Map Accent */}
          <div className="rounded-2xl border border-slate-200 dark:border-[#9333EA]/30 bg-white dark:bg-[#090612] p-5 space-y-4 overflow-hidden">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-[#F4F2ED]">
                {t.discoverCommunities}
              </h3>
              <Globe2 className="h-4 w-4 text-[#EC4899]" />
            </div>

            {/* Stylized Neon World Map Strip */}
            <div className="rounded-xl border border-[#9333EA]/30 bg-slate-950 p-3 flex items-center justify-between gap-2">
              <svg viewBox="0 0 220 90" className="h-14 w-full opacity-90" aria-hidden="true">
                <path d="M22,22 Q35,14 55,22 T82,30 L74,48 L52,58 L30,44 Z" fill="#9333EA" fillOpacity="0.45" stroke="#EC4899" strokeWidth="1" />
                <path d="M98,18 Q122,10 148,18 T194,28 L184,54 L152,58 L128,44 L104,48 Z" fill="#EC4899" fillOpacity="0.45" stroke="#A855F7" strokeWidth="1" />
                <path d="M96,46 L124,46 L128,74 L106,80 L94,62 Z" fill="#EC4899" fillOpacity="0.7" stroke="#F472B6" strokeWidth="1.2" />
                <circle cx="110" cy="48" r="3" fill="#FDE047" />
              </svg>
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
                  className="flex w-full items-center justify-between rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/60 px-3 py-2 text-xs hover:border-[#EC4899]/60 cursor-pointer"
                >
                  <span className="font-semibold text-slate-900 dark:text-[#F4F2ED]">
                    {getCountryDisplay(comm.countryCode, comm.countryName)}
                  </span>
                  <span className="font-mono text-[#EC4899] font-bold tabular-nums">
                    {comm.membersCount} {t.playersCountWord}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* FICG Highlight Pills Stack (VIP, Safety, Languages, Global Community) */}
          <div className="space-y-2.5">
            {[
              {title: t.vipMembershipTitle, sub: t.vipPerksTitle, icon: Crown, color: 'text-[#F59E0B]', tab: 'profile' as AppTab},
              {title: t.securityCenterTitle, sub: t.safetyProtectionTitle, icon: ShieldCheck, color: 'text-[#EC4899]', tab: 'profile' as AppTab},
              {title: t.languageAndThemeTitle, sub: t.multilangSupportTitle, icon: Globe2, color: 'text-sky-400', tab: 'profile' as AppTab},
              {title: t.navCommunity, sub: t.globalCommunityTitle, icon: Rocket, color: 'text-[#A855F7]', tab: 'community' as AppTab},
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => onNavigateTab(item.tab)}
                  className="flex w-full items-center gap-3 rounded-2xl border border-slate-200 dark:border-[#9333EA]/30 bg-white dark:bg-[#090612] px-4 py-3 text-start hover:border-[#EC4899] transition-colors cursor-pointer"
                >
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 dark:bg-black border border-white/10 ${item.color}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{item.title}</div>
                    <div className="text-[11px] text-slate-500 dark:text-[#9CA3AF] truncate">{item.sub}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>
      </section>
    </div>
  );
}
