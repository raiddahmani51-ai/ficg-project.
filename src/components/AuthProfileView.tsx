import {
  Gamepad2,
  Globe,
  LogOut,
  Monitor,
  ShieldCheck,
  Smartphone,
  Tv,
} from 'lucide-react';
import {FormEvent, useEffect, useState} from 'react';
import {
  getLanguageLabel,
  getTranslations,
  SUPPORTED_LANGUAGES,
  translateErrorCode,
} from '../i18n/translations';
import {ApiError, apiRequest, setMemoryTokens} from '../services/api';
import {
  CountryOption,
  LanguageCode,
  PlatformName,
  UserProfile,
} from '../types/ficg';

interface AuthProfileViewProps {
  user: UserProfile | null;
  onUserChange: (user: UserProfile | null) => void;
  countries: CountryOption[];
  language: LanguageCode;
  onChangeLanguage: (lang: LanguageCode) => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

const ALL_PLATFORMS: {id: PlatformName; label: string}[] = [
  {id: 'PC', label: 'PC'},
  {id: 'Mobile', label: 'Mobile'},
  {id: 'PlayStation', label: 'PlayStation'},
  {id: 'Xbox', label: 'Xbox'},
];

function PlatformIcon({platform}: {platform: PlatformName}) {
  if (platform === 'PC') return <Monitor className="h-3.5 w-3.5" />;
  if (platform === 'Mobile') return <Smartphone className="h-3.5 w-3.5" />;
  if (platform === 'PlayStation') return <Gamepad2 className="h-3.5 w-3.5" />;
  return <Tv className="h-3.5 w-3.5" />;
}

export function AuthProfileView({
  user,
  onUserChange,
  countries,
  language,
  onChangeLanguage,
  theme,
  onToggleTheme,
}: AuthProfileViewProps) {
  const t = getTranslations(language);

  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [countryCode, setCountryCode] = useState('DZ');
  const [regionState, setRegionState] = useState('');
  const [regLanguage, setRegLanguage] = useState<LanguageCode>(language);
  const [platforms, setPlatforms] = useState<PlatformName[]>(['Mobile', 'PC']);
  const [isMinor, setIsMinor] = useState(false);

  // Edit profile state
  const [editDisplayName, setEditDisplayName] = useState(user?.displayName || '');
  const [editCountryCode, setEditCountryCode] = useState(user?.countryCode || 'DZ');
  const [editRegionState, setEditRegionState] = useState(user?.regionState || '');
  const [editPlatforms, setEditPlatforms] = useState<PlatformName[]>(
    user?.platforms || ['Mobile']
  );
  const [editBio, setEditBio] = useState(user?.bio || '');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Keep registration preferred language synced with active UI language while guest
  useEffect(() => {
    if (!user) {
      setRegLanguage(language);
    }
  }, [language, user]);

  // Keep edit fields synced with active authenticated user
  useEffect(() => {
    if (user) {
      setEditDisplayName(user.displayName);
      setEditCountryCode(user.countryCode);
      setEditRegionState(user.regionState);
      setEditPlatforms(user.platforms);
      setEditBio(user.bio);
    }
  }, [user]);

  const activeCountryCode = user ? editCountryCode : countryCode;
  const selectedCountry =
    countries.find((c) => c.code === activeCountryCode) || countries[0];

  const getCountryLabel = (c: CountryOption) =>
    language === 'ar' ? c.nameAr : c.nameEn;

  const userCountryObj = user
    ? countries.find((c) => c.code === user.countryCode)
    : undefined;
  const userCountryDisplay = user
    ? userCountryObj
      ? getCountryLabel(userCountryObj)
      : user.countryName
    : '';

  const togglePlatform = (
    current: PlatformName[],
    setter: (p: PlatformName[]) => void,
    p: PlatformName
  ) => {
    if (current.includes(p)) {
      if (current.length > 1) setter(current.filter((item) => item !== p));
    } else {
      setter([...current, p]);
    }
  };

  const resolveErrorText = (err: unknown): string => {
    if (err instanceof ApiError) {
      return translateErrorCode(err.errorCode || err.message, language);
    }
    if (err instanceof Error) {
      return translateErrorCode(err.message, language);
    }
    return t.errGeneric;
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!identifier.trim() || !password) {
      setError(t.errMissingCredentials);
      return;
    }

    setLoading(true);
    try {
      const res = await apiRequest<{user: UserProfile; token: string}>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({identifier: identifier.trim(), password}),
        }
      );
      if (!res.user || !res.user.id) {
        setMemoryTokens(null, undefined);
        setError(t.errInvalidLogin);
        return;
      }
      setMemoryTokens(res.token, undefined);
      onUserChange(res.user);
      onChangeLanguage(res.user.language);
    } catch (err) {
      setError(resolveErrorText(err));
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const cleanUsername = username.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (
      cleanUsername.length < 3 ||
      cleanUsername.length > 24 ||
      !/^[a-zA-Z0-9_\-.]+$/.test(cleanUsername)
    ) {
      setError(t.errUsernameInvalid);
      return;
    }
    if (!cleanEmail.includes('@') || cleanEmail.length < 5) {
      setError(t.errEmailInvalid);
      return;
    }
    if (password.length < 6) {
      setError(t.errPasswordShort);
      return;
    }

    setLoading(true);
    try {
      const res = await apiRequest<{user: UserProfile; token: string}>(
        '/api/auth/register',
        {
          method: 'POST',
          body: JSON.stringify({
            username: cleanUsername,
            displayName: displayName.trim() || cleanUsername,
            email: cleanEmail,
            password,
            countryCode,
            regionState,
            language: regLanguage,
            platforms,
            isMinor,
          }),
        }
      );

      if (!res.user?.id || !res.token) {
        setMemoryTokens(null, undefined);
        setError(t.errServerSaveFailed);
        return;
      }

      // Store token in memory and verify persistence against /api/auth/me before confirming success
      setMemoryTokens(res.token, undefined);
      const verifyMe = await apiRequest<{user: UserProfile | null}>('/api/auth/me');
      if (!verifyMe.user || verifyMe.user.id !== res.user.id) {
        setMemoryTokens(null, undefined);
        setError(t.errServerSaveFailed);
        return;
      }

      onUserChange(verifyMe.user);
      onChangeLanguage(verifyMe.user.language);
      setSuccessMsg(t.registerSuccessVerified);
    } catch (err) {
      setMemoryTokens(null, undefined);
      setError(resolveErrorText(err));
    } finally {
      setLoading(false);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const res = await apiRequest<{user: UserProfile}>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: editDisplayName || user?.displayName,
          countryCode: editCountryCode,
          regionState: editRegionState,
          language,
          platforms: editPlatforms,
          bio: editBio,
        }),
      });
      if (!res.user?.id) {
        setError(t.errServerSaveFailed);
        return;
      }
      onUserChange(res.user);
      setSuccessMsg(t.profileSavedSuccess);
    } catch (err) {
      setError(resolveErrorText(err));
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    setError('');
    setSuccessMsg('');
    await apiRequest('/api/auth/logout', {method: 'POST'}).catch(() => {});
    setMemoryTokens(null, undefined);
    onUserChange(null);
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      {/* Global Appearance & Language Settings Card */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#8B5CF6]/30 bg-white dark:bg-[#18181D] p-6 space-y-4 shadow-[0_0_25px_-12px_rgba(139,92,246,0.35)]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Globe className="h-5 w-5 text-[#EC4899]" />
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-[#F4F2ED]">
              {t.languageAndThemeTitle}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (theme !== 'dark') onToggleTheme();
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                theme === 'dark'
                  ? 'bg-gradient-to-r from-[#EC4899] to-[#8B5CF6] text-white'
                  : 'border border-slate-200 text-slate-700'
              }`}
            >
              {t.darkMode}
            </button>
            <button
              type="button"
              onClick={() => {
                if (theme !== 'light') onToggleTheme();
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                theme === 'light'
                  ? 'bg-gradient-to-r from-[#EC4899] to-[#8B5CF6] text-white'
                  : 'border border-white/15 text-[#9CA3AF]'
              }`}
            >
              {t.lightMode}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {SUPPORTED_LANGUAGES.map((lang) => (
            <button
              key={lang.code}
              type="button"
              onClick={() => onChangeLanguage(lang.code)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                language === lang.code
                  ? 'bg-[#8B5CF6]/20 border border-[#8B5CF6]/60 text-slate-900 dark:text-white'
                  : 'border border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#9CA3AF] hover:border-[#EC4899]/50'
              }`}
            >
              {getLanguageLabel(lang, language)}
            </button>
          ))}
        </div>
      </section>

      {!user ? (
        /* Auth Form (Login / Register) */
        <section className="rounded-2xl border border-slate-200 dark:border-[#EC4899]/25 bg-white dark:bg-[#18181D] p-6 sm:p-8 space-y-6 shadow-[0_0_32px_-14px_rgba(236,72,153,0.3)]">
          <div className="flex items-center gap-2 rounded-lg bg-slate-100 dark:bg-[#0D0D10] p-1 w-fit border border-slate-200 dark:border-white/10">
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
                setSuccessMsg('');
              }}
              className={`rounded-md px-4 py-2 text-xs font-semibold cursor-pointer transition-colors ${
                mode === 'register'
                  ? 'bg-gradient-to-r from-[#EC4899] to-[#8B5CF6] text-white'
                  : 'text-slate-600 dark:text-[#9CA3AF]'
              }`}
            >
              {t.registerTitle}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
                setSuccessMsg('');
              }}
              className={`rounded-md px-4 py-2 text-xs font-semibold cursor-pointer transition-colors ${
                mode === 'login'
                  ? 'bg-gradient-to-r from-[#EC4899] to-[#8B5CF6] text-white'
                  : 'text-slate-600 dark:text-[#9CA3AF]'
              }`}
            >
              {t.loginTitle}
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-4 py-2.5 text-xs text-[#F43F5E]"
            >
              {error}
            </div>
          )}

          {mode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                  {t.identifierLabel}
                </label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D10] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F4F2ED] focus:border-[#EC4899] focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                  {t.passwordLabel}
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D10] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F4F2ED] focus:border-[#EC4899] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="rounded-lg bg-gradient-to-r from-[#EC4899] to-[#8B5CF6] px-6 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
              >
                {loading ? t.loggingIn : t.loginTitle}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                    {t.usernameLabel}
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    placeholder="Gamer_67"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D10] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F4F2ED] focus:border-[#EC4899] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                    {t.displayNameLabel}
                  </label>
                  <input
                    type="text"
                    placeholder="ProGamerDZ"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D10] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F4F2ED] focus:border-[#EC4899] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                    {t.emailLabel}
                  </label>
                  <input
                    type="email"
                    required
                    dir="ltr"
                    placeholder="player@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D10] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F4F2ED] focus:border-[#EC4899] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                    {t.passwordMinHint}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D10] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F4F2ED] focus:border-[#EC4899] focus:outline-none"
                  />
                </div>

                {/* Country & Optional State */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                    {t.countryLabel}
                  </label>
                  <select
                    value={countryCode}
                    onChange={(e) => {
                      setCountryCode(e.target.value);
                      setRegionState('');
                    }}
                    className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D10] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F4F2ED] focus:border-[#EC4899] focus:outline-none"
                  >
                    {countries.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.flag} {getCountryLabel(c)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                    {t.regionOptionalLabel}
                  </label>
                  <select
                    value={regionState}
                    onChange={(e) => setRegionState(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D10] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F4F2ED] focus:border-[#EC4899] focus:outline-none"
                  >
                    <option value="">{t.noRegionOption}</option>
                    {selectedCountry?.states.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                    {t.preferredLanguageLabel}
                  </label>
                  <select
                    value={regLanguage}
                    onChange={(e) => {
                      const nextLang = e.target.value as LanguageCode;
                      setRegLanguage(nextLang);
                      onChangeLanguage(nextLang);
                    }}
                    className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D10] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F4F2ED] focus:border-[#EC4899] focus:outline-none"
                  >
                    {SUPPORTED_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {getLanguageLabel(l, language)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Multi-platform Selection */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                  {t.platformsLabel}
                </label>
                <div className="flex flex-wrap gap-2">
                  {ALL_PLATFORMS.map((p) => {
                    const selected = platforms.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => togglePlatform(platforms, setPlatforms, p.id)}
                        className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold border cursor-pointer transition-colors ${
                          selected
                            ? 'bg-gradient-to-r from-[#EC4899] to-[#8B5CF6] border-[#EC4899] text-white'
                            : 'border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D10] text-slate-700 dark:text-[#D1D5DB]'
                        }`}
                      >
                        <PlatformIcon platform={p.id} />
                        <span>{p.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-[#9CA3AF] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isMinor}
                  onChange={(e) => setIsMinor(e.target.checked)}
                  className="rounded accent-[#EC4899]"
                />
                <span>{t.minorAccountLabel}</span>
              </label>

              <p className="text-xs text-slate-500 dark:text-[#9CA3AF]">
                <ShieldCheck className="inline h-4 w-4 text-emerald-500 me-1.5" />
                {t.privacyNote}
              </p>

              <button
                type="submit"
                disabled={loading}
                className="rounded-lg bg-gradient-to-r from-[#EC4899] to-[#8B5CF6] px-6 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
              >
                {loading ? t.creatingAccount : t.registerTitle}
              </button>
            </form>
          )}
        </section>
      ) : (
        /* Active Player Profile */
        <section className="rounded-2xl border border-slate-200 dark:border-[#EC4899]/25 bg-white dark:bg-[#18181D] p-6 sm:p-8 space-y-6 shadow-[0_0_32px_-14px_rgba(236,72,153,0.3)]">
          {successMsg && (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-400">
              {successMsg}
            </div>
          )}

          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-white/10 pb-6">
            <div className="flex items-center gap-4">
              <div
                className="flex h-16 w-16 items-center justify-center rounded-full text-xl font-bold text-white ring-2 ring-[#EC4899]/50"
                style={{backgroundColor: user.avatarColor}}
              >
                {user.displayName.slice(0, 2).toUpperCase()}
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-[#F4F2ED]">
                    {user.displayName}
                  </h1>
                  {user.isVip && (
                    <span className="text-xs font-bold text-[#F59E0B]">· VIP</span>
                  )}
                </div>
                <p className="font-mono text-xs text-slate-500 dark:text-[#9CA3AF]" dir="ltr">
                  @{user.username}
                </p>
                <p className="text-xs text-slate-600 dark:text-[#D1D5DB]">
                  {userCountryDisplay}
                  {user.regionState ? ` · ${user.regionState}` : ''} · {t.directMessagesLabel}:{' '}
                  {user.allowDmFrom === 'friends' ? t.friendsOnlyLabel : t.everyoneLabel}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/15 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-[#F4F2ED] hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span>{t.logoutBtn}</span>
            </button>
          </div>

          {/* Platform Badges displayed on Profile */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-500 dark:text-[#9CA3AF]">
              {t.playerPlatformsTitle}
            </div>
            <div className="flex flex-wrap gap-2">
              {user.platforms.map((p) => (
                <span
                  key={p}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#8B5CF6]/40 bg-[#8B5CF6]/10 px-3 py-1.5 text-xs font-semibold text-slate-900 dark:text-[#F4F2ED]"
                >
                  <PlatformIcon platform={p} />
                  <span>{p}</span>
                </span>
              ))}
            </div>
          </div>

          {/* Edit Profile Form */}
          <form onSubmit={handleSaveProfile} className="space-y-4 border-t border-slate-200 dark:border-white/10 pt-5">
            {error && <p className="text-xs text-[#F43F5E]">{error}</p>}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                  {t.editDisplayNameLabel}
                </label>
                <input
                  type="text"
                  value={editDisplayName}
                  onChange={(e) => setEditDisplayName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D10] px-3 py-2 text-sm text-slate-900 dark:text-[#F4F2ED]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                  {t.countryLabel}
                </label>
                <select
                  value={editCountryCode}
                  onChange={(e) => {
                    setEditCountryCode(e.target.value);
                    setEditRegionState('');
                  }}
                  className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D10] px-3 py-2 text-sm text-slate-900 dark:text-[#F4F2ED]"
                >
                  {countries.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.flag} {getCountryLabel(c)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                  {t.regionOptionalLabel}
                </label>
                <select
                  value={editRegionState}
                  onChange={(e) => setEditRegionState(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D10] px-3 py-2 text-sm text-slate-900 dark:text-[#F4F2ED]"
                >
                  <option value="">{t.noRegionOption}</option>
                  {selectedCountry?.states.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                {t.editPlatformsLabel}
              </label>
              <div className="flex flex-wrap gap-2">
                {ALL_PLATFORMS.map((p) => {
                  const selected = editPlatforms.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => togglePlatform(editPlatforms, setEditPlatforms, p.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold border cursor-pointer ${
                        selected
                          ? 'bg-gradient-to-r from-[#EC4899] to-[#8B5CF6] border-[#EC4899] text-white'
                          : 'border-slate-200 dark:border-white/15 text-slate-600 dark:text-[#9CA3AF]'
                      }`}
                    >
                      <PlatformIcon platform={p.id} />
                      <span>{p.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                {t.bioLabel}
              </label>
              <textarea
                rows={2}
                value={editBio}
                onChange={(e) => setEditBio(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D10] p-3 text-sm text-slate-900 dark:text-[#F4F2ED]"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-gradient-to-r from-[#EC4899] to-[#8B5CF6] px-5 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
            >
              {loading ? t.savingProfile : t.saveProfile}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
