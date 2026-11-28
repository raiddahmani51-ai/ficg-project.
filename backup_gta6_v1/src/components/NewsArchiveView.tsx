import {Bookmark, Search} from 'lucide-react';
import {useMemo, useState} from 'react';
import {
  CredibilityLevel,
  DOSSIER_ITEMS,
  DossierItem,
  NewsCategory,
} from '../data/gta6Data';
import {MediaFrame} from './MediaFrame';

interface NewsArchiveViewProps {
  onOpenDossier: (item: DossierItem) => void;
  savedDossierIds: string[];
  onToggleSaveDossier: (id: string) => void;
}

const CATEGORIES: ('الكل' | NewsCategory)[] = [
  'الكل',
  'أخبار رسمية',
  'تسريبات تقنية',
  'تحليل الخريطة',
  'الشخصيات والقصة',
];

const CREDIBILITIES: ('الكل' | CredibilityLevel)[] = [
  'الكل',
  'مؤكد رسمياً',
  'تسريب موثوق',
  'قيد التحقق',
];

export function NewsArchiveView({
  onOpenDossier,
  savedDossierIds,
  onToggleSaveDossier,
}: NewsArchiveViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'الكل' | NewsCategory>('الكل');
  const [selectedCredibility, setSelectedCredibility] = useState<'الكل' | CredibilityLevel>('الكل');

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return DOSSIER_ITEMS.filter((item) => {
      const matchCat = selectedCategory === 'الكل' || item.category === selectedCategory;
      const matchCred =
        selectedCredibility === 'الكل' || item.credibility === selectedCredibility;
      const matchQuery =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.keyFacts.some((f) => f.toLowerCase().includes(q));
      return matchCat && matchCred && matchQuery;
    });
  }, [searchQuery, selectedCategory, selectedCredibility]);

  return (
    <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      <div className="border-b border-white/10 pb-6 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-2 max-w-2xl">
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#F4F2ED] text-balance">
            أرشيف الأخبار والتسريبات المحللة
          </h1>
          <p className="text-sm sm:text-base text-[#9CA3AF] leading-relaxed">
            تصنيف دقيق يفصل بين البيانات الرسمية الصادرة عن روكستار وبين التسريبات التقنية الموثقة من نسخ التطوير وتحليلات الخريطة.
          </p>
        </div>

        {/* Search Input */}
        <div className="relative w-full lg:w-80 shrink-0">
          <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث في التسريبات أو الأخبار..."
            aria-label="ابحث في الأخبار والتسريبات"
            className="w-full rounded-lg border border-white/15 bg-[#18181D] py-2.5 pr-10 pl-4 text-sm text-[#F4F2ED] placeholder-[#9CA3AF] focus:border-[#F43F5E] focus:outline-none"
          />
        </div>
      </div>

      {/* Interactive Filter Controls */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div
          role="tablist"
          aria-label="تصنيف الأخبار"
          className="flex flex-wrap items-center gap-1.5 rounded-lg bg-[#18181D] p-1 border border-white/10"
        >
          {CATEGORIES.map((category) => {
            const active = selectedCategory === category;
            return (
              <button
                key={category}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedCategory(category)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#F43F5E] text-white'
                    : 'text-[#9CA3AF] hover:text-[#F4F2ED]'
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-[#18181D] p-1 border border-white/10">
          {CREDIBILITIES.map((cred) => {
            const active = selectedCredibility === cred;
            return (
              <button
                key={cred}
                type="button"
                onClick={() => setSelectedCredibility(cred)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white/15 text-[#F4F2ED]'
                    : 'text-[#9CA3AF] hover:text-[#F4F2ED]'
                }`}
              >
                {cred}
              </button>
            );
          })}
        </div>
      </div>

      {/* Results Count */}
      <div className="text-xs text-[#9CA3AF] tabular-nums">
        عرض {filteredItems.length} من أصل {DOSSIER_ITEMS.length} ملفات موثقة
      </div>

      {/* Archive Grid */}
      {filteredItems.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-[#18181D] p-12 text-center space-y-3">
          <p className="font-display text-lg font-semibold text-[#F4F2ED]">
            لا توجد نتائج مطابقة لبحثك
          </p>
          <p className="text-sm text-[#9CA3AF]">
            جرّب إزالة بعض الفلاتر أو البحث بكلمات مثل "فايس" أو "أسلحة" أو "ليونيدا".
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSelectedCategory('الكل');
              setSelectedCredibility('الكل');
            }}
            className="mt-2 inline-flex items-center rounded-lg bg-[#F43F5E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E11D48] cursor-pointer"
          >
            إعادة تعيين الفلاتر
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filteredItems.map((item) => {
            const isSaved = savedDossierIds.includes(item.id);
            return (
              <article
                key={item.id}
                className="group flex flex-col justify-between overflow-hidden rounded-xl border border-white/10 bg-[#18181D] transition-colors hover:border-white/20"
              >
                <div>
                  <button
                    type="button"
                    onClick={() => onOpenDossier(item)}
                    className="block w-full text-right cursor-pointer"
                  >
                    <MediaFrame
                      src={item.image}
                      alt={item.title}
                      className="aspect-[4/3] w-full"
                      imgClassName="group-hover:scale-[1.03]"
                    />
                  </button>

                  <div className="p-5 space-y-3">
                    {/* Unboxed inline metadata with typographic separators */}
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#9CA3AF]">
                      <span className="font-medium text-[#FB7185]">{item.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.credibility}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.date}</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenDossier(item)}
                      className="block text-right cursor-pointer"
                    >
                      <h2 className="font-display text-lg font-bold leading-snug text-[#F4F2ED] group-hover:text-[#FB7185] transition-colors text-balance">
                        {item.title}
                      </h2>
                    </button>

                    <p className="text-sm leading-relaxed text-[#9CA3AF] line-clamp-3">
                      {item.summary}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-white/10 px-5 py-3.5">
                  <button
                    type="button"
                    onClick={() => onOpenDossier(item)}
                    className="text-xs font-semibold text-[#F4F2ED] hover:text-[#FB7185] transition-colors cursor-pointer"
                  >
                    اقرأ الملف كاملاً ←
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleSaveDossier(item.id)}
                    aria-label={isSaved ? 'إزالة من المحفوظات' : 'حفظ التقرير'}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                      isSaved
                        ? 'text-[#FB7185] bg-[#F43F5E]/10'
                        : 'text-[#9CA3AF] hover:text-[#F4F2ED]'
                    }`}
                  >
                    <Bookmark className="h-3.5 w-3.5" />
                    <span>{isSaved ? 'محفوظ' : 'حفظ'}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
