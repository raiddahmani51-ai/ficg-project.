import {ArrowLeft, Bookmark, Check, Copy} from 'lucide-react';
import {useState} from 'react';
import {
  DOSSIER_ITEMS,
  DossierItem,
  HERO_MEDIA,
  LEONIDA_REGIONS,
  SECRET_CODES,
  TIMELINE_EVENTS,
} from '../data/gta6Data';
import {MediaFrame} from './MediaFrame';
import {AppSection} from './Navbar';

interface OverviewPageProps {
  onNavigate: (section: AppSection) => void;
  onOpenDossier: (item: DossierItem) => void;
  savedDossierIds: string[];
  onToggleSaveDossier: (id: string) => void;
}

export function OverviewPage({
  onNavigate,
  onOpenDossier,
  savedDossierIds,
  onToggleSaveDossier,
}: OverviewPageProps) {
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);

  const leadStory = DOSSIER_ITEMS[0];
  const secondaryStories = DOSSIER_ITEMS.slice(1, 4);
  const featuredCodes = SECRET_CODES.slice(0, 4);
  const recentEvents = TIMELINE_EVENTS.slice(-3).reverse();

  const handleQuickCopy = async (id: string, name: string, pc: string, phone: string) => {
    try {
      await navigator.clipboard.writeText(`${name} | PC: ${pc} | Phone: ${phone}`);
      setCopiedCodeId(id);
      setTimeout(() => setCopiedCodeId(null), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-16">
      {/* Hero Split */}
      <section className="space-y-8">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6 py-2">
            <div className="text-xs font-medium text-[#F59E0B]">
              أرشيف ليونيدا الشامل · تحديثات 2026
            </div>

            <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold leading-[1.2] text-[#F4F2ED] text-balance">
              كل تسريبات وأخبار جي تي اي 6 والأكواد السرية في ملف واحد
            </h1>

            <p className="text-base leading-relaxed text-[#9CA3AF] max-w-xl">
              منصة عربية متخصصة توثّق الأخبار الرسمية من روكستار، تحلّل التسريبات التقنية لنظام اللعب، تستعرض خريطة ولاية ليونيدا، وتجمع الأكواد السرية والأسرار الخفية لكل المنصات.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('news')}
                className="inline-flex items-center gap-2 rounded-lg bg-[#F43F5E] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#E11D48] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>تصفح الأخبار والتسريبات</span>
                <ArrowLeft className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('codes')}
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#18181D] px-5 py-3 text-sm font-semibold text-[#F4F2ED] transition-colors hover:bg-white/5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>موسوعة الأكواد السرية</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 relative min-h-[300px] lg:min-h-[420px] overflow-hidden rounded-2xl border border-white/10">
            <MediaFrame
              src={HERO_MEDIA.image}
              alt={HERO_MEDIA.caption}
              className="h-full w-full"
              imgClassName="h-full w-full object-cover"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0D0D10]/90 via-[#0D0D10]/20 to-transparent"
            />
            <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6">
              <p className="text-xs sm:text-sm font-medium text-[#F4F2ED]">
                {HERO_MEDIA.caption}
              </p>
            </div>
          </div>
        </div>

        {/* Full-Width 4-Column Quantitative Strip */}
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-white/10 bg-white/10 lg:grid-cols-4">
          <div className="bg-[#141418] p-5 space-y-1">
            <div className="font-mono text-2xl font-bold text-[#F4F2ED] tabular-nums">
              90+
            </div>
            <div className="text-xs text-[#9CA3AF]">
              مقطع تسريب تقني محلل وموثق
            </div>
          </div>
          <div className="bg-[#141418] p-5 space-y-1">
            <div className="font-mono text-2xl font-bold text-[#F4F2ED] tabular-nums">
              {LEONIDA_REGIONS.length}
            </div>
            <div className="text-xs text-[#9CA3AF]">
              أقاليم كبرى في ولاية ليونيدا
            </div>
          </div>
          <div className="bg-[#141418] p-5 space-y-1">
            <div className="font-mono text-2xl font-bold text-[#F4F2ED] tabular-nums">
              {SECRET_CODES.length}
            </div>
            <div className="text-xs text-[#9CA3AF]">
              كود سري لـ PS5 وXbox وPC
            </div>
          </div>
          <div className="bg-[#141418] p-5 space-y-1">
            <div className="font-mono text-2xl font-bold text-[#FB7185] tabular-nums">
              2026
            </div>
            <div className="text-xs text-[#9CA3AF]">
              تغطية مستمرة للإطلاق والأحداث
            </div>
          </div>
        </div>
      </section>

      {/* Tier 1: Lead Story */}
      <section className="space-y-6">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h2 className="font-display text-2xl font-bold text-[#F4F2ED]">
            الملف الرئيسي
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('news')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FB7185] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>كل الأخبار والتسريبات</span>
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
        </div>

        <article className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch rounded-2xl border border-white/10 bg-[#18181D] overflow-hidden">
          <button
            type="button"
            onClick={() => onOpenDossier(leadStory)}
            className="lg:col-span-6 min-h-[260px] text-right cursor-pointer overflow-hidden"
          >
            <MediaFrame
              src={leadStory.image}
              alt={leadStory.title}
              className="h-full w-full"
              imgClassName="h-full w-full object-cover hover:scale-[1.02]"
            />
          </button>

          <div className="lg:col-span-6 p-6 sm:p-8 flex flex-col justify-between space-y-5">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#9CA3AF]">
                <span className="font-medium text-[#FB7185]">{leadStory.category}</span>
                <span aria-hidden="true">·</span>
                <span>{leadStory.credibility}</span>
                <span aria-hidden="true">·</span>
                <span>{leadStory.date}</span>
              </div>

              <button
                type="button"
                onClick={() => onOpenDossier(leadStory)}
                className="block text-right cursor-pointer"
              >
                <h3 className="font-display text-2xl sm:text-3xl font-bold leading-snug text-[#F4F2ED] hover:text-[#FB7185] transition-colors text-balance">
                  {leadStory.title}
                </h3>
              </button>

              <p className="text-sm sm:text-base leading-relaxed text-[#D1D5DB]">
                {leadStory.summary}
              </p>

              <ul className="space-y-2 pt-2 text-xs sm:text-sm text-[#9CA3AF]">
                {leadStory.keyFacts.map((fact, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#F59E0B]" />
                    <span>{fact}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex items-center justify-between border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={() => onOpenDossier(leadStory)}
                className="text-sm font-semibold text-[#F4F2ED] hover:text-[#FB7185] transition-colors cursor-pointer"
              >
                اقرأ التحليل الكامل ←
              </button>
              <button
                type="button"
                onClick={() => onToggleSaveDossier(leadStory.id)}
                className="inline-flex items-center gap-1.5 text-xs text-[#9CA3AF] hover:text-[#F4F2ED] cursor-pointer"
              >
                <Bookmark className="h-4 w-4" />
                <span>
                  {savedDossierIds.includes(leadStory.id) ? 'محفوظ' : 'حفظ'}
                </span>
              </button>
            </div>
          </div>
        </article>

        {/* Tier 2: Secondary Features Grid */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {secondaryStories.map((story) => (
            <article
              key={story.id}
              className="group flex flex-col justify-between overflow-hidden rounded-xl border border-white/10 bg-[#18181D] transition-colors hover:border-white/20"
            >
              <div>
                <button
                  type="button"
                  onClick={() => onOpenDossier(story)}
                  className="block w-full cursor-pointer"
                >
                  <MediaFrame
                    src={story.image}
                    alt={story.title}
                    className="aspect-[4/3] w-full"
                    imgClassName="group-hover:scale-[1.03]"
                  />
                </button>
                <div className="p-5 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#9CA3AF]">
                    <span className="font-medium text-[#FB7185]">
                      {story.category}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{story.credibility}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenDossier(story)}
                    className="block text-right cursor-pointer"
                  >
                    <h3 className="font-display text-base sm:text-lg font-bold leading-snug text-[#F4F2ED] group-hover:text-[#FB7185] transition-colors text-balance">
                      {story.title}
                    </h3>
                  </button>
                  <p className="text-xs sm:text-sm leading-relaxed text-[#9CA3AF] line-clamp-2">
                    {story.summary}
                  </p>
                </div>
              </div>

              <div className="border-t border-white/10 px-5 py-3">
                <button
                  type="button"
                  onClick={() => onOpenDossier(story)}
                  className="text-xs font-semibold text-[#F4F2ED] hover:text-[#FB7185] transition-colors cursor-pointer"
                >
                  فتح الملف ←
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Tier 3: Quick Access to Timeline Events & Secret Codes */}
      <section className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Recent Events Column */}
        <div className="lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <h2 className="font-display text-xl font-bold text-[#F4F2ED]">
              أحدث المحطات والأحداث
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('events')}
              className="text-xs font-semibold text-[#FB7185] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              الخريطة والخط الزمني ←
            </button>
          </div>

          <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#18181D]">
            {recentEvents.map((ev) => (
              <div key={ev.id} className="p-4 space-y-1.5">
                <div className="text-xs font-mono text-[#F59E0B]">
                  {ev.dateLabel} · {ev.phase}
                </div>
                <h3 className="font-display text-sm font-bold text-[#F4F2ED]">
                  {ev.title}
                </h3>
                <p className="text-xs leading-relaxed text-[#9CA3AF]">
                  {ev.description}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Top Secret Codes Quick Vault */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <h2 className="font-display text-xl font-bold text-[#F4F2ED]">
              أشهر الأكواد السرية السريعة
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('codes')}
              className="text-xs font-semibold text-[#FB7185] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              جميع الأكواد والأسرار ←
            </button>
          </div>

          <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#18181D]">
            {featuredCodes.map((code) => (
              <div
                key={code.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="text-xs text-[#9CA3AF]">
                    <span className="text-[#F59E0B]">{code.category}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{code.status}</span>
                  </div>
                  <h3 className="font-display text-sm font-bold text-[#F4F2ED]">
                    {code.name}
                  </h3>
                  <p className="text-xs text-[#9CA3AF]">{code.effect}</p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <code
                    dir="ltr"
                    className="rounded-md border border-white/10 bg-[#0D0D10] px-2.5 py-1.5 font-mono text-xs font-semibold text-[#FB7185]"
                  >
                    {code.pc}
                  </code>
                  <button
                    type="button"
                    onClick={() =>
                      handleQuickCopy(code.id, code.name, code.pc, code.phone)
                    }
                    aria-label={`نسخ ${code.name}`}
                    className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2.5 py-1.5 text-xs text-[#F4F2ED] hover:bg-white/5 cursor-pointer"
                  >
                    {copiedCodeId === code.id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        <span>تم</span>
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
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
