import {
  Award,
  BarChart2,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Eye,
  Film,
  Heart,
  Image as ImageIcon,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {ChangeEvent, FormEvent, useCallback, useEffect, useRef, useState} from 'react';
import {getTranslations, translateErrorCode} from '../i18n/translations';
import {ApiError, apiRequest} from '../services/api';
import {
  GameInfo,
  LanguageCode,
  StoryItem,
  StoryViewerItem,
  UserProfile,
} from '../types/ficg';
import {uploadMediaWithProgress} from '../utils/videoUpload';
import {AvatarBadge} from './AvatarBadge';
import {VipBadge} from './UserBadges';

interface StoriesBarViewProps {
  language: LanguageCode;
  user: UserProfile | null;
  games: GameInfo[];
  scope?: 'all' | 'friends';
  onRequireAuth: () => void;
}

const STORY_COLORS = ['#7C3AED', '#EC4899', '#0EA5E9', '#10B981', '#F59E0B', '#1E1B4B'];
const ALLOWED_STORY_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function formatStoryTime(iso: string, language: LanguageCode): string {
  if (!iso) return '';
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso.slice(0, 16);
    const diffMin = Math.max(0, Math.floor((Date.now() - dt.getTime()) / 60000));
    if (diffMin < 1) return language === 'ar' ? 'الآن' : 'Just now';
    if (diffMin < 60) return language === 'ar' ? `منذ ${diffMin} د` : `${diffMin}m`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return language === 'ar' ? `منذ ${diffHr} س` : `${diffHr}h`;
    return dt.toLocaleDateString(language === 'ar' ? 'ar-DZ' : language, {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

export function StoriesBarView({
  language,
  user,
  games,
  scope = 'all',
  onRequireAuth,
}: StoriesBarViewProps) {
  const t = getTranslations(language);
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Viewer extras (owner-only views list)
  const [viewers, setViewers] = useState<StoryViewerItem[]>([]);
  const [showViewersDrawer, setShowViewersDrawer] = useState(false);
  const [loadingViewers, setLoadingViewers] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [notice, setNotice] = useState('');

  // Create Story state
  const [storyType, setStoryType] = useState<StoryItem['storyType']>('text');
  const [textContent, setTextContent] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [uploadMediaError, setUploadMediaError] = useState('');
  const [bgStyle, setBgStyle] = useState('#7C3AED');
  const [gameId, setGameId] = useState(games[0]?.id || 'gta6');
  const [achievementTitle, setAchievementTitle] = useState('');
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [privacy, setPrivacy] = useState<'public' | 'followers' | 'friends'>(
    scope === 'friends' ? 'friends' : 'public'
  );
  const [submitting, setSubmitting] = useState(false);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);

  const activeStory =
    activeIndex >= 0 && activeIndex < stories.length ? stories[activeIndex] : null;

  const loadStories = useCallback(async () => {
    if (scope === 'friends' && !user) {
      setStories([]);
      return;
    }
    try {
      const url = scope === 'friends' ? '/api/stories?scope=friends' : '/api/stories';
      const res = await apiRequest<{stories: StoryItem[]}>(url);
      setStories(res.stories || []);
    } catch {
      // Offline fallback: preserve current stories list
    }
  }, [scope, user]);

  useEffect(() => {
    loadStories();
  }, [loadStories, user?.id]);

  const recordStoryView = useCallback(
    async (story: StoryItem) => {
      if (!user) return;
      // Mark viewed optimistically right away so neon ring shifts immediately
      setStories((prev) =>
        prev.map((s) => (s.id === story.id ? {...s, viewedByMe: true} : s))
      );
      try {
        const res = await apiRequest<{viewsCount: number; viewedByMe?: boolean}>(
          `/api/stories/${encodeURIComponent(story.id)}/view`,
          {method: 'POST'}
        );
        setStories((prev) =>
          prev.map((s) =>
            s.id === story.id
              ? {
                  ...s,
                  viewedByMe: true,
                  viewsCount:
                    story.authorId === user.id ? res.viewsCount : s.viewsCount,
                }
              : s
          )
        );
        if (story.authorId === user.id) {
          setLoadingViewers(true);
          try {
            const vRes = await apiRequest<{viewers: StoryViewerItem[]}>(
              `/api/stories/${encodeURIComponent(story.id)}/viewers`
            );
            setViewers(vRes.viewers || []);
          } finally {
            setLoadingViewers(false);
          }
        } else {
          setViewers([]);
        }
      } catch {
        // ignore offline transient
      }
    },
    [user]
  );

  const openStoryAtIndex = useCallback(
    (index: number) => {
      const target = stories[index];
      if (!target) return;
      setActiveIndex(index);
      setViewers([]);
      setShowViewersDrawer(false);
      setNotice('');
      recordStoryView(target);
    },
    [recordStoryView, stories]
  );

  const closeViewer = useCallback(() => {
    setActiveIndex(-1);
    setShowViewersDrawer(false);
    setViewers([]);
    setNotice('');
  }, []);

  const goNextStory = useCallback(() => {
    if (activeIndex < 0) return;
    if (activeIndex + 1 < stories.length) {
      openStoryAtIndex(activeIndex + 1);
    } else {
      closeViewer();
    }
  }, [activeIndex, closeViewer, openStoryAtIndex, stories.length]);

  const goPrevStory = useCallback(() => {
    if (activeIndex > 0) {
      openStoryAtIndex(activeIndex - 1);
    }
  }, [activeIndex, openStoryAtIndex]);

  // Keyboard navigation in full-screen Story Viewer
  useEffect(() => {
    if (activeIndex < 0) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        closeViewer();
      } else if (ev.key === 'ArrowRight') {
        if (language === 'ar') goPrevStory();
        else goNextStory();
      } else if (ev.key === 'ArrowLeft') {
        if (language === 'ar') goNextStory();
        else goPrevStory();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, closeViewer, goNextStory, goPrevStory, language]);

  // Gentle auto-advance for non-video stories when viewer drawer/input aren't active
  useEffect(() => {
    if (!activeStory || showViewersDrawer || replyText.trim().length > 0) return;
    const isVideo =
      activeStory.storyType === 'video' ||
      (activeStory.mediaUrl && /\.(mp4|webm)/i.test(activeStory.mediaUrl));
    if (isVideo) return;
    const timer = window.setTimeout(() => {
      goNextStory();
    }, 8500);
    return () => window.clearTimeout(timer);
  }, [activeStory, goNextStory, replyText, showViewersDrawer]);

  const handleLikeStory = async (storyId: string) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    try {
      const res = await apiRequest<{liked: boolean; likesCount: number}>(
        `/api/stories/${encodeURIComponent(storyId)}/like`,
        {method: 'POST'}
      );
      setStories((prev) =>
        prev.map((s) =>
          s.id === storyId ? {...s, likedByMe: res.liked, likesCount: res.likesCount} : s
        )
      );
    } catch {
      // ignore
    }
  };

  const handleVotePoll = async (storyId: string, optionIndex: number) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    try {
      const res = await apiRequest<{
        totalVotes: number;
        myVoteIndex: number;
        options: Array<{label: string; count: number; pct: number}>;
      }>(`/api/stories/${encodeURIComponent(storyId)}/poll/vote`, {
        method: 'POST',
        body: JSON.stringify({optionIndex}),
      });
      setStories((prev) =>
        prev.map((s) =>
          s.id === storyId && s.poll
            ? {
                ...s,
                poll: {
                  ...s.poll,
                  totalVotes: res.totalVotes,
                  myVoteIndex: res.myVoteIndex,
                  options: res.options,
                },
              }
            : s
        )
      );
    } catch {
      setNotice(language === 'ar' ? 'لقد صوّت مسبقاً أو انتهى التصويت.' : 'Already voted or expired.');
    }
  };

  const handleReplyStory = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !activeStory || !replyText.trim()) return;
    try {
      await apiRequest(`/api/stories/${encodeURIComponent(activeStory.id)}/reply`, {
        method: 'POST',
        body: JSON.stringify({content: replyText.trim()}),
      });
      setReplyText('');
      setNotice(language === 'ar' ? 'تم إرسال ردك على القصة.' : 'Reply sent.');
    } catch {
      setNotice(language === 'ar' ? 'تعذر إرسال الرد حسب خصوصية القصة.' : 'Replies restricted.');
    }
  };

  const handleToggleHighlight = async (storyId: string) => {
    try {
      const res = await apiRequest<{isHighlight: boolean}>(
        `/api/stories/${encodeURIComponent(storyId)}/highlight`,
        {method: 'POST', body: JSON.stringify({highlightTitle: 'Gaming Highlights'})}
      );
      setStories((prev) =>
        prev.map((s) => (s.id === storyId ? {...s, isHighlight: res.isHighlight} : s))
      );
    } catch {
      // ignore
    }
  };

  const handleDeleteStory = async (storyId: string) => {
    try {
      await apiRequest(`/api/stories/${encodeURIComponent(storyId)}`, {method: 'DELETE'});
      setStories((prev) => prev.filter((s) => s.id !== storyId));
      closeViewer();
    } catch {
      // ignore
    }
  };

  const handleStoryFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user) return;
    setUploadMediaError('');
    setUploadingMedia(true);
    try {
      const rawMime = (file.type || '').toLowerCase().split(';')[0].trim();
      if (storyType === 'video') {
        if (!['video/mp4', 'video/webm'].includes(rawMime)) {
          throw new Error('ERR_UNSUPPORTED_MEDIA');
        }
        const uploaded = await uploadMediaWithProgress(
          file,
          rawMime,
          () => {},
          'story'
        );
        setMediaUrl(uploaded.url);
      } else {
        if (!ALLOWED_STORY_IMAGE_MIMES.has(rawMime)) {
          throw new Error('ERR_UNSUPPORTED_IMAGE_FORMAT');
        }
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(new Error('ERR_INVALID_IMAGE'));
          reader.onload = () => resolve(String(reader.result || ''));
          reader.readAsDataURL(file);
        });
        const uploaded = await apiRequest<{url: string}>('/api/media/upload', {
          method: 'POST',
          body: JSON.stringify({
            base64,
            mimeType: rawMime,
            assetPurpose: 'story',
          }),
        });
        setMediaUrl(uploaded.url);
      }
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? translateErrorCode(err.errorCode || err.message, language)
          : err instanceof Error
            ? translateErrorCode(err.message, language)
            : t.errGeneric;
      setUploadMediaError(msg);
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleCreateStory = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSubmitting(true);
    setNotice('');
    try {
      const chosenGame = games.find((g) => g.id === gameId);
      const effectivePrivacy =
        user.isMinor || user.accountType === 'child'
          ? 'friends'
          : scope === 'friends' && privacy === 'public'
            ? 'friends'
            : privacy;
      await apiRequest('/api/stories', {
        method: 'POST',
        body: JSON.stringify({
          storyType,
          textContent: textContent.trim(),
          mediaUrl: mediaUrl.trim(),
          bgStyle,
          gameId,
          gameName: chosenGame?.name || gameId,
          achievementTitle: achievementTitle.trim(),
          pollQuestion: storyType === 'poll' ? pollQuestion.trim() : '',
          pollOptions:
            storyType === 'poll' ? pollOptions.map((o) => o.trim()).filter(Boolean) : [],
          privacy: effectivePrivacy,
          saveToArchive: true,
        }),
      });
      setShowCreateModal(false);
      setTextContent('');
      setMediaUrl('');
      setAchievementTitle('');
      setPollQuestion('');
      setPollOptions(['', '']);
      await loadStories();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : t.errGeneric);
    } finally {
      setSubmitting(false);
    }
  };

  if (scope === 'friends' && !user) {
    return null;
  }

  const sectionHeading = scope === 'friends' ? t.friendStoriesTitle : t.storiesTitle;

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-sm font-bold text-slate-900 dark:text-[#F4F2ED] flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#EC4899]" />
          <span>{sectionHeading}</span>
        </h2>
      </div>

      <div className="flex items-center gap-3 overflow-x-auto pb-2 no-scrollbar">
        {/* Add Story Card */}
        <button
          type="button"
          onClick={() => (user ? setShowCreateModal(true) : onRequireAuth())}
          className="flex w-20 shrink-0 flex-col items-center gap-1.5 cursor-pointer group"
        >
          <div className="relative flex h-14 w-14 items-center justify-center rounded-full border-2 border-dashed border-[#EC4899]/70 bg-[#7C3AED]/10 text-[#EC4899] group-hover:bg-[#EC4899]/20 transition-colors">
            {user ? (
              <AvatarBadge
                displayName={user.displayName}
                avatarUrl={user.avatarUrl}
                avatarColor={user.avatarColor}
                size="lg"
                className="opacity-90"
              />
            ) : (
              <Plus className="h-6 w-6" />
            )}
            <span className="absolute -bottom-0.5 -end-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white dark:border-black bg-gradient-to-r from-[#7C3AED] to-[#EC4899] text-white shadow-[0_0_10px_rgba(236,72,153,0.75)]">
              <Plus className="h-3 w-3" />
            </span>
          </div>
          <span className="truncate max-w-[80px] text-[11px] font-semibold text-slate-700 dark:text-[#DDD6FE]">
            {t.addStoryBtn}
          </span>
        </button>

        {stories.map((story, idx) => (
          <button
            key={story.id}
            type="button"
            onClick={() => openStoryAtIndex(idx)}
            className="flex w-20 shrink-0 flex-col items-center gap-1.5 cursor-pointer group"
          >
            <div className="relative group-hover:scale-105 transition-transform">
              <AvatarBadge
                displayName={story.authorDisplayName}
                avatarUrl={story.authorAvatarUrl}
                avatarColor={story.authorAvatarColor || '#7C3AED'}
                size="lg"
                ringState={story.viewedByMe ? 'seen' : 'unseen'}
              />
              {(story.storyType === 'poll' || story.storyType === 'achievement') && (
                <span className="absolute -bottom-0.5 -end-0.5 flex h-5 w-5 items-center justify-center rounded-full border border-black bg-[#090612] text-[#EC4899]">
                  {story.storyType === 'poll' ? (
                    <BarChart2 className="h-3 w-3" />
                  ) : (
                    <Award className="h-3 w-3 text-[#F59E0B]" />
                  )}
                </span>
              )}
            </div>
            <span
              className={`truncate max-w-[80px] text-[11px] font-medium ${
                story.viewedByMe
                  ? 'text-slate-400 dark:text-[#9CA3AF]'
                  : 'text-slate-900 dark:text-white font-semibold'
              }`}
            >
              {story.authorDisplayName}
            </span>
          </button>
        ))}
      </div>

      {/* TikTok-Style Full-Screen Story Viewer */}
      {activeStory && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 backdrop-blur-md p-2 sm:p-4"
          onClick={closeViewer}
        >
          <div
            className="relative flex h-[92vh] max-h-[820px] w-full max-w-[430px] flex-col justify-between overflow-hidden rounded-[28px] border-2 border-[#9333EA]/65 p-4 sm:p-5 text-white shadow-[0_0_52px_-10px_rgba(236,72,153,0.6)]"
            style={{
              background: `linear-gradient(160deg, ${activeStory.bgStyle || '#7C3AED'}, #05030A 78%)`,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top Segmented Progress Bars */}
            <div className="space-y-3 z-20">
              <div className="flex items-center gap-1">
                {stories.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-label={s.authorDisplayName}
                    onClick={() => openStoryAtIndex(idx)}
                    className="h-1 flex-1 overflow-hidden rounded-full bg-white/25 cursor-pointer"
                  >
                    <div
                      className={`h-full rounded-full transition-all ${
                        idx < activeIndex
                          ? 'w-full bg-white'
                          : idx === activeIndex
                            ? 'w-full bg-gradient-to-r from-[#A855F7] to-[#EC4899]'
                            : 'w-0 bg-transparent'
                      }`}
                    />
                  </button>
                ))}
              </div>

              {/* Author Header */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <AvatarBadge
                    displayName={activeStory.authorDisplayName}
                    avatarUrl={activeStory.authorAvatarUrl}
                    avatarColor={activeStory.authorAvatarColor}
                    size="sm"
                    ringState={activeStory.authorIsVip ? 'vip' : 'neon'}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-sm font-bold truncate">
                      <span>{activeStory.authorDisplayName}</span>
                      {activeStory.authorIsVip && <VipBadge compact />}
                    </div>
                    <div className="text-[11px] text-white/75 truncate">
                      @{activeStory.authorUsername} · {formatStoryTime(activeStory.createdAt, language)} ·{' '}
                      {activeStory.gameName || 'FICG'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {user?.id === activeStory.authorId && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleToggleHighlight(activeStory.id)}
                        className={`rounded-full p-2 cursor-pointer ${
                          activeStory.isHighlight
                            ? 'bg-[#F59E0B] text-black'
                            : 'bg-black/45 text-white border border-white/15'
                        }`}
                        title="Highlight"
                      >
                        <Bookmark className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteStory(activeStory.id)}
                        aria-label={t.closeLabel}
                        className="rounded-full bg-black/45 border border-white/15 p-2 text-rose-300 hover:bg-rose-500/30 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={closeViewer}
                    aria-label={t.closeLabel}
                    className="rounded-full bg-black/50 border border-white/15 p-2 hover:bg-white/20 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Middle Stage: Media, Achievement, Text, Poll + Prev/Next Buttons */}
            <div className="relative my-auto flex flex-1 flex-col items-center justify-center gap-4 py-4">
              {activeIndex > 0 && (
                <button
                  type="button"
                  onClick={goPrevStory}
                  aria-label="Previous"
                  className="absolute start-0 top-1/2 -translate-y-1/2 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-black/45 border border-white/15 text-white hover:bg-black/75 cursor-pointer"
                >
                  <ChevronLeft className="h-5 w-5 rtl:rotate-180" />
                </button>
              )}
              {activeIndex + 1 < stories.length && (
                <button
                  type="button"
                  onClick={goNextStory}
                  aria-label="Next"
                  className="absolute end-0 top-1/2 -translate-y-1/2 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-black/45 border border-white/15 text-white hover:bg-black/75 cursor-pointer"
                >
                  <ChevronRight className="h-5 w-5 rtl:rotate-180" />
                </button>
              )}

              {activeStory.mediaUrl && (
                <div className="w-full overflow-hidden rounded-2xl border border-white/15 bg-black/60 max-h-[46vh]">
                  {/\.(mp4|webm)/i.test(activeStory.mediaUrl) ? (
                    <video
                      src={activeStory.mediaUrl}
                      controls
                      autoPlay
                      playsInline
                      onEnded={goNextStory}
                      className="w-full max-h-[46vh] object-contain"
                    />
                  ) : (
                    <img
                      src={activeStory.mediaUrl}
                      alt={activeStory.textContent || activeStory.authorDisplayName}
                      referrerPolicy="no-referrer"
                      className="w-full max-h-[46vh] object-cover"
                    />
                  )}
                </div>
              )}

              {activeStory.achievementTitle && (
                <div className="w-full rounded-2xl border border-[#F59E0B]/45 bg-[#F59E0B]/15 p-3.5 flex items-center gap-2.5 text-sm font-bold text-[#FDE68A]">
                  <Award className="h-5 w-5 shrink-0" />
                  <span>{activeStory.achievementTitle}</span>
                </div>
              )}

              {activeStory.textContent && (
                <p className="px-6 text-center text-lg font-bold leading-relaxed text-white drop-shadow">
                  {activeStory.textContent}
                </p>
              )}

              {activeStory.poll && (
                <div className="w-full rounded-2xl border border-white/20 bg-black/50 backdrop-blur-md p-4 space-y-2.5">
                  <div className="text-sm font-bold">{activeStory.poll.question}</div>
                  <div className="space-y-2">
                    {activeStory.poll.options.map((opt, idx) => {
                      const voted = activeStory.poll?.myVoteIndex !== null;
                      const isMine = activeStory.poll?.myVoteIndex === idx;
                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={voted}
                          onClick={() => handleVotePoll(activeStory.id, idx)}
                          className={`relative w-full overflow-hidden rounded-xl border px-3 py-2 text-start text-xs font-semibold transition-all cursor-pointer ${
                            isMine
                              ? 'border-[#EC4899] bg-[#EC4899]/25'
                              : 'border-white/20 bg-white/5 hover:bg-white/10'
                          }`}
                        >
                          <div className="relative z-10 flex items-center justify-between">
                            <span>{opt.label}</span>
                            {voted && (
                              <span className="tabular-nums">
                                {opt.pct}% ({opt.count})
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="text-[11px] text-white/65 tabular-nums">
                    {activeStory.poll.totalVotes} {t.storyPollVote}
                  </div>
                </div>
              )}

              {notice && <p className="text-xs text-[#FDE68A]">{notice}</p>}
            </div>

            {/* Bottom Dock: Owner-only Viewers Toggle & Drawer + Like + Reply */}
            <div className="space-y-2.5 z-20">
              {user?.id === activeStory.authorId && (
                <div className="rounded-2xl border border-white/15 bg-black/65 backdrop-blur-md p-3 space-y-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setShowViewersDrawer((prev) => !prev)}
                    className="flex w-full items-center justify-between font-semibold text-white/95 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Eye className="h-4 w-4 text-[#EC4899]" />
                      <span className="tabular-nums">
                        {activeStory.viewsCount} {t.storyViewsLabel}
                      </span>
                    </span>
                    <span className="text-[11px] text-[#C4B5FD]">
                      {t.storyViewersTitle} · {t.storyOwnerOnlyNote}
                    </span>
                  </button>

                  {showViewersDrawer && (
                    <div className="max-h-36 overflow-y-auto space-y-1.5 border-t border-white/10 pt-2">
                      {loadingViewers ? (
                        <p className="text-[11px] text-white/65">{t.loadingLabel}</p>
                      ) : viewers.length === 0 ? (
                        <p className="text-[11px] text-white/65">{t.noStoryViewersYet}</p>
                      ) : (
                        viewers.map((v) => {
                          const vName = v.displayName || v.display_name || v.username;
                          const vAvatarUrl = v.avatarUrl || v.avatar_url || '';
                          const vAvatarColor = v.avatarColor || v.avatar_color || '#7C3AED';
                          const vTime = v.viewedAt || v.viewed_at || '';
                          return (
                            <div
                              key={v.username}
                              className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2.5 py-1.5"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <AvatarBadge
                                  displayName={vName}
                                  avatarUrl={vAvatarUrl}
                                  avatarColor={vAvatarColor}
                                  size="xs"
                                />
                                <span className="truncate font-semibold text-white">{vName}</span>
                                <span className="truncate font-mono text-[10px] text-white/60">
                                  @{v.username}
                                </span>
                              </div>
                              <span className="shrink-0 font-mono text-[10px] text-white/60">
                                {formatStoryTime(vTime, language)}
                              </span>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleLikeStory(activeStory.id)}
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-black/55 border border-white/15 px-3.5 py-2.5 text-xs font-bold hover:bg-black/80 cursor-pointer"
                >
                  <Heart
                    className={`h-4 w-4 transition-colors ${
                      activeStory.likedByMe
                        ? 'text-[#EC4899] fill-[#EC4899]'
                        : 'text-white/90 hover:text-[#EC4899]'
                    }`}
                  />
                  <span className="tabular-nums">{activeStory.likesCount}</span>
                </button>
                <form onSubmit={handleReplyStory} className="flex flex-1 items-center gap-2">
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={t.replyPlaceholder}
                    className="flex-1 rounded-2xl border border-white/20 bg-black/55 px-3.5 py-2.5 text-xs text-white placeholder-white/60 focus:border-[#EC4899] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#EC4899] p-2.5 text-white cursor-pointer"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create Story Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          onClick={() => setShowCreateModal(false)}
        >
          <form
            onSubmit={handleCreateStory}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-3xl border border-[#9333EA]/50 bg-white dark:bg-[#090612] p-5 space-y-4 shadow-[0_0_48px_-12px_rgba(236,72,153,0.5)] max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {t.addStoryBtn}
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-full p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              {(
                [
                  {id: 'text', label: language === 'ar' ? 'نص' : 'Text', icon: Sparkles},
                  {id: 'image', label: language === 'ar' ? 'صورة' : 'Image', icon: ImageIcon},
                  {id: 'video', label: language === 'ar' ? 'فيديو' : 'Video', icon: Film},
                  {id: 'poll', label: language === 'ar' ? 'استطلاع رأي' : 'Poll', icon: BarChart2},
                  {id: 'achievement', label: language === 'ar' ? 'إنجاز' : 'Achievement', icon: Award},
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setStoryType(item.id)}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 font-semibold cursor-pointer ${
                      storyType === item.id
                        ? 'border-[#EC4899] bg-[#EC4899]/15 text-[#EC4899]'
                        : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#9CA3AF]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            <textarea
              value={textContent}
              onChange={(e) => setTextContent(e.target.value)}
              rows={2}
              placeholder={t.createPostPlaceholder}
              className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black p-3 text-sm text-slate-900 dark:text-white"
            />

            {(storyType === 'image' || storyType === 'video') && (
              <div className="space-y-2">
                <input
                  ref={mediaInputRef}
                  type="file"
                  accept={
                    storyType === 'video' ? 'video/mp4,video/webm' : 'image/jpeg,image/png,image/webp'
                  }
                  onChange={handleStoryFileChange}
                  className="hidden"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={uploadingMedia}
                    onClick={() => mediaInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#9333EA]/45 bg-[#7C3AED]/10 px-3.5 py-2 text-xs font-semibold text-[#7C3AED] dark:text-[#DDD6FE] cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>
                      {uploadingMedia
                        ? t.loadingLabel
                        : storyType === 'video'
                          ? t.uploadVideoBtn
                          : t.uploadFromGalleryBtn}
                    </span>
                  </button>
                  <input
                    type="url"
                    value={mediaUrl}
                    onChange={(e) => setMediaUrl(e.target.value)}
                    placeholder="https://... / /uploads/..."
                    className="flex-1 min-w-[160px] rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black p-2.5 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                {uploadMediaError && (
                  <p className="text-xs text-[#F43F5E]">{uploadMediaError}</p>
                )}
              </div>
            )}

            {storyType === 'achievement' && (
              <input
                type="text"
                value={achievementTitle}
                onChange={(e) => setAchievementTitle(e.target.value)}
                placeholder={
                  language === 'ar'
                    ? 'إنجاز جديد في اللعبة (مثال: Victory Royale #10)'
                    : 'Game achievement title...'
                }
                className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black p-2.5 text-xs text-slate-900 dark:text-white"
              />
            )}

            {storyType === 'poll' && (
              <div className="space-y-2 rounded-xl border border-[#9333EA]/30 p-3">
                <input
                  type="text"
                  value={pollQuestion}
                  onChange={(e) => setPollQuestion(e.target.value)}
                  placeholder={language === 'ar' ? 'سؤال الاستطلاع...' : 'Poll question...'}
                  className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black p-2 text-xs text-slate-900 dark:text-white"
                />
                {pollOptions.map((opt, idx) => (
                  <input
                    key={idx}
                    type="text"
                    value={opt}
                    onChange={(e) =>
                      setPollOptions((prev) =>
                        prev.map((v, i) => (i === idx ? e.target.value : v))
                      )
                    }
                    placeholder={language === 'ar' ? `خيار ${idx + 1}` : `Option ${idx + 1}`}
                    className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black p-2 text-xs text-slate-900 dark:text-white"
                  />
                ))}
                {pollOptions.length < 4 && (
                  <button
                    type="button"
                    onClick={() => setPollOptions((p) => [...p, ''])}
                    className="text-xs font-semibold text-[#A855F7] cursor-pointer"
                  >
                    {language === 'ar' ? '+ إضافة خيار' : '+ Add option'}
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {STORY_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setBgStyle(c)}
                    className={`h-6 w-6 rounded-full cursor-pointer ${
                      bgStyle === c ? 'ring-2 ring-white' : ''
                    }`}
                    style={{backgroundColor: c}}
                  />
                ))}
              </div>
              {games.length > 0 && (
                <select
                  value={gameId}
                  onChange={(e) => setGameId(e.target.value)}
                  className="rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                >
                  {games.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {!(user?.isMinor || user?.accountType === 'child') && (
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-500 dark:text-[#9CA3AF]">
                  {language === 'ar' ? 'الخصوصية:' : 'Privacy:'}
                </span>
                {(['public', 'followers', 'friends'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPrivacy(p)}
                    className={`rounded-lg px-2.5 py-1 font-semibold cursor-pointer ${
                      privacy === p
                        ? 'bg-[#7C3AED] text-white'
                        : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-[#D1D5DB]'
                    }`}
                  >
                    {p === 'public' ? (language === 'ar' ? 'عام' : 'Public') : p === 'followers' ? (language === 'ar' ? 'المتابعون' : 'Followers') : (language === 'ar' ? 'الأصدقاء المقربون' : 'Close friends')}
                  </button>
                ))}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || uploadingMedia}
              className="w-full rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#EC4899] py-2.5 text-sm font-bold text-white cursor-pointer disabled:opacity-50"
            >
              {submitting ? t.loadingLabel : t.addStoryBtn}
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
