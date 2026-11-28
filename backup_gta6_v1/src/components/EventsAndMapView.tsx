import {Compass, MapPin} from 'lucide-react';
import {useState} from 'react';
import {
  LEONIDA_REGIONS,
  TIMELINE_EVENTS,
  TimelinePhase,
} from '../data/gta6Data';
import {MediaFrame} from './MediaFrame';

const PHASES: ('الكل' | TimelinePhase)[] = [
  'الكل',
  'الماضي والأرشيف',
  'الإعلانات الرسمية',
  'تحديثات 2026',
];

export function EventsAndMapView() {
  const [selectedPhase, setSelectedPhase] = useState<'الكل' | TimelinePhase>('الكل');
  const [selectedRegionId, setSelectedRegionId] = useState<string>(LEONIDA_REGIONS[0].id);

  const filteredEvents = TIMELINE_EVENTS.filter(
    (ev) => selectedPhase === 'الكل' || ev.phase === selectedPhase
  );

  const activeRegion =
    LEONIDA_REGIONS.find((r) => r.id === selectedRegionId) ?? LEONIDA_REGIONS[0];

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-16">
      {/* Section 1: Leonida Interactive Atlas */}
      <section className="space-y-8">
        <div className="border-b border-white/10 pb-6 space-y-2 max-w-2xl">
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#F4F2ED] text-balance">
            أطلس ولاية ليونيدا والجدول الزمني للأحداث
          </h1>
          <p className="text-sm sm:text-base text-[#9CA3AF] leading-relaxed">
            استكشف الأقاليم الستة المؤكدة في عالم جي تي اي 6 وتابع السجل الزمني الكامل للأحداث من أول إعلان حتى تحديثات 2026.
          </p>
        </div>

        {/* Region Selector Strip */}
        <div className="flex flex-wrap items-center gap-2">
          {LEONIDA_REGIONS.map((region) => {
            const isSelected = region.id === activeRegion.id;
            return (
              <button
                key={region.id}
                type="button"
                onClick={() => setSelectedRegionId(region.id)}
                className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isSelected
                    ? 'bg-[#F43F5E] text-white'
                    : 'border border-white/10 bg-[#18181D] text-[#D1D5DB] hover:bg-white/5'
                }`}
              >
                {region.nameAr}
              </button>
            );
          })}
        </div>

        {/* Active Region Split Showcase */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-stretch rounded-2xl border border-white/10 bg-[#18181D] overflow-hidden">
          <div className="lg:col-span-6 min-h-[280px]">
            <MediaFrame
              src={activeRegion.image}
              alt={activeRegion.nameAr}
              className="h-full w-full"
              imgClassName="h-full w-full object-cover"
            />
          </div>

          <div className="lg:col-span-6 p-6 sm:p-8 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#9CA3AF]">
                <span className="font-medium text-[#F59E0B]">{activeRegion.biome}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums" dir="ltr">
                  {activeRegion.coordinates}
                </span>
              </div>

              <div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F4F2ED]">
                  {activeRegion.nameAr}
                </h2>
                <p className="mt-1 font-mono text-xs text-[#9CA3AF]" dir="ltr">
                  {activeRegion.nameEn}
                </p>
              </div>

              <p className="text-sm sm:text-base leading-relaxed text-[#D1D5DB]">
                {activeRegion.description}
              </p>

              <div className="pt-2 space-y-2.5">
                <h3 className="text-xs font-semibold text-[#9CA3AF]">
                  أبرز المعالم داخل الإقليم
                </h3>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm text-[#E5E7EB]">
                  {activeRegion.landmarks.map((lm) => (
                    <li key={lm} className="flex items-center gap-2">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-[#F43F5E]" />
                      <span>{lm}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="border-t border-white/10 pt-4 flex items-start gap-2.5 text-xs sm:text-sm text-[#D1D5DB]">
              <Compass className="h-4 w-4 shrink-0 text-[#F59E0B] mt-0.5" />
              <p>
                <span className="font-semibold text-[#F59E0B]">معلومة خفية: </span>
                {activeRegion.secretNote}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Chronological Events Timeline */}
      <section className="space-y-8 border-t border-white/10 pt-12">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="space-y-2">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F4F2ED]">
              الخط الزمني للأحداث والتحديثات
            </h2>
            <p className="text-sm text-[#9CA3AF]">
              توثيق تسلسلي لأهم المحطات منذ تأكيد التطوير في 2022 وحتى أحداث الإطلاق في 2026
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-[#18181D] p-1 border border-white/10">
            {PHASES.map((phase) => {
              const active = selectedPhase === phase;
              return (
                <button
                  key={phase}
                  type="button"
                  onClick={() => setSelectedPhase(phase)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#F43F5E] text-white'
                      : 'text-[#9CA3AF] hover:text-[#F4F2ED]'
                  }`}
                >
                  {phase}
                </button>
              );
            })}
          </div>
        </div>

        <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#18181D]">
          {filteredEvents.map((ev, index) => (
            <div
              key={ev.id}
              className="grid grid-cols-1 gap-4 p-6 md:grid-cols-12 md:items-start"
            >
              <div className="md:col-span-3 space-y-1">
                <div className="font-mono text-xs text-[#F59E0B] tabular-nums">
                  {String(index + 1).padStart(2, '0')}. {ev.dateLabel}
                </div>
                <div className="text-xs text-[#9CA3AF]">{ev.phase}</div>
              </div>

              <div className="md:col-span-9 space-y-2">
                <h3 className="font-display text-lg font-bold text-[#F4F2ED]">
                  {ev.title}
                </h3>
                <p className="text-sm leading-relaxed text-[#D1D5DB]">
                  {ev.description}
                </p>
                <p className="text-xs text-[#9CA3AF]">
                  <span className="text-[#FB7185] font-medium">الأثر: </span>
                  {ev.impact}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
