import {
  BadgeCheck,
  Eye,
  Flag,
  MessageCircle,
  Plus,
  Search,
  ShoppingBag,
  Star,
  Store,
  Trash2,
} from 'lucide-react';
import {FormEvent, useCallback, useEffect, useState} from 'react';
import {getTranslations} from '../i18n/translations';
import {ApiError, apiRequest} from '../services/api';
import {
  AppTab,
  BusinessStoreItem,
  LanguageCode,
  StoreProductItem,
  UserProfile,
} from '../types/ficg';

interface MarketplaceViewProps {
  language: LanguageCode;
  user: UserProfile | null;
  onNavigateTab: (tab: AppTab) => void;
}

export function MarketplaceView({language, user, onNavigateTab}: MarketplaceViewProps) {
  const t = getTranslations(language);
  const [stores, setStores] = useState<BusinessStoreItem[]>([]);
  const [products, setProducts] = useState<StoreProductItem[]>([]);
  const [paymentNotice, setPaymentNotice] = useState('');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('all');
  const [notice, setNotice] = useState('');

  // Business owner panel
  const [myStore, setMyStore] = useState<Record<string, unknown> | null>(null);
  const [myProducts, setMyProducts] = useState<Record<string, unknown>[]>([]);
  const [prodTitle, setProdTitle] = useState('');
  const [prodCategory, setProdCategory] = useState('أجهزة كونسول');
  const [prodPrice, setProdPrice] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodError, setProdError] = useState('');

  // Store Review
  const [reviewStoreId, setReviewStoreId] = useState<string | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');

  const loadMarketplace = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set('q', q.trim());
      if (category !== 'all') qs.set('category', category);
      const res = await apiRequest<{
        stores: BusinessStoreItem[];
        products: StoreProductItem[];
        paymentNotice: string;
      }>(`/api/stores?${qs.toString()}`);
      setStores(res.stores || []);
      setProducts(res.products || []);
      setPaymentNotice(res.paymentNotice || t.storeDisclaimer);
    } catch {
      // ignore offline
    }
  }, [category, q, t.storeDisclaimer]);

  const loadMyStore = useCallback(async () => {
    if (!user || user.accountType !== 'business') return;
    try {
      const res = await apiRequest<{
        store: Record<string, unknown> | null;
        products: Record<string, unknown>[];
      }>('/api/stores/me');
      setMyStore(res.store);
      setMyProducts(res.products || []);
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    loadMarketplace();
    loadMyStore();
  }, [loadMarketplace, loadMyStore]);

  const handleAddProduct = async (e: FormEvent) => {
    e.preventDefault();
    setProdError('');
    try {
      await apiRequest('/api/stores/products', {
        method: 'POST',
        body: JSON.stringify({
          title: prodTitle,
          category: prodCategory,
          priceDisplay: prodPrice,
          description: prodDesc,
          currency: 'USD',
        }),
      });
      setProdTitle('');
      setProdPrice('');
      setProdDesc('');
      await Promise.all([loadMarketplace(), loadMyStore()]);
      setNotice(language === 'ar' ? 'تمت إضافة المنتج إلى متجرك.' : 'Product added.');
    } catch (err) {
      setProdError(err instanceof ApiError ? err.message : t.errGeneric);
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    try {
      await apiRequest(`/api/stores/products/${encodeURIComponent(productId)}`, {
        method: 'DELETE',
      });
      await Promise.all([loadMarketplace(), loadMyStore()]);
    } catch {
      // ignore
    }
  };

  const handleTrackProduct = async (prod: StoreProductItem, kind: 'view' | 'interaction') => {
    try {
      await apiRequest(`/api/stores/products/${encodeURIComponent(prod.id)}/track`, {
        method: 'POST',
        body: JSON.stringify({kind}),
      });
      if (kind === 'interaction') {
        setNotice(
          language === 'ar'
            ? `أرسل طلب صداقة أو رسالة لمتجر @${stores.find((s) => s.id === prod.storeId)?.ownerUsername || 'store'} للتنسيق الآمن.`
            : `Contact @${stores.find((s) => s.id === prod.storeId)?.ownerUsername || 'store'} via FICG Friends.`
        );
      }
      loadMarketplace();
    } catch {
      // ignore
    }
  };

  const handleReportStoreItem = async (targetType: 'store' | 'product', targetId: string) => {
    if (!user) {
      onNavigateTab('profile');
      return;
    }
    try {
      await apiRequest('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          targetType,
          targetId,
          reason: 'بلاغ احتيال أو منتج مخالف لشروط المتجر',
        }),
      });
      setNotice(language === 'ar' ? 'تم إرسال البلاغ للمراجعة.' : 'Report submitted.');
    } catch {
      // ignore
    }
  };

  const handleSubmitReview = async (e: FormEvent) => {
    e.preventDefault();
    if (!reviewStoreId || !user) return;
    try {
      await apiRequest(`/api/stores/${encodeURIComponent(reviewStoreId)}/reviews`, {
        method: 'POST',
        body: JSON.stringify({rating: reviewRating, comment: reviewComment}),
      });
      setReviewStoreId(null);
      setReviewComment('');
      loadMarketplace();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : t.errGeneric);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
      <div className="rounded-2xl border border-[#9333EA]/30 bg-white dark:bg-[#090612] p-5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="h-6 w-6 text-[#EC4899]" />
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              {t.marketplaceTitle}
            </h1>
          </div>
          {!user || user.accountType !== 'business' ? (
            <button
              type="button"
              onClick={() => onNavigateTab('profile')}
              className="rounded-lg border border-[#9333EA]/40 px-3 py-1.5 text-xs font-semibold text-[#A855F7] cursor-pointer"
            >
              {t.accountTypeBusiness}
            </button>
          ) : null}
        </div>
        <p className="text-xs text-slate-500 dark:text-[#9CA3AF]">
          {paymentNotice || t.storeDisclaimer}
        </p>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-600 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {/* Business Account Owner Store Console */}
      {user?.accountType === 'business' && (
        <div className="rounded-2xl border border-emerald-500/35 bg-white dark:bg-[#090612] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Store className="h-4 w-4 text-emerald-500" />
              <span>{String(myStore?.store_name || t.accountTypeBusiness)}</span>
            </h2>
            <span className="text-xs text-slate-500 dark:text-[#9CA3AF]">
              {myProducts.length} منتج
            </span>
          </div>

          <form onSubmit={handleAddProduct} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              type="text"
              value={prodTitle}
              onChange={(e) => setProdTitle(e.target.value)}
              placeholder="اسم المنتج (مثال: يد PS5 DualSense)"
              className="rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
            <select
              value={prodCategory}
              onChange={(e) => setProdCategory(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-3 py-2 text-xs text-slate-900 dark:text-white"
            >
              <option value="أجهزة كونسول">أجهزة كونسول</option>
              <option value="إكسسوارات">إكسسوارات</option>
              <option value="أقراص ألعاب">أقراص ألعاب</option>
              <option value="شاشات وعتاد PC">شاشات وعتاد PC</option>
            </select>
            <input
              type="text"
              value={prodPrice}
              onChange={(e) => setProdPrice(e.target.value)}
              placeholder="السعر (مثال: 65 USD)"
              className="rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-gradient-to-r from-[#7C3AED] to-[#EC4899] px-4 py-2 text-xs font-bold text-white cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>إضافة منتج</span>
            </button>
            <input
              type="text"
              value={prodDesc}
              onChange={(e) => setProdDesc(e.target.value)}
              placeholder="وصف المنتج (يُمنع بيع الحسابات أو أدوات الغش)..."
              className="sm:col-span-4 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
          </form>
          {prodError && <p className="text-xs text-[#F43F5E]">{prodError}</p>}
        </div>
      )}

      {/* Search & Category Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A855F7]" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t.searchEverywherePlaceholder}
            className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#090612] py-2 ps-9 pe-3 text-xs text-slate-900 dark:text-white"
          />
        </div>
        {['all', 'أجهزة كونسول', 'إكسسوارات', 'أقراص ألعاب', 'شاشات وعتاد PC'].map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`rounded-xl px-3 py-2 text-xs font-semibold cursor-pointer ${
              category === cat
                ? 'bg-[#7C3AED] text-white'
                : 'border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612] text-slate-600 dark:text-[#D1D5DB]'
            }`}
          >
            {cat === 'all' ? t.allGames : cat}
          </button>
        ))}
      </div>

      {/* Verified Business Stores Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {stores.map((store) => (
          <div
            key={store.id}
            className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612] p-4 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Store className="h-4 w-4 text-[#A855F7] shrink-0" />
                <span className="font-bold text-sm text-slate-900 dark:text-white truncate">
                  {store.storeName}
                </span>
                {store.isTrustedVerified && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-500">
                    <BadgeCheck className="h-3 w-3" />
                    {t.trustedStoreBadge}
                  </span>
                )}
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#F59E0B]">
                <Star className="h-3.5 w-3.5 fill-current" />
                {store.ratingAvg.toFixed(1)}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-[#9CA3AF] line-clamp-2">
              {store.description}
            </p>
            <div className="flex items-center justify-between pt-1 text-[11px]">
              <span className="text-slate-500">@{store.ownerUsername} · {store.countryCode}</span>
              <div className="flex items-center gap-2">
                {user && user.id !== store.ownerId && (
                  <button
                    type="button"
                    onClick={() => setReviewStoreId(store.id)}
                    className="text-[#A855F7] font-semibold hover:underline cursor-pointer"
                  >
                    تقييم
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleReportStoreItem('store', store.id)}
                  className="text-slate-400 hover:text-[#F43F5E] cursor-pointer"
                  title={t.reportWord}
                >
                  <Flag className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {reviewStoreId && (
        <form
          onSubmit={handleSubmitReview}
          className="rounded-xl border border-[#A855F7]/40 bg-white dark:bg-[#090612] p-4 flex flex-wrap items-center gap-3"
        >
          <select
            value={reviewRating}
            onChange={(e) => setReviewRating(Number(e.target.value))}
            className="rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-3 py-1.5 text-xs text-slate-900 dark:text-white"
          >
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>{n} ★</option>
            ))}
          </select>
          <input
            type="text"
            value={reviewComment}
            onChange={(e) => setReviewComment(e.target.value)}
            placeholder="تعليقك على تجربة المتجر..."
            className="flex-1 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-3 py-1.5 text-xs text-slate-900 dark:text-white"
          />
          <button type="submit" className="rounded-lg bg-[#7C3AED] px-4 py-1.5 text-xs font-bold text-white cursor-pointer">
            إرسال التقييم
          </button>
        </form>
      )}

      {/* Products Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {products.map((prod) => (
          <div
            key={prod.id}
            className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612] p-4 flex flex-col justify-between space-y-3"
          >
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] font-semibold text-[#EC4899]">{prod.category}</span>
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    {prod.title}
                  </h3>
                </div>
                <span className="rounded-lg bg-[#7C3AED]/15 px-2 py-1 text-xs font-bold text-[#7C3AED] dark:text-[#DDD6FE] shrink-0">
                  {prod.priceDisplay}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-[#9CA3AF] line-clamp-2">
                {prod.description}
              </p>
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 dark:border-white/5 pt-2.5 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1">
                <Eye className="h-3.5 w-3.5" />
                {prod.viewsCount}
              </span>
              <div className="flex items-center gap-2">
                {user?.id === prod.ownerId ? (
                  <button
                    type="button"
                    onClick={() => handleDeleteProduct(prod.id)}
                    className="inline-flex items-center gap-1 text-[#F43F5E] font-semibold cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>حذف</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => handleTrackProduct(prod, 'interaction')}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#7C3AED] px-2.5 py-1 font-semibold text-white cursor-pointer"
                    >
                      <MessageCircle className="h-3 w-3" />
                      <span>تواصل آمن</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReportStoreItem('product', prod.id)}
                      className="text-slate-400 hover:text-[#F43F5E] cursor-pointer"
                    >
                      <Flag className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
