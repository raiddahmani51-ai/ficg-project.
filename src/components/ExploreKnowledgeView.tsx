import {
  Activity,
  Award,
  Bookmark,
  Bot,
  Calendar,
  Camera,
  CheckCircle2,
  Compass,
  ExternalLink,
  Flame,
  Hash,
  HelpCircle,
  Send,
  Sparkles,
  Star,
  Trophy,
} from 'lucide-react';
import {FormEvent, useCallback, useEffect, useState} from 'react';
import {getTranslations} from '../i18n/translations';
import {ApiError, apiRequest} from '../services/api';
import {AppTab, GameInfo, LanguageCode, UserProfile} from '../types/ficg';
import {AvatarBadge} from './AvatarBadge';

interface ExploreKnowledgeViewProps {
  language: LanguageCode;
  user: UserProfile | null;
  games: GameInfo[];
  onNavigateTab: (tab: AppTab) => void;
  onOpenGameHub: (gameId: string) => void;
  onOpenReelsForGame: (gameId: string) => void;
}

export function ExploreKnowledgeView({
  language,
  user,
  games,
  onNavigateTab,
  onOpenGameHub,
  onOpenReelsForGame,
}: ExploreKnowledgeViewProps) {
  const t = getTranslations(language);
  const [section, setSection] = useState<'explore' | 'xp' | 'knowledge' | 'ai'>('explore');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Explore payload
  const [exploreData, setExploreData] = useState<{
    videos: Array<Record<string, unknown>>;
    creators: Array<Record<string, unknown>>;
    news: Array<Record<string, unknown>>;
    trendingHashtags: Array<{tag: string; count: number}>;
  } | null>(null);

  // Gamification payload
  const [gamification, setGamification] = useState<{
    season: Record<string, unknown> | null;
    quests: Array<Record<string, unknown>>;
    challenges: Array<Record<string, unknown>>;
    cosmetics: Array<Record<string, unknown>>;
    userStats: {
      xp: number;
      level: number;
      dailyStreak: number;
      xpNotice: string;
      profileTheme?: {frameId?: string; bgThemeId?: string};
    } | null;
    completedQuestIds: string[];
  } | null>(null);

  // Knowledge Hub payload
  const [knowledge, setKnowledge] = useState<{
    calendar: Array<Record<string, unknown>>;
    guides: Array<Record<string, unknown>>;
    ratingsAgg: Array<{game_id: string; avg_score: number; count: number}>;
    ratingsList: Array<Record<string, unknown>>;
    screenshots: Array<Record<string, unknown>>;
    trivia: Array<Record<string, unknown>>;
    serverStatuses: Array<Record<string, unknown>>;
    wishlistGameIds: string[];
  } | null>(null);

  // Forms: Guide, Rating, Screenshot
  const [guideGameId, setGuideGameId] = useState('gta6');
  const [guideTitle, setGuideTitle] = useState('');
  const [guideContent, setGuideContent] = useState('');
  const [rateGameId, setRateGameId] = useState('gta6');
  const [rateScore, setRateScore] = useState(9);
  const [rateReason, setRateReason] = useState('');
  const [shotGameId, setShotGameId] = useState('gta6');
  const [shotUrl, setShotUrl] = useState('');
  const [shotCaption, setShotCaption] = useState('');

  // FICG AI state
  const [aiMessages, setAiMessages] = useState<
    Array<{role: 'user' | 'ai'; text: string; disclaimer?: string}>
  >([]);
  const [aiInput, setAiInput] = useState('');
  const [aiLoading, setAiLoading] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [exp, gam, kn] = await Promise.all([
        apiRequest<typeof exploreData>('/api/explore'),
        apiRequest<typeof gamification>('/api/gamification/overview'),
        apiRequest<typeof knowledge>('/api/knowledge-hub'),
      ]);
      setExploreData(exp);
      setGamification(gam);
      setKnowledge(kn);
    } catch {
      // Offline fallback
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll, user?.id]);

  const handleDailyClaim = async () => {
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    setError('');
    setNotice('');
    try {
      const res = await apiRequest<{dailyStreak: number; xp?: number; level?: number}>(
        '/api/gamification/daily-claim',
        {method: 'POST'}
      );
      setNotice(
        language === 'ar'
          ? `تم استلام +30 XP! سلسلة دخولك الآن: ${res.dailyStreak} أيام.`
          : `Claimed +30 XP! Current streak: ${res.dailyStreak} days.`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.errGeneric);
    }
  };

  const handleEquipCosmetic = async (cosmetic: Record<string, unknown>) => {
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    try {
      const payload =
        cosmetic.cosmetic_type === 'frame'
          ? {frameId: String(cosmetic.id)}
          : {bgThemeId: String(cosmetic.id)};
      await apiRequest('/api/cosmetics/equip', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setNotice(language === 'ar' ? 'تم تجهيز المظهر التجميلي.' : 'Cosmetic equipped.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.errGeneric);
    }
  };

  const handleToggleWishlist = async (gameId: string) => {
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    try {
      await apiRequest(`/api/wishlist/${encodeURIComponent(gameId)}`, {method: 'POST'});
      await loadAll();
    } catch {
      // ignore
    }
  };

  const handleCreateGuide = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    setError('');
    try {
      await apiRequest('/api/guides', {
        method: 'POST',
        body: JSON.stringify({gameId: guideGameId, title: guideTitle, content: guideContent}),
      });
      setGuideTitle('');
      setGuideContent('');
      setNotice(language === 'ar' ? 'تم نشر الدليل بنجاح.' : 'Guide published.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.errGeneric);
    }
  };

  const handleSubmitRating = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    setError('');
    try {
      await apiRequest(`/api/games/${encodeURIComponent(rateGameId)}/ratings`, {
        method: 'POST',
        body: JSON.stringify({score: rateScore, reason: rateReason}),
      });
      setRateReason('');
      setNotice(language === 'ar' ? 'تم حفظ تقييمك للعبة.' : 'Rating saved.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.errGeneric);
    }
  };

  const handleSubmitScreenshot = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    setError('');
    try {
      await apiRequest('/api/screenshots', {
        method: 'POST',
        body: JSON.stringify({gameId: shotGameId, imageUrl: shotUrl, caption: shotCaption}),
      });
      setShotUrl('');
      setShotCaption('');
      setNotice(language === 'ar' ? 'تم نشر اللقطة بنجاح.' : 'Screenshot shared.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.errGeneric);
    }
  };

  const handleAnswerTrivia = async (qId: string, chosenIndex: number) => {
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    setError('');
    try {
      const res = await apiRequest<{correct: boolean; xpGranted: boolean}>(
        `/api/trivia/${encodeURIComponent(qId)}/answer`,
        {method: 'POST', body: JSON.stringify({chosenIndex})}
      );
      setNotice(
        res.correct
          ? language === 'ar'
            ? 'إجابة صحيحة! تمت إضافة نقاط XP.'
            : 'Correct! XP granted.'
          : language === 'ar'
            ? 'إجابة خاطئة، حظاً أوفر في السؤال القادم!'
            : 'Wrong answer!'
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.errGeneric);
    }
  };

  const handleAskAi = async (e: FormEvent) => {
    e.preventDefault();
    const prompt = aiInput.trim();
    if (prompt.length < 2) return;
    setAiMessages((prev) => [...prev, {role: 'user', text: prompt}]);
    setAiInput('');
    setAiLoading(true);
    setError('');
    try {
      const res = await apiRequest<{reply: string; disclaimer?: string}>('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({prompt, language}),
      });
      setAiMessages((prev) => [
        ...prev,
        {role: 'ai', text: res.reply, disclaimer: res.disclaimer},
      ]);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : t.errGeneric;
      setAiMessages((prev) => [...prev, {role: 'ai', text: msg}]);
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-[#F4F2ED] flex items-center gap-2">
          <Compass className="h-6 w-6 text-[#A855F7]" />
          <span>{t.navExplore}</span>
        </h1>
        <div className="flex flex-wrap gap-2">
          {(
            [
              {id: 'explore', label: language === 'ar' ? 'استكشاف والهاشتاغات' : 'Explore & Tags', icon: Flame},
              {id: 'xp', label: t.xpLevelTitle, icon: Trophy},
              {id: 'knowledge', label: language === 'ar' ? 'المعرفة والتقييمات' : 'Guides & Ratings', icon: Calendar},
              {id: 'ai', label: t.navAiAssistant, icon: Bot},
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                  section === item.id
                    ? 'bg-gradient-to-r from-[#7C3AED] to-[#EC4899] text-white'
                    : 'border border-slate-200 dark:border-white/15 bg-white dark:bg-[#090612] text-slate-700 dark:text-[#D1D5DB]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-4 py-2.5 text-xs text-[#F43F5E]">
          {error}
        </div>
      )}

      {/* 1. EXPLORE & TRENDING HASHTAGS */}
      {section === 'explore' && exploreData && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612] p-5 space-y-3">
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Hash className="h-4 w-4 text-[#EC4899]" />
              <span>{language === 'ar' ? 'الهاشتاغات الرائجة الآن' : 'Trending Hashtags'}</span>
            </h2>
            <div className="flex flex-wrap gap-2">
              {exploreData.trendingHashtags.map((ht) => (
                <span
                  key={ht.tag}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#9333EA]/30 bg-[#7C3AED]/10 px-3 py-1.5 text-xs font-semibold text-[#7C3AED] dark:text-[#DDD6FE]"
                >
                  <span>{ht.tag}</span>
                  <span className="font-mono text-[10px] opacity-75">({ht.count})</span>
                </span>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612] p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {language === 'ar' ? 'أبرز صناع المحتوى' : 'Top Creators'}
              </h3>
              <div className="space-y-2.5">
                {exploreData.creators.map((c) => (
                  <div
                    key={String(c.id)}
                    className="flex items-center justify-between rounded-xl border border-slate-100 dark:border-white/5 bg-slate-50 dark:bg-black px-3 py-2"
                  >
                    <div className="flex items-center gap-2.5">
                      <AvatarBadge
                        displayName={String(c.display_name || c.username || 'U')}
                        avatarUrl={String(c.avatar_url || c.avatarUrl || '')}
                        avatarColor={String(c.avatar_color || '#7C3AED')}
                        size="sm"
                        ringState={Boolean(c.is_vip) ? 'vip' : 'none'}
                      />
                      <div>
                        <div className="text-xs font-bold text-slate-900 dark:text-white">
                          {String(c.display_name)}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          @{String(c.username)} · Lv.{String(c.level || 1)}
                        </div>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-bold text-[#F59E0B]">
                      {String(c.xp || 0)} XP
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612] p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {language === 'ar' ? 'مقاطع مقترحة للاستكشاف' : 'Trending Clips'}
              </h3>
              <div className="grid grid-cols-2 gap-2.5">
                {exploreData.videos.slice(0, 6).map((v) => (
                  <button
                    key={String(v.id)}
                    type="button"
                    onClick={() => onOpenReelsForGame(String(v.game_id))}
                    className="rounded-xl border border-slate-100 dark:border-white/10 bg-slate-50 dark:bg-black p-3 text-start hover:border-[#EC4899]/50 cursor-pointer space-y-1"
                  >
                    <div className="text-xs font-bold text-slate-900 dark:text-white line-clamp-1">
                      {String(v.title)}
                    </div>
                    <div className="text-[11px] text-[#A855F7]">@{String(v.username)}</div>
                    <div className="text-[10px] text-slate-500">♥ {String(v.likes_count || 0)}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. XP, DAILY STREAK, QUESTS, CHALLENGES & COSMETICS */}
      {section === 'xp' && gamification && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-[#9333EA]/40 bg-gradient-to-r from-[#7C3AED]/15 via-[#090612] to-[#EC4899]/15 p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-bold text-[#F59E0B]">
                {gamification.season ? String(gamification.season.title) : 'Season 1'}
              </div>
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                {user && gamification.userStats
                  ? `Level ${gamification.userStats.level} · ${gamification.userStats.xp} XP`
                  : t.xpLevelTitle}
              </h2>
              <p className="text-xs text-slate-600 dark:text-[#C4B5FD]">
                {gamification.userStats?.xpNotice ||
                  'نقاط XP تفتح مكافآت تجميلية داخل المنصة فقط ولا تُحوّل إلى أموال.'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleDailyClaim}
              className="rounded-full bg-gradient-to-r from-[#F59E0B] to-[#EC4899] px-5 py-2.5 text-xs font-bold text-white shadow-lg cursor-pointer"
            >
              {t.dailyClaimBtn} ({gamification.userStats?.dailyStreak || 0}d 🔥)
            </button>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612] p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {t.questsTitle}
              </h3>
              {gamification.quests.map((q) => {
                const done = gamification.completedQuestIds.some((k) =>
                  k.includes(String(q.action_type))
                );
                return (
                  <div
                    key={String(q.id)}
                    className="flex items-center justify-between rounded-xl border border-slate-100 dark:border-white/10 p-3"
                  >
                    <div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        {language === 'ar'
                          ? String(q.title_ar)
                          : language === 'fr'
                            ? String(q.title_fr)
                            : String(q.title_en)}
                      </div>
                      <div className="text-[11px] text-[#F59E0B]">+{String(q.xp_reward)} XP</div>
                    </div>
                    {done && <CheckCircle2 className="h-5 w-5 text-emerald-500" />}
                  </div>
                );
              })}
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612] p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {t.challengesTitle}
              </h3>
              {gamification.challenges.map((c) => (
                <div
                  key={String(c.id)}
                  className="rounded-xl border border-slate-100 dark:border-white/10 p-3 space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      {String(c.title)}
                    </span>
                    <span className="font-mono text-xs font-bold text-[#A855F7]">
                      +{String(c.xp_reward)} XP
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">{String(c.description)}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612] p-5 space-y-3">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#EC4899]" />
              <span>{language === 'ar' ? 'المكافآت التجميلية والإطارات' : 'Cosmetics & Frames'}</span>
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {gamification.cosmetics.map((cos) => (
                <div
                  key={String(cos.id)}
                  className="rounded-xl border border-slate-100 dark:border-white/10 p-3 flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      {String(cos.title)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {String(cos.cosmetic_type)} · Lv.{String(cos.min_level)}+
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleEquipCosmetic(cos)}
                    className="rounded-lg bg-[#7C3AED] px-3 py-1 text-[11px] font-semibold text-white cursor-pointer"
                  >
                    {language === 'ar' ? 'تجهيز' : 'Equip'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 3. KNOWLEDGE HUB (CALENDAR, GUIDES, RATINGS, SCREENSHOTS, TRIVIA, OFFICIAL SERVERS) */}
      {section === 'knowledge' && knowledge && (
        <div className="space-y-6">
          {/* Calendar & Wishlist */}
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612] p-5 space-y-3">
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Calendar className="h-4 w-4 text-[#EC4899]" />
              <span>{t.calendarTitle}</span>
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {knowledge.calendar.map((ev) => {
                const gId = String(ev.game_id);
                const wished = knowledge.wishlistGameIds.includes(gId);
                return (
                  <div
                    key={String(ev.id)}
                    className="rounded-xl border border-slate-100 dark:border-white/10 p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between text-[11px] text-[#A855F7] font-mono">
                      <span>{String(ev.event_date)}</span>
                      <span>{String(ev.platforms_label)}</span>
                    </div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      {String(ev.title)}
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <button
                        type="button"
                        onClick={() => onOpenGameHub(gId)}
                        className="text-[11px] font-semibold text-[#EC4899] hover:underline cursor-pointer"
                      >
                        {gId}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleWishlist(gId)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                          wished
                            ? 'bg-[#EC4899] text-white'
                            : 'border border-slate-200 dark:border-white/15 text-slate-600 dark:text-[#D1D5DB]'
                        }`}
                      >
                        <Bookmark className="h-3 w-3" />
                        <span>{wished ? t.savedBtn : t.saveBtn}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Trivia & Official Server Status */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612] p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <HelpCircle className="h-4 w-4 text-[#F59E0B]" />
                <span>{t.triviaTitle}</span>
              </h3>
              {knowledge.trivia.map((q) => {
                let opts: string[] = [];
                if (Array.isArray(q.options)) {
                  opts = q.options.map((o) => String(o));
                } else {
                  try {
                    const parsed = JSON.parse(String(q.options_json || '[]'));
                    if (Array.isArray(parsed)) opts = parsed.map((o) => String(o));
                  } catch {
                    opts = [];
                  }
                }
                const label =
                  language === 'ar'
                    ? String(q.question_ar || q.question || '')
                    : language === 'fr'
                      ? String(q.question_fr || q.question_en || q.question || '')
                      : String(q.question_en || q.question || '');
                return (
                  <div
                    key={String(q.id)}
                    className="rounded-xl border border-slate-100 dark:border-white/10 p-3.5 space-y-2"
                  >
                    <div className="text-xs font-bold text-slate-900 dark:text-white">{label}</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {opts.map((opt, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleAnswerTrivia(String(q.id), idx)}
                          className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black px-2.5 py-1.5 text-xs text-slate-700 dark:text-[#E5E7EB] hover:border-[#A855F7] cursor-pointer text-start"
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612] p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Activity className="h-4 w-4 text-emerald-500" />
                <span>{t.serverStatusTitle}</span>
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                {language === 'ar'
                  ? 'نربط صفحات الحالة الرسمية للشركات الناشرة ولا نخترع حالات مزيفة.'
                  : 'Direct official publisher status links—never fabricated.'}
              </p>
              <div className="space-y-2">
                {knowledge.serverStatuses.map((srv) => (
                  <a
                    key={String(srv.id)}
                    href={String(srv.official_url)}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between rounded-xl border border-slate-100 dark:border-white/10 bg-slate-50 dark:bg-black px-3.5 py-2.5 text-xs hover:border-[#A855F7]"
                  >
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">
                        {String(srv.service_name)}
                      </div>
                      <div className="text-[11px] text-slate-500">{String(srv.status_note)}</div>
                    </div>
                    <ExternalLink className="h-4 w-4 text-[#A855F7]" />
                  </a>
                ))}
              </div>
            </div>
          </div>

          {/* Guides & 1-10 Ratings */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612] p-5 space-y-4">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Award className="h-4 w-4 text-[#A855F7]" />
                <span>{t.guidesTitle}</span>
              </h3>
              <form onSubmit={handleCreateGuide} className="space-y-2">
                <div className="flex gap-2">
                  <select
                    value={guideGameId}
                    onChange={(e) => setGuideGameId(e.target.value)}
                    className="rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-2.5 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    {games.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    value={guideTitle}
                    onChange={(e) => setGuideTitle(e.target.value)}
                    placeholder={language === 'ar' ? 'عنوان الدليل...' : 'Guide title...'}
                    className="flex-1 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <textarea
                  rows={2}
                  required
                  value={guideContent}
                  onChange={(e) => setGuideContent(e.target.value)}
                  placeholder={language === 'ar' ? 'نصائح واستراتيجيات اللعب...' : 'Share gameplay tips...'}
                  className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black p-2.5 text-xs text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[#9333EA] px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
                >
                  {t.publishPost}
                </button>
              </form>
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {knowledge.guides.map((g) => (
                  <div
                    key={String(g.id)}
                    className="rounded-xl border border-slate-100 dark:border-white/10 p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between text-xs font-bold text-slate-900 dark:text-white">
                      <span>{String(g.title)}</span>
                      <span className="text-[11px] text-[#A855F7]">@{String(g.username)}</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-[#D1D5DB]">{String(g.content)}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612] p-5 space-y-4">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Star className="h-4 w-4 text-[#F59E0B]" />
                <span>{t.ratingsTitle}</span>
              </h3>
              <form onSubmit={handleSubmitRating} className="space-y-2">
                <div className="flex gap-2">
                  <select
                    value={rateGameId}
                    onChange={(e) => setRateGameId(e.target.value)}
                    className="flex-1 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-2.5 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    {games.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={rateScore}
                    onChange={(e) => setRateScore(Number(e.target.value))}
                    className="w-20 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-2.5 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <input
                  type="text"
                  value={rateReason}
                  onChange={(e) => setRateReason(e.target.value)}
                  placeholder={language === 'ar' ? 'السبب أو مراجعة قصيرة...' : 'Short reason...'}
                  className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[#F59E0B] px-4 py-1.5 text-xs font-bold text-black cursor-pointer"
                >
                  {language === 'ar' ? 'إرسال التقييم' : 'Submit Rating'}
                </button>
              </form>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {knowledge.ratingsAgg.map((r) => (
                  <div
                    key={r.game_id}
                    className="flex items-center justify-between rounded-xl border border-slate-100 dark:border-white/10 px-3 py-2 text-xs"
                  >
                    <span className="font-bold text-slate-900 dark:text-white">{r.game_id}</span>
                    <span className="font-mono font-bold text-[#F59E0B]">
                      ★ {r.avg_score}/10 ({r.count})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Screenshots Gallery */}
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612] p-5 space-y-4">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Camera className="h-4 w-4 text-[#EC4899]" />
              <span>{language === 'ar' ? 'معرض لقطات اللاعبين' : 'Player Screenshots Gallery'}</span>
            </h3>
            <form onSubmit={handleSubmitScreenshot} className="grid grid-cols-1 gap-2 sm:grid-cols-4">
              <select
                value={shotGameId}
                onChange={(e) => setShotGameId(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-3 py-2 text-xs text-slate-900 dark:text-white"
              >
                {games.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              <input
                type="url"
                required
                dir="ltr"
                value={shotUrl}
                onChange={(e) => setShotUrl(e.target.value)}
                placeholder="https://... (image URL)"
                className="rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={shotCaption}
                onChange={(e) => setShotCaption(e.target.value)}
                placeholder={language === 'ar' ? 'وصف اللقطة' : 'Caption'}
                className="rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                className="rounded-xl bg-[#9333EA] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                {language === 'ar' ? 'نشر اللقطة' : 'Post Screenshot'}
              </button>
            </form>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {knowledge.screenshots.map((s) => (
                <div
                  key={String(s.id)}
                  className="overflow-hidden rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black"
                >
                  <img
                    src={String(s.image_url)}
                    alt={String(s.caption || 'Screenshot')}
                    className="aspect-video w-full object-cover"
                  />
                  <div className="p-2 text-[11px]">
                    <div className="font-bold text-slate-900 dark:text-white truncate">
                      {String(s.caption || s.game_id)}
                    </div>
                    <div className="text-slate-500">@{String(s.username)}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 4. FICG AI (SERVER-SIDE PROXY WITH SAFETY DISCLAIMER) */}
      {section === 'ai' && (
        <div className="mx-auto max-w-3xl rounded-2xl border border-[#9333EA]/40 bg-white dark:bg-[#090612] p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3">
            <div className="flex items-center gap-2">
              <Bot className="h-5 w-5 text-[#A855F7]" />
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  {t.navAiAssistant}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">{t.aiWelcomePrompt}</p>
              </div>
            </div>
          </div>

          <div className="min-h-[260px] max-h-[420px] overflow-y-auto space-y-3 rounded-xl bg-slate-50 dark:bg-black p-4">
            {aiMessages.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-12">{t.aiWelcomePrompt}</p>
            ) : (
              aiMessages.map((m, idx) => (
                <div
                  key={idx}
                  className={`rounded-2xl p-3 text-xs leading-relaxed ${
                    m.role === 'user'
                      ? 'ms-8 bg-gradient-to-r from-[#7C3AED] to-[#EC4899] text-white'
                      : 'me-8 border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612] text-slate-800 dark:text-[#E5E7EB]'
                  }`}
                >
                  <div className="whitespace-pre-wrap">{m.text}</div>
                  {m.disclaimer && (
                    <div className="mt-2 pt-1.5 border-t border-slate-200/40 dark:border-white/10 text-[10px] opacity-75">
                      {m.disclaimer}
                    </div>
                  )}
                </div>
              ))
            )}
            {aiLoading && <p className="text-xs text-[#A855F7]">{t.loadingLabel}</p>}
          </div>

          <form onSubmit={handleAskAi} className="flex items-center gap-2">
            <input
              type="text"
              value={aiInput}
              onChange={(e) => setAiInput(e.target.value)}
              placeholder={t.aiPlaceholder}
              className="flex-1 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-3.5 py-2.5 text-xs text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={aiLoading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#EC4899] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{t.aiSendBtn}</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
