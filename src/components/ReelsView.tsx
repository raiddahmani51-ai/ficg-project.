import {
  AlertTriangle,
  BadgeCheck,
  Ban,
  Bookmark,
  Check,
  ChevronRight,
  Crown,
  Eye,
  Film,
  Flag,
  Gamepad2,
  Heart,
  Languages,
  MessageCircle,
  Music2,
  Pin,
  Plus,
  RefreshCw,
  Repeat2,
  Save,
  Send,
  Share2,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import {FormEvent, useCallback, useEffect, useRef, useState} from 'react';
import {getTranslations, translateErrorCode} from '../i18n/translations';
import {ApiError, apiRequest} from '../services/api';
import {translateTextViaServer} from '../services/translate';
import {
  AppTab,
  GameInfo,
  LanguageCode,
  MediaStorageConfig,
  ShortVideo,
  SoundTrackItem,
  UserProfile,
  VideoComment,
} from '../types/ficg';
import {
  compressVideoIfHelpful,
  MAX_VIDEO_BYTES,
  uploadMediaWithProgress,
} from '../utils/videoUpload';
import {AvatarBadge} from './AvatarBadge';
import {UserBadges} from './UserBadges';
import {MediaEditor} from './MediaEditor';

interface ReelsViewProps {
  language: LanguageCode;
  user: UserProfile | null;
  games: GameInfo[];
  initialGameFilter?: string;
  openUploadNonce?: number;
  onNavigateTab: (tab: AppTab) => void;
  onOpenGameHub?: (gameId: string) => void;
}

function formatCompactCount(count: number): string {
  if (count >= 1_000_000) {
    return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (count >= 1_000) {
    return `${(count / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  }
  return String(count);
}

export function ReelsView({
  language,
  user,
  games,
  initialGameFilter = 'all',
  openUploadNonce = 0,
  onNavigateTab,
  onOpenGameHub,
}: ReelsViewProps) {
  const t = getTranslations(language);

  const [videos, setVideos] = useState<ShortVideo[]>([]);
  const [selectedGameId, setSelectedGameId] = useState<string>(initialGameFilter);
  const [selectedSoundId, setSelectedSoundId] = useState<string>('');
  const [trendingOnly, setTrendingOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copiedVideoId, setCopiedVideoId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [followedGames, setFollowedGames] = useState<Record<string, boolean>>({});
  const [sentFriendIds, setSentFriendIds] = useState<Record<string, boolean>>({});
  const [savedVideoIds, setSavedVideoIds] = useState<Record<string, boolean>>({});
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<string, boolean>>({});
  const [viewedVideoIds, setViewedVideoIds] = useState<Record<string, boolean>>({});
  const [sounds, setSounds] = useState<SoundTrackItem[]>([]);

  // Active comments video & mobile drawer toggle
  const [activeCommentsVideo, setActiveCommentsVideo] = useState<ShortVideo | null>(null);
  const [mobileCommentsOpen, setMobileCommentsOpen] = useState(false);
  const [comments, setComments] = useState<VideoComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);
  const [translatedComments, setTranslatedComments] = useState<
    Record<string, {translatedText: string; detectedSourceLang: string}>
  >({});
  const [translatingCommentIds, setTranslatingCommentIds] = useState<Record<string, boolean>>({});
  const [translateCommentErrors, setTranslateCommentErrors] = useState<Record<string, string>>({});

  const toggleTranslateVideoComment = async (comment: VideoComment) => {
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

  // Upload Video Drawer / Modal
  const [showUploadPanel, setShowUploadPanel] = useState(false);
  const [storageConfig, setStorageConfig] = useState<MediaStorageConfig | null>(null);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadCaption, setUploadCaption] = useState('');
  const [uploadGameId, setUploadGameId] = useState(games[0]?.id || 'gta6');
  const [uploadSoundId, setUploadSoundId] = useState('');
  const [uploadIsSpoiler, setUploadIsSpoiler] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [showVideoEditor, setShowVideoEditor] = useState(false);
  const [uploadStage, setUploadStage] = useState<'idle' | 'compressing' | 'uploading'>('idle');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (initialGameFilter) {
      setSelectedGameId(initialGameFilter);
    }
  }, [initialGameFilter]);

  useEffect(() => {
    if (openUploadNonce > 0) {
      if (!user) {
        onNavigateTab('profile');
      } else {
        setShowUploadPanel(true);
      }
    }
  }, [openUploadNonce, onNavigateTab, user]);

  useEffect(() => {
    const initialMap: Record<string, boolean> = {};
    games.forEach((g) => {
      if (g.isFollowing) initialMap[g.id] = true;
    });
    setFollowedGames((prev) => ({...initialMap, ...prev}));
  }, [games]);

  useEffect(() => {
    apiRequest<MediaStorageConfig>('/api/media/config')
      .then(setStorageConfig)
      .catch(() => {});
    apiRequest<{sounds: SoundTrackItem[]}>('/api/sounds')
      .then((res) => setSounds(res.sounds || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) {
      setSavedVideoIds({});
      return;
    }
    apiRequest<{videos: Array<{id: string}>}>('/api/saved/videos')
      .then((res) => {
        const m: Record<string, boolean> = {};
        (res.videos || []).forEach((v) => {
          m[v.id] = true;
        });
        setSavedVideoIds(m);
      })
      .catch(() => {});
  }, [user]);

  const loadVideos = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (selectedGameId && selectedGameId !== 'all') qs.set('gameId', selectedGameId);
      if (trendingOnly) qs.set('trending', '1');
      const res = await apiRequest<{videos: ShortVideo[]}>(`/api/videos?${qs.toString()}`);
      setVideos(res.videos);
      setActiveCommentsVideo((prev) => {
        if (prev && res.videos.some((v) => v.id === prev.id)) {
          return res.videos.find((v) => v.id === prev.id) || prev;
        }
        return res.videos[0] ?? null;
      });
    } catch (err) {
      setError(
        err instanceof ApiError
          ? translateErrorCode(err.errorCode || err.message, language)
          : t.errGeneric
      );
    } finally {
      setLoading(false);
    }
  }, [language, selectedGameId, t.errGeneric, trendingOnly]);

  useEffect(() => {
    loadVideos();
  }, [loadVideos, user?.id]);

  const loadVideoComments = useCallback(async (videoId: string) => {
    setLoadingComments(true);
    try {
      const res = await apiRequest<{comments: VideoComment[]}>(
        `/api/videos/${encodeURIComponent(videoId)}/comments`
      );
      setComments(res.comments);
    } catch {
      setComments([]);
    } finally {
      setLoadingComments(false);
    }
  }, []);

  useEffect(() => {
    if (activeCommentsVideo) {
      loadVideoComments(activeCommentsVideo.id);
    }
  }, [activeCommentsVideo?.id, loadVideoComments]);

  const handleToggleLike = async (videoId: string) => {
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    try {
      const res = await apiRequest<{liked: boolean; likesCount: number}>(
        `/api/videos/${encodeURIComponent(videoId)}/like`,
        {method: 'POST'}
      );
      setVideos((prev) =>
        prev.map((v) =>
          v.id === videoId ? {...v, likedByMe: res.liked, likesCount: res.likesCount} : v
        )
      );
    } catch (err) {
      setError(
        err instanceof ApiError
          ? translateErrorCode(err.errorCode || err.message, language)
          : t.errGeneric
      );
    }
  };

  const handleToggleFollowGame = async (gameId: string) => {
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    try {
      const res = await apiRequest<{following: boolean; followersCount: number}>(
        `/api/games/${encodeURIComponent(gameId)}/follow`,
        {method: 'POST'}
      );
      setFollowedGames((prev) => ({...prev, [gameId]: res.following}));
      setStatusMessage(
        res.following
          ? language === 'ar'
            ? 'تمت المتابعة بنجاح.'
            : 'Followed game successfully.'
          : language === 'ar'
          ? 'تم إلغاء المتابعة.'
          : 'Unfollowed game.'
      );
    } catch {
      // Ignore transient error
    }
  };

  const handleQuickAddFriend = async (authorId: string) => {
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    if (authorId === user.id) return;
    try {
      await apiRequest('/api/friends/request', {
        method: 'POST',
        body: JSON.stringify({targetUserId: authorId}),
      });
      setSentFriendIds((prev) => ({...prev, [authorId]: true}));
      setStatusMessage(
        language === 'ar' ? 'تم إرسال طلب الصداقة.' : 'Friend request sent.'
      );
    } catch (err) {
      if (err instanceof ApiError) {
        setStatusMessage(translateErrorCode(err.errorCode || err.message, language));
      }
    }
  };

  const handleShareVideo = async (video: ShortVideo) => {
    const shareUrl = `${window.location.origin}/?reel=${encodeURIComponent(video.id)}`;
    if (navigator.share) {
      try {
        await navigator.share({title: video.title, text: video.caption || video.title, url: shareUrl});
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedVideoId(video.id);
      setTimeout(() => setCopiedVideoId(null), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleReportVideo = async (videoId: string) => {
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    try {
      await apiRequest('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          targetType: 'video',
          targetId: videoId,
          reason: 'Reported from short video feed',
        }),
      });
      setStatusMessage(
        language === 'ar'
          ? 'تم إرسال البلاغ لفريق المراجعة بنجاح.'
          : 'Report submitted for moderation review.'
      );
    } catch (err) {
      setError(
        err instanceof ApiError
          ? translateErrorCode(err.errorCode || err.message, language)
          : t.errGeneric
      );
    }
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
      setVideos((prev) => {
        const next = prev.filter((v) => v.authorId !== authorId);
        if (activeCommentsVideo?.authorId === authorId) {
          setActiveCommentsVideo(next[0] ?? null);
          setMobileCommentsOpen(false);
        }
        return next;
      });
      setComments((prev) => prev.filter((c) => c.authorId !== authorId));
      setStatusMessage(
        language === 'ar'
          ? 'تم حظر صاحب المقطع وإخفاء جميع مقاطعه من موجزك.'
          : 'Creator blocked and hidden from your feed.'
      );
    } catch (err) {
      setError(
        err instanceof ApiError
          ? translateErrorCode(err.errorCode || err.message, language)
          : t.errGeneric
      );
    }
  };

  const handleSubmitComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeCommentsVideo) return;
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    const clean = commentText.trim();
    if (!clean) return;
    setSubmittingComment(true);
    try {
      await apiRequest(`/api/videos/${encodeURIComponent(activeCommentsVideo.id)}/comments`, {
        method: 'POST',
        body: JSON.stringify({content: clean}),
      });
      setCommentText('');
      setVideos((prev) =>
        prev.map((v) =>
          v.id === activeCommentsVideo.id ? {...v, commentsCount: v.commentsCount + 1} : v
        )
      );
      await loadVideoComments(activeCommentsVideo.id);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? translateErrorCode(err.errorCode || err.message, language)
          : t.errGeneric
      );
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleUploadSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setUploadError('');
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    if (!selectedFile) {
      setUploadError(
        language === 'ar' ? 'اختر ملف فيديو MP4 أو WebM أولاً.' : 'Please choose an MP4 or WebM video.'
      );
      return;
    }
    if (uploadTitle.trim().length < 3) {
      setUploadError(
        language === 'ar'
          ? 'عنوان الفيديو يجب أن يكون 3 أحرف على الأقل.'
          : 'Video title must be at least 3 characters.'
      );
      return;
    }

    try {
      setUploadProgress(0);
      const prepared = await compressVideoIfHelpful(selectedFile, (stage) => {
        setUploadStage(stage === 'compressing' ? 'compressing' : 'uploading');
      });
      setUploadStage('uploading');
      const uploaded = await uploadMediaWithProgress(
        prepared.blob,
        prepared.mimeType,
        (pct) => setUploadProgress(pct)
      );

      await apiRequest('/api/videos', {
        method: 'POST',
        body: JSON.stringify({
          title: uploadTitle.trim(),
          caption: uploadCaption.trim(),
          gameId: uploadGameId,
          soundId: uploadSoundId,
          isSpoiler: uploadIsSpoiler,
          videoUrl: uploaded.url,
          coverUrl:
            games.find((g) => g.id === uploadGameId)?.coverImage ||
            '/src/assets/images/hero_vice_sunset_1795272301879.jpg',
          storageProvider: uploaded.storageProvider,
          fileSizeBytes: uploaded.fileSizeBytes,
          mimeType: uploaded.mimeType,
        }),
      });

      setUploadTitle('');
      setUploadCaption('');
      setUploadIsSpoiler(false);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setUploadStage('idle');
      setUploadProgress(0);
      setShowUploadPanel(false);
      await loadVideos();
      setStatusMessage(
        language === 'ar'
          ? 'تم رفع الفيديو وحفظه بنجاح في موجز المقاطع القصيرة.'
          : 'Video uploaded and saved to the short-video feed.'
      );
    } catch (err) {
      setUploadStage('idle');
      setUploadError(
        err instanceof ApiError
          ? translateErrorCode(err.errorCode || err.message, language)
          : t.errGeneric
      );
    }
  };

  const handleSaveDraft = async () => {
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    setUploadError('');
    try {
      await apiRequest('/api/drafts', {
        method: 'POST',
        body: JSON.stringify({
          title: uploadTitle.trim() || 'Untitled FICG Clip',
          caption: uploadCaption.trim(),
          gameId: uploadGameId,
          storageLocation: 'server',
        }),
      });
      setStatusMessage(
        language === 'ar'
          ? 'تم حفظ المسودة في استوديو صناع المحتوى.'
          : 'Draft saved to Creator Studio.'
      );
    } catch (err) {
      setUploadError(err instanceof ApiError ? err.message : t.errGeneric);
    }
  };

  const handleToggleSaveVideo = async (videoId: string) => {
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    try {
      const res = await apiRequest<{saved: boolean}>('/api/saved/videos', {
        method: 'POST',
        body: JSON.stringify({videoId}),
      });
      setSavedVideoIds((prev) => ({...prev, [videoId]: res.saved}));
      setStatusMessage(res.saved ? t.savedBtn : language === 'ar' ? 'تمت الإزالة من المحفوظات' : 'Removed from saved');
    } catch {
      // ignore
    }
  };

  const handleRepostVideo = async (videoId: string) => {
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    try {
      const res = await apiRequest<{reposted: boolean}>('/api/reposts', {
        method: 'POST',
        body: JSON.stringify({targetType: 'video', targetId: videoId}),
      });
      setVideos((prev) =>
        prev.map((v) =>
          v.id === videoId
            ? {...v, repostsCount: Math.max(0, (v.repostsCount || 0) + (res.reposted ? 1 : -1))}
            : v
        )
      );
      setStatusMessage(
        res.reposted
          ? language === 'ar'
            ? 'تمت إعادة نشر الفيديو في ملفك.'
            : 'Video reposted.'
          : language === 'ar'
            ? 'تمت إزالة إعادة النشر.'
            : 'Repost removed.'
      );
    } catch (err) {
      if (err instanceof ApiError) setStatusMessage(err.message);
    }
  };

  const handleRecordView = (videoId: string) => {
    if (viewedVideoIds[videoId]) return;
    setViewedVideoIds((prev) => ({...prev, [videoId]: true}));
    apiRequest<{viewsCount: number}>(`/api/videos/${encodeURIComponent(videoId)}/view`, {
      method: 'POST',
    })
      .then((res) => {
        setVideos((prev) =>
          prev.map((v) => (v.id === videoId ? {...v, viewsCount: res.viewsCount} : v))
        );
      })
      .catch(() => {});
  };

  const handlePinVideo = async (videoId: string) => {
    try {
      await apiRequest(`/api/videos/${encodeURIComponent(videoId)}/pin`, {method: 'POST'});
      await loadVideos();
    } catch {
      // ignore
    }
  };

  const handleDeleteVideo = async (videoId: string) => {
    try {
      await apiRequest(`/api/videos/${encodeURIComponent(videoId)}`, {method: 'DELETE'});
      setVideos((prev) => {
        const next = prev.filter((v) => v.id !== videoId);
        if (activeCommentsVideo?.id === videoId) {
          setActiveCommentsVideo(next[0] ?? null);
          setMobileCommentsOpen(false);
        }
        return next;
      });
    } catch (err) {
      setError(
        err instanceof ApiError
          ? translateErrorCode(err.errorCode || err.message, language)
          : t.errGeneric
      );
    }
  };

  const displayedVideos = selectedSoundId
    ? videos.filter((v) => v.soundId === selectedSoundId)
    : videos;

  return (
    <div className="mx-auto max-w-7xl px-3 py-4 sm:px-6 lg:px-8 space-y-4">
      {/* Compact Header & Filter Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 max-w-full">
          <button
            type="button"
            onClick={() => setSelectedGameId('all')}
            className={`min-h-[36px] rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-all ${
              selectedGameId === 'all'
                ? 'bg-gradient-to-r from-[#7C3AED] to-[#EC4899] text-white shadow-[0_0_16px_rgba(236,72,153,0.5)]'
                : 'border border-slate-200 dark:border-[#9333EA]/30 bg-white dark:bg-[#090612] text-slate-600 dark:text-[#C4B5FD]/85 hover:border-[#EC4899]/60'
            }`}
          >
            {t.allGames}
          </button>
          {games.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setSelectedGameId(g.id)}
              className={`min-h-[36px] rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                selectedGameId === g.id
                  ? 'bg-gradient-to-r from-[#9333EA] to-[#EC4899] text-white shadow-[0_0_16px_rgba(236,72,153,0.5)]'
                  : 'border border-slate-200 dark:border-[#9333EA]/30 bg-white dark:bg-[#090612] text-slate-600 dark:text-[#C4B5FD]/85 hover:border-[#EC4899]/60'
              }`}
            >
              {g.name}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setTrendingOnly((prev) => !prev)}
            className={`min-h-[36px] rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
              trendingOnly
                ? 'bg-[#F59E0B] text-black shadow-[0_0_14px_rgba(245,158,11,0.45)]'
                : 'border border-slate-200 dark:border-[#9333EA]/35 bg-white dark:bg-[#090612] text-slate-700 dark:text-[#F4F2ED]'
            }`}
          >
            {t.trendingPosts}
          </button>

          <button
            type="button"
            onClick={loadVideos}
            disabled={loading}
            aria-label={t.syncNow}
            className="min-h-[36px] inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-[#9333EA]/35 bg-white dark:bg-[#090612] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-[#F4F2ED] cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => {
              if (!user) {
                onNavigateTab('profile');
                return;
              }
              setShowUploadPanel((prev) => !prev);
            }}
            className="min-h-[36px] inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#7C3AED] via-[#9333EA] to-[#EC4899] px-4 py-1.5 text-xs font-semibold text-white shadow-[0_0_18px_rgba(236,72,153,0.5)] cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>{t.uploadVideoBtn}</span>
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
          <span>{statusMessage}</span>
          <button
            type="button"
            onClick={() => setStatusMessage('')}
            className="p-1 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-4 py-3 text-xs text-[#F43F5E]">
          <span>{error}</span>
          <button
            type="button"
            onClick={loadVideos}
            className="rounded-md bg-[#F43F5E] px-3 py-1.5 font-semibold text-white cursor-pointer"
          >
            {t.retryBtn}
          </button>
        </div>
      )}

      {/* Upload Video Panel */}
      {showUploadPanel && (
        <>
        {showVideoEditor && selectedFile && (
          <MediaEditor
            file={selectedFile}
            mediaType="video"
            language={language}
            onCancel={() => {
              setShowVideoEditor(false);
              setSelectedFile(null);
            }}
            onApply={(editedFile) => {
              setSelectedFile(editedFile);
              setShowVideoEditor(false);
            }}
          />
        )}
        <form
          onSubmit={handleUploadSubmit}
          className="rounded-2xl border border-[#9333EA]/45 bg-white dark:bg-[#090612] p-5 sm:p-6 space-y-4 shadow-xl"
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-[#F4F2ED] flex items-center gap-2">
                <Upload className="h-5 w-5 text-[#A855F7]" />
                <span>{t.videoUploadTitle}</span>
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                {storageConfig
                  ? `${storageConfig.provider} · Max ${(
                      storageConfig.maxVideoBytes /
                      (1024 * 1024)
                    ).toFixed(0)} MB (MP4 / WebM)`
                  : 'MP4 / WebM · Max 25 MB'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowUploadPanel(false)}
              className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                {t.videoTitleLabel}
              </label>
              <input
                type="text"
                required
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] px-3 py-2 text-sm text-slate-900 dark:text-[#F4F2ED]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                {t.allGames}
              </label>
              <select
                value={uploadGameId}
                onChange={(e) => setUploadGameId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] px-3 py-2 text-sm text-slate-900 dark:text-[#F4F2ED]"
              >
                {games.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                {t.videoCaptionLabel}
              </label>
              <textarea
                rows={2}
                value={uploadCaption}
                onChange={(e) => setUploadCaption(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] p-3 text-sm text-slate-900 dark:text-[#F4F2ED]"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                {t.originalSoundLabel}
              </label>
              <select
                value={uploadSoundId}
                onChange={(e) => setUploadSoundId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] px-3 py-2 text-xs text-slate-900 dark:text-[#F4F2ED]"
              >
                <option value="">{t.originalSoundLabel}</option>
                {sounds.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.creator_name})
                  </option>
                ))}
              </select>
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-[#C4B5FD] cursor-pointer">
                <input
                  type="checkbox"
                  checked={uploadIsSpoiler}
                  onChange={(e) => setUploadIsSpoiler(e.target.checked)}
                  className="rounded accent-[#F59E0B]"
                />
                <span>{t.markSpoilerOption}</span>
              </label>
            </div>
          </div>

          <div className="space-y-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/webm"
              onChange={(e) => {
                const f = e.target.files?.[0] || null;
                setSelectedFile(f);
                setShowVideoEditor(Boolean(f));
                setUploadError('');
                if (f && f.size > MAX_VIDEO_BYTES * 2) {
                  setUploadError(
                    language === 'ar'
                      ? 'حجم الملف كبير جداً؛ يرجى اختيار مقطع أصغر من 25 MB.'
                      : 'File is too large. Choose a clip under 25 MB (or up to ~50 MB if browser compression reduces it).'
                  );
                }
              }}
              className="block w-full text-xs text-slate-600 dark:text-[#D1D5DB] file:me-3 file:rounded-full file:border-0 file:bg-[#9333EA] file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white cursor-pointer"
            />
            {selectedFile && (
              <div className="text-xs text-slate-500 dark:text-[#9CA3AF]">
                {selectedFile.name} · {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
              </div>
            )}
          </div>

          {uploadStage !== 'idle' && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-[#A855F7]">
                <span>
                  {uploadStage === 'compressing'
                    ? t.compressingVideo
                    : `${t.uploadProgressLabel}: ${uploadProgress}%`}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                <div
                  className="h-full bg-gradient-to-r from-[#7C3AED] via-[#A855F7] to-[#EC4899] transition-all"
                  style={{width: `${uploadStage === 'compressing' ? 25 : uploadProgress}%`}}
                />
              </div>
            </div>
          )}

          {uploadError && <p className="text-xs text-[#F43F5E]">{uploadError}</p>}

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={handleSaveDraft}
              className="min-h-[42px] inline-flex items-center gap-2 rounded-full border border-[#9333EA]/40 px-4 py-2 text-xs font-semibold text-[#7C3AED] dark:text-[#DDD6FE] cursor-pointer"
            >
              <Save className="h-4 w-4" />
              <span>{language === 'ar' ? 'حفظ كمسودة' : 'Save Draft'}</span>
            </button>
            <button
              type="submit"
              disabled={uploadStage !== 'idle'}
              className="min-h-[42px] inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#7C3AED] to-[#EC4899] px-5 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
            >
              <Upload className="h-4 w-4" />
              <span>{t.uploadVideoBtn}</span>
            </button>
          </div>
        </form>
        </>
      )}

      {selectedSoundId && (
        <div className="flex items-center justify-between rounded-xl border border-[#9333EA]/35 bg-[#7C3AED]/10 px-4 py-2 text-xs">
          <span className="font-semibold text-[#7C3AED] dark:text-[#DDD6FE]">
            <Music2 className="inline h-3.5 w-3.5 me-1.5" />
            {sounds.find((s) => s.id === selectedSoundId)?.title || selectedSoundId}
          </span>
          <button
            type="button"
            onClick={() => setSelectedSoundId('')}
            className="text-xs font-bold text-[#EC4899] cursor-pointer"
          >
            {t.closeLabel}
          </button>
        </div>
      )}

      {/* Main Stage: Immersive Vertical Reel Feed + Sticky Desktop Comments */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-7 flex justify-center">
          {loading && displayedVideos.length === 0 ? (
            <div className="w-full max-w-[430px] rounded-3xl border border-[#9333EA]/35 bg-white dark:bg-[#090612] p-12 text-center text-sm text-slate-500 dark:text-[#9CA3AF]">
              <Film className="mx-auto mb-2 h-8 w-8 text-[#A855F7] animate-pulse" />
              {t.loadingLabel}
            </div>
          ) : displayedVideos.length === 0 ? (
            <div className="w-full max-w-[430px] rounded-3xl border border-[#9333EA]/35 bg-white dark:bg-[#090612] p-12 text-center text-sm text-slate-500 dark:text-[#9CA3AF]">
              {t.noPostsFound}
            </div>
          ) : (
            <div className="w-full max-w-[430px] h-[78vh] min-h-[540px] max-h-[820px] overflow-y-auto snap-y snap-mandatory space-y-5 no-scrollbar">
              {displayedVideos.map((video, index) => {
                const isGameFollowed = followedGames[video.gameId] || false;
                const friendSent = sentFriendIds[video.authorId] || false;
                const cleanHashtagGame = video.gameName.replace(/\s+/g, '');
                const isSaved = Boolean(savedVideoIds[video.id]);
                const spoilerHidden = Boolean(video.isSpoiler) && !revealedSpoilers[video.id];
                const trackName =
                  sounds.find((s) => s.id === video.soundId)?.title ||
                  `${t.originalSoundLabel} - ${video.authorDisplayName}`;

                return (
                  <article
                    key={video.id}
                    className={`relative snap-start h-full w-full overflow-hidden rounded-[28px] border-2 bg-black shadow-2xl ${
                      video.authorIsVip
                        ? 'border-[#A855F7]/85 shadow-[0_0_40px_-8px_rgba(236,72,153,0.65)]'
                        : 'border-[#9333EA]/60 shadow-[0_0_32px_-10px_rgba(147,51,234,0.6)]'
                    }`}
                  >
                    {/* Full-bleed Vertical Video Canvas */}
                    <video
                      src={video.videoUrl}
                      poster={video.coverUrl || undefined}
                      controls={false}
                      autoPlay={index === 0}
                      muted
                      loop
                      playsInline
                      preload="metadata"
                      onPlay={() => handleRecordView(video.id)}
                      onClick={(e) => {
                        handleRecordView(video.id);
                        const el = e.currentTarget;
                        if (el.paused) {
                          el.muted = false;
                          el.play().catch(() => {});
                        } else {
                          el.pause();
                        }
                      }}
                      className={`h-full w-full object-cover cursor-pointer ${
                        spoilerHidden ? 'blur-2xl scale-105' : ''
                      }`}
                    />

                    {spoilerHidden && (
                      <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/70 px-6 text-center text-white">
                        <AlertTriangle className="h-8 w-8 text-[#F59E0B]" />
                        <p className="text-sm font-bold">{t.spoilerWarningLabel}</p>
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedSpoilers((prev) => ({...prev, [video.id]: true}))
                          }
                          className="rounded-full bg-[#F59E0B] px-5 py-2 text-xs font-bold text-black cursor-pointer"
                        >
                          {t.revealSpoilerBtn}
                        </button>
                      </div>
                    )}

                    {/* Top & Bottom Dark Atmospheric Vignette */}
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/90" />

                    {/* Top-Start Game Category Pill & Top-End Reel Index + Views Counter */}
                    <div className="absolute inset-x-4 top-4 z-10 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (onOpenGameHub) {
                            onOpenGameHub(video.gameId);
                          } else {
                            setSelectedGameId(video.gameId);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/55 backdrop-blur-md px-3 py-1.5 text-xs font-semibold text-white hover:border-[#A855F7] transition-colors cursor-pointer"
                      >
                        <Gamepad2 className="h-3.5 w-3.5 text-[#DDD6FE]" />
                        <span>{video.gameName}</span>
                        <ChevronRight className="h-3.5 w-3.5 opacity-80 rtl:rotate-180" />
                      </button>

                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/55 backdrop-blur-md px-2.5 py-1 text-[11px] font-semibold text-white/95 tabular-nums">
                          <Eye className="h-3 w-3 text-[#C084FC]" />
                          <span>{formatCompactCount(video.viewsCount || 0)}</span>
                        </span>
                        <span className="rounded-full border border-white/20 bg-black/55 backdrop-blur-md px-2.5 py-1 text-[11px] font-semibold text-white/95 tabular-nums">
                          {index + 1} / {displayedVideos.length}
                        </span>
                      </div>
                    </div>

                    {/* Trailing Vertical Engagement Rail */}
                    <div className="absolute bottom-5 end-3 z-10 flex flex-col items-center gap-3.5">
                      {/* Creator Avatar + Quick Add Friend '+' */}
                      <div className="relative">
                        <AvatarBadge
                          displayName={video.authorDisplayName}
                          avatarUrl={video.authorAvatarUrl}
                          avatarColor={video.authorAvatarColor}
                          size="md"
                          ringState={video.authorIsVip ? 'vip' : 'neon'}
                        />
                        {user && user.id !== video.authorId && (
                          <button
                            type="button"
                            disabled={friendSent}
                            onClick={() => handleQuickAddFriend(video.authorId)}
                            aria-label={t.addFriendBtn}
                            className={`absolute -bottom-2 start-1/2 -translate-x-1/2 rtl:translate-x-1/2 flex h-5 w-5 items-center justify-center rounded-full border border-black text-white shadow-md cursor-pointer ${
                              friendSent ? 'bg-emerald-500' : 'bg-[#EC4899] shadow-[0_0_10px_rgba(236,72,153,0.85)]'
                            }`}
                          >
                            {friendSent ? (
                              <Check className="h-3 w-3" />
                            ) : (
                              <UserPlus className="h-2.5 w-2.5" />
                            )}
                          </button>
                        )}
                      </div>

                      {/* Like Button */}
                      <button
                        type="button"
                        onClick={() => handleToggleLike(video.id)}
                        className="flex flex-col items-center gap-0.5 text-white cursor-pointer group"
                      >
                        <Heart
                          className={`h-6 w-6 transition-transform group-hover:scale-110 ${
                            video.likedByMe
                              ? 'fill-[#EC4899] text-[#EC4899] drop-shadow-[0_0_8px_rgba(236,72,153,0.75)]'
                              : 'fill-white/90 text-white'
                          }`}
                        />
                        <span className="text-[11px] font-bold tabular-nums drop-shadow">
                          {formatCompactCount(video.likesCount)}
                        </span>
                      </button>

                      {/* Comments Button */}
                      {video.allowComments !== false && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveCommentsVideo(video);
                            setMobileCommentsOpen(true);
                          }}
                          className="flex flex-col items-center gap-0.5 text-white cursor-pointer group"
                        >
                          <MessageCircle className="h-6 w-6 fill-white/90 text-white transition-transform group-hover:scale-110" />
                          <span className="text-[11px] font-bold tabular-nums drop-shadow">
                            {formatCompactCount(video.commentsCount)}
                          </span>
                        </button>
                      )}

                      {/* Repost Button */}
                      {video.allowRepost !== false && (
                        <button
                          type="button"
                          onClick={() => handleRepostVideo(video.id)}
                          className="flex flex-col items-center gap-0.5 text-white cursor-pointer group"
                        >
                          <Repeat2 className="h-6 w-6 transition-transform group-hover:scale-110" />
                          <span className="text-[11px] font-bold tabular-nums drop-shadow">
                            {formatCompactCount(video.repostsCount || 0)}
                          </span>
                        </button>
                      )}

                      {/* Save Video Button */}
                      <button
                        type="button"
                        onClick={() => handleToggleSaveVideo(video.id)}
                        className="flex flex-col items-center gap-0.5 text-white cursor-pointer group"
                      >
                        <Bookmark
                          className={`h-6 w-6 transition-transform group-hover:scale-110 ${
                            isSaved ? 'fill-[#F59E0B] text-[#F59E0B]' : 'text-white'
                          }`}
                        />
                        <span className="text-[10px] font-bold drop-shadow">
                          {isSaved ? t.savedBtn : t.saveBtn}
                        </span>
                      </button>

                      {/* Share Button */}
                      <button
                        type="button"
                        onClick={() => handleShareVideo(video)}
                        className="flex flex-col items-center gap-0.5 text-white cursor-pointer group"
                      >
                        {copiedVideoId === video.id ? (
                          <Check className="h-6 w-6 text-emerald-400" />
                        ) : (
                          <Share2 className="h-6 w-6 transition-transform group-hover:scale-110" />
                        )}
                      </button>

                      {/* Owner Pin/Delete or Viewer Report/Block */}
                      {user && user.id === video.authorId ? (
                        <div className="flex flex-col items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handlePinVideo(video.id)}
                            className={`flex h-7 w-7 items-center justify-center rounded-full bg-black/55 border border-white/15 cursor-pointer ${
                              video.isPinned ? 'text-[#A855F7]' : 'text-white'
                            }`}
                          >
                            <Pin className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteVideo(video.id)}
                            className="flex h-7 w-7 items-center justify-center rounded-full bg-black/55 border border-white/15 text-[#F43F5E] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : user && user.id !== video.authorId ? (
                        <div className="flex flex-col items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleReportVideo(video.id)}
                            title={t.reportWord}
                            className="flex h-7 w-7 items-center justify-center rounded-full bg-black/55 border border-white/15 text-[#F59E0B] hover:bg-black/80 cursor-pointer"
                          >
                            <Flag className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleBlockAuthor(video.authorId)}
                            title={t.blockAuthorWord}
                            className="flex h-7 w-7 items-center justify-center rounded-full bg-black/55 border border-white/15 text-[#F43F5E] hover:bg-black/80 cursor-pointer"
                          >
                            <Ban className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : null}

                      {/* Circular Purple Glowing Music Disc */}
                      <div className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#A855F7] bg-gradient-to-br from-[#2E1065] to-[#0B0816] text-white shadow-[0_0_16px_rgba(168,85,247,0.7)]">
                        <Music2 className="h-4 w-4" />
                      </div>
                    </div>

                    {/* Bottom-Start Creator, Handle, Follow Pill, Caption, Hashtags & Sound Row */}
                    <div className="absolute bottom-5 start-4 end-16 z-10 space-y-2 text-white">
                      <div className="flex flex-wrap items-center gap-2">
                        <AvatarBadge
                          displayName={video.authorDisplayName}
                          avatarUrl={video.authorAvatarUrl}
                          avatarColor={video.authorAvatarColor}
                          size="sm"
                          ringState={video.authorIsVip ? 'vip' : 'neon'}
                        />

                        <div className="flex items-center gap-1 min-w-0">
                          <span className="truncate text-sm font-bold drop-shadow">
                            @{video.authorUsername || video.authorDisplayName}
                          </span>
                          {video.authorIsCelebrityVerified && <span className="inline-flex items-center gap-1 rounded-md border border-sky-500/40 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-bold text-sky-600 dark:text-sky-300">✓ Verified</span>}
                          {video.authorIsCreator && <span title="صانع محتوى نشط في FICG" className="inline-flex items-center gap-1 rounded-md border border-fuchsia-500/40 bg-fuchsia-500/10 px-1.5 py-0.5 text-[10px] font-bold text-fuchsia-700 dark:text-fuchsia-300">★ Creator</span>}
                          {video.authorIsVip && (
                            <BadgeCheck className="h-4 w-4 shrink-0 text-[#38BDF8] fill-[#38BDF8]/20" />
                          )}
                          {video.authorIsVip && (
                            <Crown className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleToggleFollowGame(video.gameId)}
                          className={`rounded-full border px-3.5 py-1 text-xs font-semibold backdrop-blur-md transition-colors cursor-pointer ${
                            isGameFollowed
                              ? 'border-[#A855F7] bg-[#9333EA] text-white'
                              : 'border-[#A855F7] bg-[#7C3AED]/25 text-white hover:bg-[#9333EA]/45'
                          }`}
                        >
                          {isGameFollowed ? t.followingGame : t.followGame}
                        </button>
                      </div>

                      <div className="space-y-1">
                        <h3 className="text-sm sm:text-base font-bold leading-snug drop-shadow">
                          {video.title}
                        </h3>
                        {video.caption && (
                          <p className="text-xs text-white/90 line-clamp-2 drop-shadow">
                            {video.caption}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold text-[#C084FC]">
                        <span>#{cleanHashtagGame}</span>
                        <span>#FICG</span>
                        <span>#Gaming</span>
                        <span>#Shorts</span>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-xs text-white/90">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Music2 className="h-3.5 w-3.5 text-[#DDD6FE] shrink-0" />
                          <span className="truncate">{trackName}</span>
                        </div>
                        {video.soundId && (
                          <button
                            type="button"
                            onClick={() => setSelectedSoundId(video.soundId || '')}
                            className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold hover:bg-white/25 shrink-0 cursor-pointer"
                          >
                            {t.useSoundBtn}
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Sticky Desktop Comments Panel */}
        <aside className="hidden lg:block lg:col-span-5 lg:sticky lg:top-28 rounded-3xl border border-slate-200 dark:border-[#9333EA]/35 bg-white dark:bg-[#090612] p-5 space-y-4 shadow-[0_0_28px_-14px_rgba(147,51,234,0.45)]">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3">
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-[#F4F2ED] truncate">
                {activeCommentsVideo ? activeCommentsVideo.title : t.commentsWord}
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#9CA3AF]">
                {comments.length} {t.commentsWord}
              </p>
            </div>
          </div>

          <div className="max-h-[420px] overflow-y-auto space-y-3">
            {loadingComments ? (
              <p className="text-xs text-slate-500 dark:text-[#9CA3AF] py-4 text-center">
                {t.loadingLabel}
              </p>
            ) : comments.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#9CA3AF] py-6 text-center">
                {t.noPostsFound}
              </p>
            ) : (
              comments.map((c) => {
                const cKey = `${c.id}:${language}`;
                const cTrans = translatedComments[cKey];
                const cLoading = Boolean(translatingCommentIds[cKey]);
                const cErr = translateCommentErrors[cKey];
                return (
                  <div
                    key={c.id}
                    className="rounded-2xl border border-slate-100 dark:border-white/10 bg-slate-50 dark:bg-black/70 p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <AvatarBadge
                          displayName={c.authorDisplayName}
                          avatarUrl={c.authorAvatarUrl}
                          avatarColor={c.authorAvatarColor}
                          size="xs"
                          ringState={c.authorIsVip ? 'vip' : 'none'}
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
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={cLoading}
                          onClick={() => toggleTranslateVideoComment(c)}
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
                        <span className="text-[10px] text-slate-400">
                          {c.createdAt.slice(0, 10)}
                        </span>
                      </div>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-700 dark:text-[#E5E7EB]">
                      {cTrans ? cTrans.translatedText : c.content}
                    </p>
                    {cErr && (
                      <p className="text-[11px] text-rose-500 dark:text-rose-300">{cErr}</p>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <form
            onSubmit={handleSubmitComment}
            className="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-white/10"
          >
            <input
              type="text"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder={user ? t.replyPlaceholder : t.loginTitle}
              disabled={!activeCommentsVideo}
              className="flex-1 rounded-full border border-slate-200 dark:border-[#9333EA]/30 bg-slate-50 dark:bg-[#08060F] px-4 py-2 text-xs text-slate-900 dark:text-[#F4F2ED]"
            />
            <button
              type="submit"
              disabled={submittingComment || !activeCommentsVideo}
              className="min-h-[38px] inline-flex items-center justify-center rounded-full bg-gradient-to-r from-[#7C3AED] to-[#EC4899] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </aside>
      </div>

      {/* Mobile Slide-Up Comments Drawer */}
      {mobileCommentsOpen && activeCommentsVideo && (
        <div
          onClick={() => setMobileCommentsOpen(false)}
          className="fixed inset-0 z-50 flex items-end bg-black/80 backdrop-blur-sm lg:hidden"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-3xl border-t border-[#9333EA]/50 bg-white dark:bg-[#090612] p-5 space-y-4 max-h-[78vh] flex flex-col"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3">
              <div className="min-w-0">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white truncate">
                  {activeCommentsVideo.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#9CA3AF]">
                  {comments.length} {t.commentsWord}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileCommentsOpen(false)}
                className="rounded-full p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5">
              {loadingComments ? (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-[#9CA3AF]">
                  {t.loadingLabel}
                </p>
              ) : comments.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-[#9CA3AF]">
                  {t.noPostsFound}
                </p>
              ) : (
                comments.map((c) => {
                  const cKey = `${c.id}:${language}`;
                  const cTrans = translatedComments[cKey];
                  const cLoading = Boolean(translatingCommentIds[cKey]);
                  const cErr = translateCommentErrors[cKey];
                  return (
                    <div
                      key={c.id}
                      className="rounded-2xl border border-slate-100 dark:border-white/10 bg-slate-50 dark:bg-black/70 p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <AvatarBadge
                            displayName={c.authorDisplayName}
                            avatarUrl={c.authorAvatarUrl}
                            avatarColor={c.authorAvatarColor}
                            size="xs"
                            ringState={c.authorIsVip ? 'vip' : 'none'}
                          />
                          <span className="text-xs font-bold text-slate-900 dark:text-white">
                            {c.authorDisplayName}
                          </span>
                          <UserBadges
                            isVip={c.authorIsVip}
                            isSpecialFollower={c.authorIsSpecialFollower}
                            platforms={c.authorPlatforms}
                            compact
                          />
                        </div>
                        <button
                          type="button"
                          disabled={cLoading}
                          onClick={() => toggleTranslateVideoComment(c)}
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
                      <p className="text-xs text-slate-700 dark:text-[#E5E7EB]">
                        {cTrans ? cTrans.translatedText : c.content}
                      </p>
                      {cErr && (
                        <p className="text-[11px] text-rose-500 dark:text-rose-300">{cErr}</p>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <form onSubmit={handleSubmitComment} className="flex items-center gap-2 pt-2">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={user ? t.replyPlaceholder : t.loginTitle}
                className="flex-1 rounded-full border border-slate-200 dark:border-[#9333EA]/30 bg-slate-50 dark:bg-[#08060F] px-4 py-2 text-xs text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                disabled={submittingComment}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-r from-[#7C3AED] to-[#EC4899] text-white cursor-pointer"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
