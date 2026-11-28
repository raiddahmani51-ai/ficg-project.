import {Bookmark, Check, Copy, Search} from 'lucide-react';
import {useMemo, useState} from 'react';
import {
  CheatCategory,
  HIDDEN_MYSTERIES,
  PlatformType,
  SECRET_CODES,
  SecretCodeItem,
} from '../data/gta6Data';

interface SecretCodesVaultProps {
  savedCodeIds: string[];
  onToggleSaveCode: (id: string) => void;
}

const CODE_CATEGORIES: ('الكل' | CheatCategory)[] = [
  'الكل',
  'القدرات والصحة',
  'الأسلحة والقتال',
  'المركبات',
  'الشرطة والمطاردة',
  'الطقس والبيئة',
];

const PLATFORMS: {id: PlatformType; label: string}[] = [
  {id: 'ps5', label: 'PlayStation 5'},
  {id: 'xbox', label: 'Xbox Series X|S'},
  {id: 'pc', label: 'PC (وحدة الأوامر)'},
  {id: 'phone', label: 'الهاتف داخل اللعبة'},
];

export function SecretCodesVault({
  savedCodeIds,
  onToggleSaveCode,
}: SecretCodesVaultProps) {
  const [platform, setPlatform] = useState<PlatformType>('ps5');
  const [category, setCategory] = useState<'الكل' | CheatCategory>('الكل');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedMysteryId, setSelectedMysteryId] = useState<string>(
    HIDDEN_MYSTERIES[0].id
  );

  const filteredCodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return SECRET_CODES.filter((code) => {
      const matchCat = category === 'الكل' || code.category === category;
      const matchQuery =
        !q ||
        code.name.toLowerCase().includes(q) ||
        code.effect.toLowerCase().includes(q) ||
        code.pc.toLowerCase().includes(q) ||
        code.phone.includes(q);
      return matchCat && matchQuery;
    });
  }, [category, searchQuery]);

  const formatCodeForCopy = (code: SecretCodeItem) => {
    if (platform === 'ps5') return `${code.name} (PS5): ${code.ps5.join(' ')}`;
    if (platform === 'xbox') return `${code.name} (Xbox): ${code.xbox.join(' ')}`;
    if (platform === 'pc') return `${code.name} (PC): ${code.pc}`;
    return `${code.name} (Phone): ${code.phone}`;
  };

  const handleCopy = async (code: SecretCodeItem) => {
    try {
      await navigator.clipboard.writeText(formatCodeForCopy(code));
      setCopiedId(code.id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-16">
      {/* Secret Cheat Codes Section */}
      <section className="space-y-8">
        <div className="border-b border-white/10 pb-6 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2 max-w-2xl">
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#F4F2ED] text-balance">
              موسوعة الأكواد السرية والشفرات
            </h1>
            <p className="text-sm sm:text-base text-[#9CA3AF] leading-relaxed">
              جميع رموز التحكم، كلمات أوامر الحاسب، وأرقام الهاتف السرية لـ GTA 6 مرتبة حسب المنصة، مع توضيح حالة التوافق مع محرك RAGE 9.
            </p>
          </div>

          <div className="relative w-full lg:w-80 shrink-0">
            <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث عن كود سري أو مركبة..."
              aria-label="ابحث في الأكواد السرية"
              className="w-full rounded-lg border border-white/15 bg-[#18181D] py-2.5 pr-10 pl-4 text-sm text-[#F4F2ED] placeholder-[#9CA3AF] focus:border-[#F43F5E] focus:outline-none"
            />
          </div>
        </div>

        {/* Platform Switcher + Category Filters */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="tablist"
            aria-label="اختر المنصة"
            className="flex flex-wrap items-center gap-1.5 rounded-lg bg-[#18181D] p-1 border border-white/10"
          >
            {PLATFORMS.map((p) => {
              const active = platform === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setPlatform(p.id)}
                  className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#F43F5E] text-white'
                      : 'text-[#9CA3AF] hover:text-[#F4F2ED]'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-[#18181D] p-1 border border-white/10">
            {CODE_CATEGORIES.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white/15 text-[#F4F2ED]'
                      : 'text-[#9CA3AF] hover:text-[#F4F2ED]'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        {/* Codes List */}
        {filteredCodes.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-[#18181D] p-10 text-center text-sm text-[#9CA3AF]">
            لا توجد أكواد مطابقة لعبارة البحث الحالية.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredCodes.map((code) => {
              const isSaved = savedCodeIds.includes(code.id);
              const isCopied = copiedId === code.id;
              return (
                <div
                  key={code.id}
                  className="flex flex-col justify-between gap-4 rounded-xl border border-white/10 bg-[#18181D] p-5 transition-colors hover:border-white/20"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#9CA3AF]">
                          <span className="font-medium text-[#F59E0B]">
                            {code.category}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{code.status}</span>
                        </div>
                        <h2 className="font-display text-lg font-bold text-[#F4F2ED]">
                          {code.name}
                        </h2>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleSaveCode(code.id)}
                          aria-label={isSaved ? 'إزالة من المحفوظات' : 'حفظ الكود'}
                          className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 transition-colors cursor-pointer ${
                            isSaved
                              ? 'bg-[#F43F5E]/15 text-[#FB7185] border-[#F43F5E]/40'
                              : 'text-[#9CA3AF] hover:bg-white/5 hover:text-white'
                          }`}
                        >
                          <Bookmark className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy(code)}
                          aria-label={`نسخ كود ${code.name}`}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/10 px-3 text-xs font-medium text-[#F4F2ED] hover:bg-white/5 cursor-pointer"
                        >
                          {isCopied ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                              <span>تم النسخ</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>نسخ</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <p className="text-sm text-[#D1D5DB] leading-relaxed">
                      {code.effect}
                    </p>
                  </div>

                  {/* Platform Code Display */}
                  <div className="border-t border-white/10 pt-4 space-y-2">
                    {(platform === 'ps5' || platform === 'xbox') && (
                      <div
                        className="flex flex-wrap items-center gap-1.5"
                        dir="ltr"
                        aria-label="تسلسل أزرار يد التحكم من اليسار إلى اليمين"
                      >
                        {(platform === 'ps5' ? code.ps5 : code.xbox).map(
                          (btn, idx) => (
                            <kbd
                              key={idx}
                              className="inline-flex min-w-[2rem] h-8 items-center justify-center rounded-md border border-white/15 bg-[#0D0D10] px-2 font-mono text-xs font-semibold text-[#F4F2ED]"
                            >
                              {btn}
                            </kbd>
                          )
                        )}
                      </div>
                    )}

                    {platform === 'pc' && (
                      <div className="flex items-center justify-between rounded-lg bg-[#0D0D10] px-4 py-2.5 border border-white/10">
                        <span className="text-xs text-[#9CA3AF]">
                          أدخل الكود عبر لوحة الأوامر (~):
                        </span>
                        <code
                          className="font-mono text-sm font-semibold text-[#FB7185] tracking-wider"
                          dir="ltr"
                        >
                          {code.pc}
                        </code>
                      </div>
                    )}

                    {platform === 'phone' && (
                      <div className="flex items-center justify-between rounded-lg bg-[#0D0D10] px-4 py-2.5 border border-white/10">
                        <span className="text-xs text-[#9CA3AF]">
                          اتصل بالرقم من هاتف الشخصية:
                        </span>
                        <code
                          className="font-mono text-sm font-semibold text-[#F59E0B] tabular-nums"
                          dir="ltr"
                        >
                          {code.phone}
                        </code>
                      </div>
                    )}

                    {code.note && (
                      <p className="text-xs text-[#9CA3AF]">{code.note}</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Hidden Mysteries & Easter Eggs Section */}
      <section className="space-y-6 border-t border-white/10 pt-12">
        <div className="space-y-2 max-w-2xl">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F4F2ED]">
            الأسرار والألغاز الخفية في ليونيدا
          </h2>
          <p className="text-sm text-[#9CA3AF] leading-relaxed">
            مواقع سرية، إشارات إلى الأجزاء الكلاسيكية، وإحداثيات غامضة تم رصدها عبر التحليلات والاستكشاف الميداني.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {HIDDEN_MYSTERIES.map((mystery) => {
            const isExpanded = selectedMysteryId === mystery.id;
            return (
              <div
                key={mystery.id}
                className="rounded-xl border border-white/10 bg-[#18181D] p-5 space-y-3"
              >
                <div className="flex items-center justify-between gap-2 text-xs text-[#9CA3AF]">
                  <span className="font-medium text-[#FB7185]">
                    {mystery.discoveryType}
                  </span>
                  <span className="font-mono tabular-nums" dir="ltr">
                    {mystery.coordinates}
                  </span>
                </div>

                <h3 className="font-display text-lg font-bold text-[#F4F2ED]">
                  {mystery.title}
                </h3>

                <p className="text-xs text-[#F59E0B]">
                  الموقع: {mystery.region}
                </p>

                <p className="text-sm leading-relaxed text-[#D1D5DB]">
                  {mystery.summary}
                </p>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedMysteryId(isExpanded ? '' : mystery.id)
                    }
                    className="text-xs font-semibold text-[#F4F2ED] hover:text-[#FB7185] transition-colors cursor-pointer"
                  >
                    {isExpanded ? 'إخفاء دليل الوصول ↑' : 'كشف دليل الوصول والسر ↓'}
                  </button>

                  {isExpanded && (
                    <p className="mt-3 border-t border-white/10 pt-3 text-sm leading-relaxed text-[#E5E7EB]">
                      {mystery.clue}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
