import {Lock, Plus, RefreshCw, Shield, Trash2} from 'lucide-react';
import {FormEvent, useEffect, useState} from 'react';
import {apiRequest, setMemoryTokens} from '../services/api';
import {GameCode, GameInfo, NewsArticle, SyncManifest} from '../types/ficg';

interface AdminSyncViewProps {
  games: GameInfo[];
  news: NewsArticle[];
  codes: GameCode[];
  manifest: SyncManifest | null;
  onAfterAdminMutation: () => Promise<void>;
}

interface AdminStatusResponse {
  isConfigured: boolean;
  isEnvOverride: boolean;
  isAdminAuthenticated: boolean;
}

export function AdminSyncView({
  games,
  news,
  codes,
  manifest,
  onAfterAdminMutation,
}: AdminSyncViewProps) {
  const [status, setStatus] = useState<AdminStatusResponse | null>(null);
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [weeklyLabel, setWeeklyLabel] = useState('');

  // Add News form
  const [newsGameId, setNewsGameId] = useState('gta6');
  const [newsTitle, setNewsTitle] = useState('');
  const [newsSummary, setNewsSummary] = useState('');
  const [newsCategory, setNewsCategory] = useState('أخبار رسمية');
  const [newsTrending, setNewsTrending] = useState(true);

  // Add Code form
  const [codeGameId, setCodeGameId] = useState('freefire');
  const [codeTitle, setCodeTitle] = useState('');
  const [codeEffect, setCodeEffect] = useState('');
  const [codePcValue, setCodePcValue] = useState('');
  const [codeMobileValue, setCodeMobileValue] = useState('');

  const loadStatus = async () => {
    try {
      const s = await apiRequest<AdminStatusResponse>('/api/admin/status');
      setStatus(s);
    } catch {
      // Ignore network errors while offline
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const handleClaimOrVerify = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    try {
      const endpoint = status?.isConfigured ? '/api/admin/verify' : '/api/admin/claim';
      const res = await apiRequest<{ok: boolean; adminToken?: string}>(endpoint, {
        method: 'POST',
        body: JSON.stringify({passcode}),
      });
      if (res.adminToken) setMemoryTokens(undefined, res.adminToken);
      setPasscode('');
      await loadStatus();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'تعذر التحقق من رمز المدير');
    }
  };

  const handlePublishWeekly = async () => {
    setFeedback('');
    try {
      await apiRequest('/api/admin/publish-weekly', {
        method: 'POST',
        body: JSON.stringify({releaseLabel: weeklyLabel}),
      });
      setWeeklyLabel('');
      await onAfterAdminMutation();
      setFeedback('تم نشر التحديث الأسبوعي الجديد ورفع رقم النسخة للمزامنة التلقائية.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'فشل نشر التحديث');
    }
  };

  const handleAddNews = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback('');
    try {
      await apiRequest('/api/admin/news', {
        method: 'POST',
        body: JSON.stringify({
          gameId: newsGameId,
          title: newsTitle,
          summary: newsSummary,
          category: newsCategory,
          isTrending: newsTrending,
        }),
      });
      setNewsTitle('');
      setNewsSummary('');
      await onAfterAdminMutation();
      setFeedback('تم نشر الخبر وتحديث حزمة المزامنة.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'تعذر إضافة الخبر');
    }
  };

  const handleDeleteNews = async (id: string) => {
    await apiRequest(`/api/admin/news/${id}`, {method: 'DELETE'});
    await onAfterAdminMutation();
  };

  const handleAddCode = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback('');
    try {
      await apiRequest('/api/admin/codes', {
        method: 'POST',
        body: JSON.stringify({
          gameId: codeGameId,
          title: codeTitle,
          effect: codeEffect,
          pcCode: codePcValue,
          mobileCode: codeMobileValue || codePcValue,
        }),
      });
      setCodeTitle('');
      setCodeEffect('');
      setCodePcValue('');
      setCodeMobileValue('');
      await onAfterAdminMutation();
      setFeedback('تمت إضافة الكود وتحديث حزمة المزامنة.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'تعذر إضافة الكود');
    }
  };

  const handleDeleteCode = async (id: string) => {
    await apiRequest(`/api/admin/codes/${id}`, {method: 'DELETE'});
    await onAfterAdminMutation();
  };

  if (!status) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center text-sm text-slate-500 dark:text-[#9CA3AF]">
        جارٍ التحقق من اتصال لوحة المدير...
      </div>
    );
  }

  if (!status.isAdminAuthenticated) {
    return (
      <div className="mx-auto max-w-md px-4 py-12">
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#18181D] p-6 space-y-5">
          <div className="flex items-center gap-2.5">
            <Lock className="h-5 w-5 text-[#EC4899]" />
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-[#F4F2ED]">
              {status.isConfigured
                ? 'دخول لوحة تحكم المدير'
                : 'الإعداد الأولي لكلمة مرور المدير'}
            </h1>
          </div>

          <p className="text-xs leading-relaxed text-slate-600 dark:text-[#9CA3AF]">
            {status.isConfigured
              ? 'أدخل رمز المدير المحمي لإدارة الأخبار والأكواد ونشر التحديث الأسبوعي.'
              : 'لم يتم تعيين رمز المدير بعد. اختر رمزاً قوياً (8 أحرف على الأقل) لحماية لوحة الإدارة بشكل دائم.'}
          </p>

          {authError && (
            <div className="rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-3 py-2 text-xs text-[#F43F5E]">
              {authError}
            </div>
          )}

          <form onSubmit={handleClaimOrVerify} className="space-y-4">
            <input
              type="password"
              required
              minLength={status.isConfigured ? 1 : 8}
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="رمز المدير"
              className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D10] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F4F2ED]"
            />
            <button
              type="submit"
              className="w-full rounded-lg bg-[#EC4899] py-2.5 text-sm font-semibold text-white hover:bg-[#DB2777] cursor-pointer"
            >
              {status.isConfigured ? 'تأكيد ودخول الإدارة' : 'حفظ الرمز وتفعيل الإدارة'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-white/10 pb-5">
        <div className="flex items-center gap-2.5">
          <Shield className="h-5 w-5 text-[#EC4899]" />
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-[#F4F2ED]">
              لوحة المدير: إدارة الأخبار والأكواد والتحديث الأسبوعي
            </h1>
            <p className="text-xs text-slate-500 dark:text-[#9CA3AF]">
              الإصدار الحالي للمزامنة: v{manifest?.releaseVersion || 1} · {manifest?.releaseLabel}
            </p>
          </div>
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-600 dark:text-emerald-300">
          {feedback}
        </div>
      )}

      {/* Weekly Release Publisher */}
      <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#18181D] p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-[#F4F2ED]">
          نشر التحديث الأسبوعي للمستخدمين (مزامنة تلقائية)
        </h2>
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={weeklyLabel}
            onChange={(e) => setWeeklyLabel(e.target.value)}
            placeholder="عنوان التحديث (مثال: التحديث الأسبوعي — حزمة نهاية نوفمبر)"
            className="flex-1 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D10] px-3.5 py-2 text-sm text-slate-900 dark:text-[#F4F2ED]"
          />
          <button
            type="button"
            onClick={handlePublishWeekly}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#EC4899] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#DB2777] cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-4 w-4" />
            <span>نشر التحديث الأسبوعي الآن</span>
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        {/* Add News Form & List */}
        <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#18181D] p-6 space-y-5">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-[#F4F2ED]">
            إضافة وإدارة الأخبار ({news.length})
          </h2>

          <form onSubmit={handleAddNews} className="space-y-3">
            <select
              value={newsGameId}
              onChange={(e) => setNewsGameId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D10] px-3 py-2 text-sm text-slate-900 dark:text-[#F4F2ED]"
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
              value={newsTitle}
              onChange={(e) => setNewsTitle(e.target.value)}
              placeholder="عنوان الخبر"
              className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D10] px-3 py-2 text-sm text-slate-900 dark:text-[#F4F2ED]"
            />
            <textarea
              required
              rows={3}
              value={newsSummary}
              onChange={(e) => setNewsSummary(e.target.value)}
              placeholder="ملخص وتفاصيل الخبر..."
              className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D10] p-3 text-sm text-slate-900 dark:text-[#F4F2ED]"
            />
            <div className="flex items-center justify-between gap-2">
              <input
                type="text"
                value={newsCategory}
                onChange={(e) => setNewsCategory(e.target.value)}
                placeholder="التصنيف"
                className="w-40 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D10] px-3 py-2 text-xs text-slate-900 dark:text-[#F4F2ED]"
              />
              <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-[#9CA3AF]">
                <input
                  type="checkbox"
                  checked={newsTrending}
                  onChange={(e) => setNewsTrending(e.target.checked)}
                />
                <span>خبر رائج</span>
              </label>
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg bg-[#EC4899] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>نشر الخبر</span>
              </button>
            </div>
          </form>

          <div className="divide-y divide-slate-200 dark:divide-white/10 max-h-72 overflow-y-auto">
            {news.map((n) => (
              <div key={n.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] text-[#EC4899]">
                    {n.gameId.toUpperCase()} · {n.publishedAt}
                  </div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-[#F4F2ED] truncate">
                    {n.title}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteNews(n.id)}
                  aria-label="حذف الخبر"
                  className="p-1.5 text-slate-400 hover:text-[#F43F5E] cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Add Codes Form & List */}
        <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#18181D] p-6 space-y-5">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-[#F4F2ED]">
            إضافة وإدارة أكواد الألعاب ({codes.length})
          </h2>

          <form onSubmit={handleAddCode} className="space-y-3">
            <select
              value={codeGameId}
              onChange={(e) => setCodeGameId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D10] px-3 py-2 text-sm text-slate-900 dark:text-[#F4F2ED]"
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
              value={codeTitle}
              onChange={(e) => setCodeTitle(e.target.value)}
              placeholder="اسم الكود أو الشفرة"
              className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D10] px-3 py-2 text-sm text-slate-900 dark:text-[#F4F2ED]"
            />
            <input
              type="text"
              required
              value={codeEffect}
              onChange={(e) => setCodeEffect(e.target.value)}
              placeholder="تأثير الكود أو المكافأة"
              className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D10] px-3 py-2 text-sm text-slate-900 dark:text-[#F4F2ED]"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                dir="ltr"
                value={codePcValue}
                onChange={(e) => setCodePcValue(e.target.value)}
                placeholder="PC / Redeem Code"
                className="rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D10] px-3 py-2 text-xs font-mono text-slate-900 dark:text-[#F4F2ED]"
              />
              <input
                type="text"
                dir="ltr"
                value={codeMobileValue}
                onChange={(e) => setCodeMobileValue(e.target.value)}
                placeholder="Mobile / Phone Code"
                className="rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D10] px-3 py-2 text-xs font-mono text-slate-900 dark:text-[#F4F2ED]"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg bg-[#EC4899] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>إضافة الكود</span>
            </button>
          </form>

          <div className="divide-y divide-slate-200 dark:divide-white/10 max-h-72 overflow-y-auto">
            {codes.map((c) => (
              <div key={c.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] text-[#F59E0B]">
                    {c.gameId.toUpperCase()} · {c.pcCode}
                  </div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-[#F4F2ED] truncate">
                    {c.title}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteCode(c.id)}
                  aria-label="حذف الكود"
                  className="p-1.5 text-slate-400 hover:text-[#F43F5E] cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
