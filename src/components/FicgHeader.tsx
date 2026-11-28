import {Moon, Sun, User} from 'lucide-react';
import {getTranslations} from '../i18n/translations';
import {AppTab, LanguageCode, UserProfile} from '../types/ficg';

interface FicgHeaderProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  language: LanguageCode;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  user: UserProfile | null;
}

export function FicgHeader({
  activeTab,
  onSelectTab,
  language,
  theme,
  onToggleTheme,
  user,
}: FicgHeaderProps) {
  const t = getTranslations(language);

  const navItems: {id: AppTab; label: string}[] = [
    {id: 'home', label: t.navHome},
    {id: 'games', label: t.navGamesCodes},
    {id: 'gta6', label: t.navGta6},
    {id: 'admin', label: t.navAdmin},
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 dark:border-white/10 bg-white/90 dark:bg-[#0D0D10]/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-[#F4F2ED] hover:text-[#EC4899] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          FACE INTEL · FICG
        </button>

        {/* Zone 2: Navigation Links */}
        <nav className="hidden md:flex items-center gap-7">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'text-slate-900 dark:text-[#F4F2ED]'
                    : 'text-slate-500 dark:text-[#9CA3AF] hover:text-slate-900 dark:hover:text-[#F4F2ED]'
                }`}
              >
                {item.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[17px] h-0.5 bg-gradient-to-r from-[#EC4899] to-[#8B5CF6]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Theme Toggle + Primary Account Action */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? t.lightMode : t.darkMode}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-white/15 bg-slate-100 dark:bg-[#18181D] text-slate-700 dark:text-[#F4F2ED] hover:bg-slate-200 dark:hover:bg-white/10 cursor-pointer"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4 text-[#F59E0B]" />
            ) : (
              <Moon className="h-4 w-4 text-slate-700" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('profile')}
            className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-[#EC4899] to-[#8B5CF6] px-3.5 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-95 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <User className="h-3.5 w-3.5" />
            <span className="max-w-[110px] truncate">
              {user ? user.displayName : t.loginTitle}
            </span>
          </button>
        </div>
      </div>

      {/* Mobile Secondary Tab Bar */}
      <div className="flex md:hidden items-center justify-around border-t border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141418] px-2 py-1.5 overflow-x-auto">
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-[#EC4899] text-white'
                  : 'text-slate-600 dark:text-[#9CA3AF]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </header>
  );
}
