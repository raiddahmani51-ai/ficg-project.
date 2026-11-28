import {Bookmark, Menu, X} from 'lucide-react';
import {useState} from 'react';

export type AppSection = 'overview' | 'news' | 'events' | 'codes';

interface NavbarProps {
  activeSection: AppSection;
  onNavigate: (section: AppSection) => void;
  savedCount: number;
  onOpenBookmarks: () => void;
}

const NAV_ITEMS: {id: AppSection; label: string}[] = [
  {id: 'overview', label: 'الرئيسية'},
  {id: 'news', label: 'الأخبار والتسريبات'},
  {id: 'events', label: 'الأحداث والخريطة'},
  {id: 'codes', label: 'الأكواد السرية'},
];

export function Navbar({
  activeSection,
  onNavigate,
  savedCount,
  onOpenBookmarks,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSelect = (section: AppSection) => {
    onNavigate(section);
    setMobileOpen(false);
    window.scrollTo({top: 0, behavior: 'smooth'});
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0D0D10]/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => handleSelect('overview')}
          className="font-display text-lg font-bold tracking-tight text-[#F4F2ED] transition-colors hover:text-[#FB7185] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F43F5E]"
        >
          فايس إنتل 6
        </button>

        {/* Zone 2: 4 Single-line Navigation Links */}
        <nav
          aria-label="التنقل الرئيسي"
          className="hidden md:flex items-center gap-7"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`relative py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F43F5E] ${
                  isActive
                    ? 'text-[#F4F2ED]'
                    : 'text-[#9CA3AF] hover:text-[#F4F2ED]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[17px] h-0.5 bg-[#F43F5E]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action + Mobile Trigger */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenBookmarks}
            className="inline-flex items-center gap-2 rounded-lg bg-[#F43F5E] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#E11D48] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FB7185]"
          >
            <Bookmark className="h-3.5 w-3.5" />
            <span>المحفوظات</span>
            {savedCount > 0 && (
              <span className="tabular-nums font-mono text-[11px] opacity-90">
                ({savedCount})
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'إغلاق القائمة' : 'فتح القائمة'}
            aria-expanded={mobileOpen}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 text-[#F4F2ED] hover:bg-white/5 md:hidden cursor-pointer"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown Navigation */}
      {mobileOpen && (
        <div className="border-t border-white/10 bg-[#141418] px-4 py-3 md:hidden">
          <nav className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#F43F5E]/15 text-[#FB7185]'
                      : 'text-[#D1D5DB] hover:bg-white/5'
                  }`}
                >
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      )}
    </header>
  );
}
