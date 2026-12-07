import {
  Bookmark,
  BookmarkCheck,
  Check,
  Copy,
  Languages,
  RefreshCw,
  Search,
  WifiOff,
  X,
} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import {
  getTranslations,
  translateErrorCode,
} from '../i18n/translations';
import {ApiError} from '../services/api';
import {translateTextViaServer} from '../services/translate';
import {
  GameCode,
  GameInfo,
  LanguageCode,
  NewsArticle,
  SyncManifest,
} from '../types/ficg';
import {MediaFrame} from './MediaFrame';

interface OfflineHubViewProps {
  language: LanguageCode;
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
}

type HubSubTab = 'news' | 'codes';
type CodePlatform = 'ps5' | 'xbox' | 'pc' | 'mobile';

export function OfflineHubView({
  language,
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
}: OfflineHubViewProps) {
  const t = getTranslations(language);

  const [subTab, setSubTab] = useState<HubSubTab>('news');
  const [selectedGameId, setSelectedGameId] = useState<string>(initialGameFilter);

  useEffect(() => {
    setSelectedGameId(initialGameFilter);
  }, [initialGameFilter]);
  const [searchQuery, setSearchQuery] = useState('');
  const [onlySavedOffline, setOnlySavedOffline] = useState(false);
  const [codePlatform, setCodePlatform] = useState<CodePlatform>('ps5');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [translatedNews, setTranslatedNews] = useState<
    Record<string, {title: string; summary: string}>
  >({});
  const [translatingNewsIds, setTranslatingNewsIds] = useState<Record<string, boolean>>({});
  const [translateNewsErrors, setTranslateNewsErrors] = useState<Record<string, string>>({});
  const [readingArticle, setReadingArticle] = useState<NewsArticle | null>(null);

  const toggleTranslateNews = async (article: NewsArticle) => {
    const cacheKey = `${article.id}:${language}`;
    if (translatedNews[cacheKey]) {
      setTranslatedNews((prev) => {
        const next = {...prev};
        delete next[cacheKey];
        return next;
      });
      setTranslateNewsErrors((prev) => {
        const next = {...prev};
        delete next[cacheKey];
        return next;
      });
      return;
    }
    setTranslatingNewsIds((prev) => ({...prev, [cacheKey]: true}));
    setTranslateNewsErrors((prev) => {
      const next = {...prev};
      delete next[cacheKey];
      return next;
    });
    try {
      const [trTitle, trSummary] = await Promise.all([
        translateTextViaServer(article.title, language),
        translateTextViaServer(article.summary, language),
      ]);
      setTranslatedNews((prev) => ({
        ...prev,
        [cacheKey]: {
          title: trTitle.translatedText,
          summary: trSummary.translatedText,
        },
      }));
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? translateErrorCode(err.errorCode || err.message, language)
          : t.errTranslationFailed;
      setTranslateNewsErrors((prev) => ({...prev, [cacheKey]: msg}));
    } finally {
      setTranslatingNewsIds((prev) => ({...prev, [cacheKey]: false}));
    }
  };

  const filteredNews = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return news.filter((item) => {
      const matchGame = selectedGameId === 'all' || item.gameId === selectedGameId;
      const matchSaved = !onlySavedOffline || savedKeys.includes(`news:${item.id}`);
      const matchQ =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q);
      return matchGame && matchSaved && matchQ;
    });
  }, [news, selectedGameId, onlySavedOffline, savedKeys, searchQuery]);

  const filteredCodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return codes.filter((item) => {
      const matchGame = selectedGameId === 'all' || item.gameId === selectedGameId;
      const matchSaved = !onlySavedOffline || savedKeys.includes(`code:${item.id}`);
      const matchQ =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.effect.toLowerCase().includes(q) ||
        item.pcCode.toLowerCase().includes(q) ||
        item.mobileCode.toLowerCase().includes(q);
      return matchGame && matchSaved && matchQ;
    });
  }, [codes, selectedGameId, onlySavedOffline, savedKeys, searchQuery]);

  const getGameName = (gameId: string) =>
    games.find((g) => g.id === gameId)?.name || gameId.toUpperCase();

  const handleCopyCode = async (code: GameCode) => {
    const value =
      codePlatform === 'ps5'
        ? code.ps5.join(' ')
        : codePlatform === 'xbox'
          ? code.xbox.join(' ')
          : codePlatform === 'pc'
            ? code.pcCode
            : code.mobileCode;
    try {
      await navigator.clipboard.writeText(`${code.title}: ${value}`);
      setCopiedId(code.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      {/* Header & Sync Bar */}
      <div className="border-b border-slate-200 dark:border-white/10 pb-6 space-y-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1.5">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-[#F4F2ED]">
              {t.navGamesCodes} — {t.offlineReady}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-[#9CA3AF]">
              <span>
                {t.lastUpdated}:{' '}
                {manifest?.lastWeeklyPublishedAt
                  ? new Date(manifest.lastWeeklyPublishedAt).toLocaleDateString(
                      language === 'ar' ? 'ar-DZ' : language
                    )
                  : '—'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {manifest?.releaseLabel || t.localBundleLabel}
              </span>
              {!isOnline && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-[#F59E0B]">
                    <WifiOff className="h-3.5 w-3.5" />
                    <span>{t.offlineBadge}</span>
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setOnlySavedOffline((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold border cursor-pointer ${
                onlySavedOffline
                  ? 'bg-[#EC4899] border-[#EC4899] text-white'
                  : 'border-slate-200 dark:border-white/15 bg-white dark:bg-[#090612] text-slate-700 dark:text-[#F4F2ED]'
              }`}
            >
              <BookmarkCheck className="h-3.5 w-3.5" />
              <span>{t.savedOffline} ({savedKeys.length})</span>
            </button>

            <button
              type="button"
              onClick={onSyncNow}
              disabled={!isOnline || isSyncing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#090612] px-3.5 py-2 text-xs font-semibold text-slate-900 dark:text-[#F4F2ED] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{t.syncNow}</span>
            </button>
          </div>
        </div>

        {!isOnline && (
          <div className="rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-4 py-2.5 text-xs text-slate-800 dark:text-[#FDE68A]">
            {t.offlineModeNotice}
          </div>
        )}
      </div>

      {/* Sub-Tabs + Search */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#090612] p-1 border border-slate-200 dark:border-white/10 w-fit">
          <button
            type="button"
            onClick={() => setSubTab('news')}
            className={`rounded-md px-4 py-2 text-xs font-semibold cursor-pointer ${
              subTab === 'news'
                ? 'bg-[#EC4899] text-white'
                : 'text-slate-600 dark:text-[#9CA3AF]'
            }`}
          >
            {t.newsTab} ({filteredNews.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('codes')}
            className={`rounded-md px-4 py-2 text-xs font-semibold cursor-pointer ${
              subTab === 'codes'
                ? 'bg-[#EC4899] text-white'
                : 'text-slate-600 dark:text-[#9CA3AF]'
            }`}
          >
            {t.codesTab} ({filteredCodes.length})
          </button>
        </div>

        <div className="relative w-full md:w-80">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.searchOfflinePlaceholder}
            className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#090612] py-2 ps-9 pe-3 text-sm text-slate-900 dark:text-[#F4F2ED] placeholder-slate-400 focus:border-[#EC4899] focus:outline-none"
          />
        </div>
      </div>

      {/* Game Categories Strip */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setSelectedGameId('all')}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
            selectedGameId === 'all'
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
            onClick={() => setSelectedGameId(g.id)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              selectedGameId === g.id
                ? 'bg-slate-900 dark:bg-white/15 text-white'
                : 'border border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#9CA3AF]'
            }`}
          >
            {g.name}
          </button>
        ))}
      </div>

      {/* News Content */}
      {subTab === 'news' && (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filteredNews.length === 0 ? (
            <div className="col-span-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612] p-10 text-center text-sm text-slate-500 dark:text-[#9CA3AF]">
              {t.noNewsOffline}
            </div>
          ) : (
            filteredNews.map((article) => {
              const isSaved = savedKeys.includes(`news:${article.id}`);
              const nKey = `${article.id}:${language}`;
              const nTrans = translatedNews[nKey];
              const isTranslated = Boolean(nTrans);
              const isTranslating = Boolean(translatingNewsIds[nKey]);
              const nErr = translateNewsErrors[nKey];
              return (
                <article
                  key={article.id}
                  className="flex flex-col justify-between overflow-hidden rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612]"
                >
                  <div>
                    <button
                      type="button"
                      onClick={() => setReadingArticle(article)}
                      className="block w-full cursor-pointer"
                    >
                      <MediaFrame
                        src={article.imageUrl}
                        alt={article.title}
                        className="aspect-[4/3] w-full"
                      />
                    </button>

                    <div className="p-5 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-[#9CA3AF]">
                        <span className="font-semibold text-[#EC4899]">
                          {getGameName(article.gameId)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{article.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {t.publishedOn}: {article.publishedAt}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setReadingArticle(article)}
                        className="block text-start cursor-pointer"
                      >
                        <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-[#F4F2ED] hover:text-[#EC4899] transition-colors">
                          {nTrans ? nTrans.title : article.title}
                        </h2>
                      </button>

                      <p className="text-xs sm:text-sm leading-relaxed text-slate-600 dark:text-[#9CA3AF] line-clamp-3">
                        {nTrans ? nTrans.summary : article.summary}
                      </p>
                      {nErr && (
                        <p className="text-xs text-rose-500 dark:text-rose-300">{nErr}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-slate-200 dark:border-white/10 px-4 py-3 text-xs">
                    <button
                      type="button"
                      disabled={isTranslating}
                      onClick={() => toggleTranslateNews(article)}
                      className="inline-flex items-center gap-1 text-slate-600 dark:text-[#D1D5DB] hover:text-[#EC4899] cursor-pointer disabled:opacity-60"
                    >
                      <Languages className="h-3.5 w-3.5" />
                      <span>
                        {isTranslating
                          ? t.translatingLabel
                          : isTranslated
                            ? t.showOriginalBtn
                            : t.translateBtn}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleSaveOffline('news', article.id)}
                      className={`inline-flex items-center gap-1 font-semibold cursor-pointer ${
                        isSaved
                          ? 'text-[#EC4899]'
                          : 'text-slate-600 dark:text-[#9CA3AF] hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {isSaved ? (
                        <BookmarkCheck className="h-4 w-4" />
                      ) : (
                        <Bookmark className="h-4 w-4" />
                      )}
                      <span>{isSaved ? t.savedOffline : t.saveOffline}</span>
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {/* Game Codes Content */}
      {subTab === 'codes' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-100 dark:bg-[#090612] p-1 border border-slate-200 dark:border-white/10 w-fit">
            {(
              [
                {id: 'ps5', label: 'PlayStation'},
                {id: 'xbox', label: 'Xbox'},
                {id: 'pc', label: 'PC'},
                {id: 'mobile', label: 'Mobile / Redeem'},
              ] as {id: CodePlatform; label: string}[]
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setCodePlatform(p.id)}
                className={`rounded-md px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                  codePlatform === p.id
                    ? 'bg-[#EC4899] text-white'
                    : 'text-slate-600 dark:text-[#9CA3AF]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredCodes.map((code) => {
              const isSaved = savedKeys.includes(`code:${code.id}`);
              const isCopied = copiedId === code.id;
              return (
                <div
                  key={code.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612] p-5"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs text-slate-500 dark:text-[#9CA3AF]">
                          <span className="font-semibold text-[#F59E0B]">
                            {getGameName(code.gameId)}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span>{code.status}</span>
                          <span aria-hidden="true"> · </span>
                          <span>
                            {t.lastUpdated}: {code.updatedAt}
                          </span>
                        </div>
                        <h3 className="mt-1 font-display text-base font-bold text-slate-900 dark:text-[#F4F2ED]">
                          {code.title}
                        </h3>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleSaveOffline('code', code.id)}
                          aria-label={t.saveOffline}
                          className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-white/10 cursor-pointer ${
                            isSaved
                              ? 'text-[#EC4899] border-[#EC4899]/40'
                              : 'text-slate-500 dark:text-[#9CA3AF]'
                          }`}
                        >
                          {isSaved ? (
                            <BookmarkCheck className="h-4 w-4" />
                          ) : (
                            <Bookmark className="h-4 w-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyCode(code)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 dark:border-white/10 px-2.5 text-xs font-medium text-slate-900 dark:text-[#F4F2ED] cursor-pointer"
                        >
                          {isCopied ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-500" />
                              <span>{t.copiedWord}</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>{t.copyWord}</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <p className="text-xs sm:text-sm text-slate-600 dark:text-[#D1D5DB]">
                      {code.effect}
                    </p>
                  </div>

                  <div className="border-t border-slate-200 dark:border-white/10 pt-3 space-y-2">
                    {(codePlatform === 'ps5' || codePlatform === 'xbox') && (
                      <div className="flex flex-wrap gap-1.5" dir="ltr">
                        {(codePlatform === 'ps5' ? code.ps5 : code.xbox).map(
                          (btn, idx) => (
                            <kbd
                              key={idx}
                              className="inline-flex min-w-[2rem] h-7 items-center justify-center rounded border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-2 font-mono text-xs font-semibold text-slate-900 dark:text-[#F4F2ED]"
                            >
                              {btn}
                            </kbd>
                          )
                        )}
                      </div>
                    )}

                    {(codePlatform === 'pc' || codePlatform === 'mobile') && (
                      <div
                        dir="ltr"
                        className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black px-3 py-2 font-mono text-xs font-bold text-[#EC4899]"
                      >
                        {codePlatform === 'pc' ? code.pcCode : code.mobileCode}
                      </div>
                    )}

                    {code.note && (
                      <p className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                        {code.note}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Offline Article Reader Modal */}
      {readingArticle && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm"
          onClick={() => setReadingArticle(null)}
        >
          <div
            className="h-full w-full max-w-2xl overflow-y-auto bg-white dark:bg-[#090612] p-6 sm:p-8 space-y-5 border-s border-slate-200 dark:border-[#9333EA]/30"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-4">
              <div className="text-xs text-slate-500 dark:text-[#9CA3AF]">
                <span className="font-semibold text-[#EC4899]">
                  {getGameName(readingArticle.gameId)}
                </span>{' '}
                · {t.publishedOn}: {readingArticle.publishedAt} · {t.lastUpdated}:{' '}
                {readingArticle.updatedAt}
              </div>
              <button
                type="button"
                onClick={() => setReadingArticle(null)}
                aria-label={t.closeLabel}
                className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-[#F4F2ED]">
              {readingArticle.title}
            </h2>

            <MediaFrame
              src={readingArticle.imageUrl}
              alt={readingArticle.title}
              className="aspect-video w-full rounded-xl"
            />

            <p className="text-base font-medium text-slate-800 dark:text-[#E5E7EB]">
              {readingArticle.summary}
            </p>

            <div className="space-y-3 text-sm leading-relaxed text-slate-700 dark:text-[#D1D5DB]">
              {readingArticle.fullContent.map((p, idx) => (
                <p key={idx}>{p}</p>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
