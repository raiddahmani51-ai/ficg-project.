import {
  Ban,
  BarChart3,
  Bookmark,
  Award,
  Flame,
  Sparkles,
  Building2,
  Camera,
  CheckCircle2,
  Crown,
  Gamepad2,
  Globe,
  Image as ImageIcon,
  KeyRound,
  Lock,
  LogOut,
  Monitor,
  Repeat2,
  Shield,
  ShieldCheck,
  Smartphone,
  Trash2,
  Tv,
  Upload,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {ChangeEvent, FormEvent, useCallback, useEffect, useRef, useState} from 'react';
import {
  getLanguageLabel,
  getTranslations,
  SUPPORTED_LANGUAGES,
  translateErrorCode,
} from '../i18n/translations';
import {ApiError, apiRequest, setMemoryTokens} from '../services/api';
import viceHorizonCover from '../assets/images/hero_vice_sunset_1795272301879.jpg';
import citadelGlowCover from '../assets/images/game_sandbox_citadel_1795906642285.jpg';
import {
  AccountType,
  BlockedUserItem,
  CountryOption,
  LanguageCode,
  PlatformName,
  UserProfile,
  UserSessionItem,
  VipPlan,
  VipStatusResponse,
} from '../types/ficg';
import {AvatarBadge} from './AvatarBadge';
import {UserBadges} from './UserBadges';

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

const PLATFORM_PILL_STYLES: Record<PlatformName, string> = {
  PC: 'bg-emerald-600/90 border-emerald-400/50 text-white shadow-[0_0_12px_rgba(16,185,129,0.35)]',
  Mobile: 'bg-blue-600/90 border-blue-400/50 text-white shadow-[0_0_12px_rgba(59,130,246,0.35)]',
  Xbox: 'bg-green-700/90 border-lime-400/50 text-white shadow-[0_0_12px_rgba(34,197,94,0.35)]',
  PlayStation: 'bg-indigo-600/90 border-indigo-400/50 text-white shadow-[0_0_12px_rgba(99,102,241,0.35)]',
};

const ALLOWED_AVATAR_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_AVATAR_BYTES = 8 * 1024 * 1024;

function readFileAsDataUrl(file: File): Promise<{dataUrl: string; mimeType: string}> {
  return new Promise((resolve, reject) => {
    const rawMime = (file.type || '').toLowerCase().split(';')[0].trim();
    const inferredMime = ALLOWED_AVATAR_MIMES.has(rawMime)
      ? rawMime
      : file.name.toLowerCase().endsWith('.png')
        ? 'image/png'
        : file.name.toLowerCase().endsWith('.webp')
          ? 'image/webp'
          : file.name.toLowerCase().match(/\.(jpg|jpeg)$/)
            ? 'image/jpeg'
            : '';

    if (!ALLOWED_AVATAR_MIMES.has(inferredMime)) {
      reject(new Error('ERR_UNSUPPORTED_IMAGE_FORMAT'));
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      reject(new Error('ERR_IMAGE_TOO_LARGE'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('ERR_INVALID_IMAGE'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        reject(new Error('ERR_INVALID_IMAGE'));
        return;
      }
      // Resize huge images smoothly on canvas while keeping PNG/WebP/JPEG crisp
      const img = new Image();
      img.onload = () => {
        const maxSide = 960;
        if (img.width <= maxSide && img.height <= maxSide && file.size <= 2 * 1024 * 1024) {
          resolve({dataUrl: result, mimeType: inferredMime});
          return;
        }
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({dataUrl: result, mimeType: inferredMime});
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const outMime = inferredMime === 'image/png' ? 'image/png' : 'image/jpeg';
        resolve({dataUrl: canvas.toDataURL(outMime, 0.9), mimeType: outMime});
      };
      img.onerror = () => reject(new Error('ERR_INVALID_IMAGE'));
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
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
  const [accountType, setAccountType] = useState<AccountType>('personal');
  const [storeName, setStoreName] = useState('');
  const [guardianEmail, setGuardianEmail] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [countryCode, setCountryCode] = useState('DZ');
  const [regionState, setRegionState] = useState('');
  const [regLanguage, setRegLanguage] = useState<LanguageCode>(language);
  const [platforms, setPlatforms] = useState<PlatformName[]>(['Mobile', 'PC']);
  const [birthYear, setBirthYear] = useState('');
  const [isMinor, setIsMinor] = useState(false);

  // Active Profile Section Tabs
  const [profileSection, setProfileSection] = useState<
    'edit' | 'requests' | 'studio' | 'vip' | 'security' | 'rewards'
  >('edit');

  // Edit profile state
  const [editDisplayName, setEditDisplayName] = useState(user?.displayName || '');
  const [editCountryCode, setEditCountryCode] = useState(user?.countryCode || 'DZ');
  const [editRegionState, setEditRegionState] = useState(user?.regionState || '');
  const [editPlatforms, setEditPlatforms] = useState<PlatformName[]>(
    user?.platforms || ['Mobile']
  );
  const [editBio, setEditBio] = useState(user?.bio || '');
  const [editIsPrivate, setEditIsPrivate] = useState(Boolean(user?.isPrivate));
  const [editAllowDm, setEditAllowDm] = useState(user?.allowDmFrom || 'friends');
  const [editAllowFriendRequests, setEditAllowFriendRequests] = useState(
    user?.allowFriendRequestsFrom || 'everyone'
  );
  const [editAllowCommentsFrom, setEditAllowCommentsFrom] = useState(
    user?.allowCommentsFrom || 'everyone'
  );
  const [editAllowReposts, setEditAllowReposts] = useState(user?.allowReposts !== false);
  const [editYoutube, setEditYoutube] = useState(user?.socialLinks?.youtube || '');
  const [editDiscord, setEditDiscord] = useState(user?.socialLinks?.discord || '');

  // Follow Requests, Creator Studio, Security Sessions
  const [followRequests, setFollowRequests] = useState<
    Array<{requestId: string; userId: string; username: string; displayName: string; avatarColor: string; avatarUrl?: string}>
  >([]);
  const [followers, setFollowers] = useState<
    Array<{id: string; username: string; displayName: string; avatarColor: string; avatarUrl?: string}>
  >([]);
  const [studioData, setStudioData] = useState<{
    totals: {totalViews: number; totalLikes: number; totalComments: number; totalReposts: number; videosCount: number; postsCount: number};
    drafts: Array<{id: string; title: string; game_id: string; updated_at: string}>;
  } | null>(null);
  const [savedVideos, setSavedVideos] = useState<Array<{id: string; title: string; game_name: string}>>([]);
  const [savedPosts, setSavedPosts] = useState<Array<{id:string; content:string; media_url?:string; game_name?:string; display_name?:string; username?:string}>>([]);
  const [myReposts, setMyReposts] = useState<Array<{id: string; target_type: string; target_id: string; created_at: string; title?: string; caption?: string; media_url?: string; cover_url?: string; game_name?: string; original_username?: string; original_display_name?: string}>>([]);
  const [gamification, setGamification] = useState<{
    xp: number; level: number; dailyStreak: number; claimedToday: boolean;
    cosmetics: Array<{id: string; kind: string; title: string; minLevel: number; unlocked: boolean; equipped: boolean; previewColor: string; celebrityOnly?: boolean}>;
  } | null>(null);
  const [gamificationNotice, setGamificationNotice] = useState('');
  const [gamificationLoading, setGamificationLoading] = useState(false);
  const [gamificationError, setGamificationError] = useState('');
  const [sessions, setSessions] = useState<UserSessionItem[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState('');
  const [curPwd, setCurPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');

  // VIP Server-Verified State & Safety Blocks
  const [vipPlans, setVipPlans] = useState<VipPlan[]>([]);
  const [vipStatus, setVipStatus] = useState<VipStatusResponse | null>(null);
  const [vipNotice, setVipNotice] = useState('');
  const [blockedUsers, setBlockedUsers] = useState<BlockedUserItem[]>([]);

  // Profile Photo Upload / Camera Capture / Preview Modal State
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [previewDataUrl, setPreviewDataUrl] = useState('');
  const [previewMime, setPreviewMime] = useState('image/jpeg');
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const editSectionRef = useRef<HTMLDivElement | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCameraStream();
    };
  }, [stopCameraStream]);

  useEffect(() => {
    if (!user) {
      setRegLanguage(language);
    }
  }, [language, user]);

  useEffect(() => {
    if (user) {
      setEditDisplayName(user.displayName);
      setEditCountryCode(user.countryCode);
      setEditRegionState(user.regionState);
      setEditPlatforms(user.platforms);
      setEditBio(user.bio);
      setEditIsPrivate(Boolean(user.isPrivate));
      setEditAllowDm(user.allowDmFrom === 'nobody' ? 'nobody' : 'friends');
      setEditAllowFriendRequests(
        user.allowFriendRequestsFrom === 'nobody' ? 'nobody' : 'everyone'
      );
      setEditAllowCommentsFrom(user.allowCommentsFrom || 'everyone');
      setEditAllowReposts(user.allowReposts !== false);
      setEditYoutube(user.socialLinks?.youtube || '');
      setEditDiscord(user.socialLinks?.discord || '');
    }
  }, [user]);

  const loadVipAndSafety = useCallback(async () => {
    try {
      const plansRes = await apiRequest<{plans: VipPlan[]}>('/api/vip/plans');
      setVipPlans(plansRes.plans);
    } catch {
      // ignore offline
    }

    if (!user) {
      setVipStatus(null);
      setBlockedUsers([]);
      return;
    }

    try {
      const [statusRes, blocksRes, reqRes, studioRes, savedRes, savedPostsRes, profRes, sessRes] = await Promise.all([
        apiRequest<VipStatusResponse>('/api/vip/status'),
        apiRequest<{blockedUsers: BlockedUserItem[]}>('/api/blocks'),
        apiRequest<{incomingRequests: typeof followRequests; followers: typeof followers}>('/api/follow-requests').catch(() => ({incomingRequests: [], followers: []})),
        apiRequest<typeof studioData>('/api/creator/studio').catch(() => null),
        apiRequest<{videos: typeof savedVideos}>('/api/saved/videos').catch(() => ({videos: []})),
        apiRequest<{posts: typeof savedPosts}>('/api/saved/posts').catch(() => ({posts: []})),
        apiRequest<{reposts: typeof myReposts}>(`/api/profiles/${encodeURIComponent(user.id)}`).catch(() => ({reposts: []})),
        apiRequest<{sessions: UserSessionItem[]; currentSessionId: string}>('/api/security/sessions').catch(() => ({sessions: [], currentSessionId: ''})),
      ]);
      setVipStatus(statusRes);
      setBlockedUsers(blocksRes.blockedUsers);
      setFollowRequests(reqRes.incomingRequests || []);
      setFollowers(reqRes.followers || []);
      setStudioData(studioRes);
      setSavedVideos(savedRes.videos || []);
      setSavedPosts(savedPostsRes.posts || []);
      setMyReposts(profRes.reposts || []);
      setSessions(sessRes.sessions || []);
      setCurrentSessionId(sessRes.currentSessionId || '');

    } catch {
      // ignore offline
    }
  }, [user]);

  useEffect(() => {
    loadVipAndSafety();
  }, [loadVipAndSafety]);

  useEffect(() => {
    if (profileSection !== 'rewards' || !user || !navigator.onLine) return;
    let active = true;
    setGamificationLoading(true);
    setGamificationError('');
    apiRequest<typeof gamification & Record<string, unknown>>('/api/gamification/overview')
      .then((result) => { if (active) { setGamification(result); setGamificationError(''); } })
      .catch((error) => { if (active) setGamificationError(error instanceof Error ? error.message : 'تعذر تحميل مركز XP'); })
      .finally(() => { if (active) setGamificationLoading(false); });
    return () => { active = false; };
  }, [profileSection, user?.id]);

  useEffect(() => {
    if (!user || !navigator.onLine) { setGamification(null); setGamificationLoading(false); return; }
    let active = true;
    setGamificationLoading(true);
    setGamificationError('');
    apiRequest<typeof gamification & Record<string, unknown>>('/api/gamification/overview')
      .then((result) => { if (active) { setGamification(result); setGamificationError(''); } })
      .catch((error) => { if (active) { setGamification(null); setGamificationError(error instanceof Error ? error.message : 'تعذر تحميل التزيينات'); } })
      .finally(() => { if (active) setGamificationLoading(false); });
    return () => { active = false; };
  }, [user?.id]);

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
            accountType,
            storeName: accountType === 'business' ? storeName.trim() : '',
            parentGuardianEmail: accountType === 'child' ? guardianEmail.trim() : '',
            parentConsentVerified: accountType === 'child' && guardianEmail.trim().length > 4,
            username: cleanUsername,
            displayName: displayName.trim() || cleanUsername,
            email: cleanEmail,
            password,
            countryCode,
            regionState: accountType === 'child' ? '' : regionState,
            language: regLanguage,
            platforms,
            birthYear: birthYear.trim() ? Number(birthYear.trim()) : undefined,
            isMinor: isMinor || accountType === 'child',
          }),
        }
      );

      if (!res.user?.id || !res.token) {
        setMemoryTokens(null, undefined);
        setError(t.errServerSaveFailed);
        return;
      }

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
          isPrivate: editIsPrivate,
          allowCommentsFrom: editAllowCommentsFrom,
          allowReposts: editAllowReposts,
          socialLinks: {
            ...(user?.socialLinks || {}),
            youtube: editYoutube.trim(),
            discord: editDiscord.trim(),
          },
          allowDmFrom: editAllowDm === 'nobody' ? 'nobody' : 'friends',
          allowFriendRequestsFrom:
            editAllowFriendRequests === 'nobody' ? 'nobody' : 'everyone',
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

  const handleRespondFollowRequest = async (id: string, action: 'accept' | 'reject') => {
    try {
      await apiRequest(`/api/follow-requests/${encodeURIComponent(id)}/respond`, {
        method: 'POST',
        body: JSON.stringify({action}),
      });
      await loadVipAndSafety();
    } catch {
      // ignore
    }
  };

  const handleRemoveFollower = async (followerId: string) => {
    try {
      await apiRequest(`/api/followers/${encodeURIComponent(followerId)}`, {method: 'DELETE'});
      await loadVipAndSafety();
    } catch {
      // ignore
    }
  };

  const handleDeleteDraft = async (id: string) => {
    try {
      await apiRequest(`/api/drafts/${encodeURIComponent(id)}`, {method: 'DELETE'});
      await loadVipAndSafety();
    } catch {
      // ignore
    }
  };

  const handleRevokeSession = async (sid: string) => {
    try {
      await apiRequest(`/api/security/sessions/${encodeURIComponent(sid)}/revoke`, {method: 'POST'});
      await loadVipAndSafety();
    } catch {
      // ignore
    }
  };

  const handleRevokeOthers = async () => {
    try {
      await apiRequest('/api/security/sessions/revoke-others', {method: 'POST'});
      await loadVipAndSafety();
    } catch {
      // ignore
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    try {
      const res = await apiRequest<{ok: boolean; token?: string}>('/api/security/password', {
        method: 'POST',
        body: JSON.stringify({currentPassword: curPwd, newPassword: newPwd}),
      });
      if (res.token) {
        setMemoryTokens(res.token, undefined);
      }
      setCurPwd('');
      setNewPwd('');
      setSuccessMsg(language === 'ar' ? 'تم تغيير كلمة المرور وإلغاء الجلسات الأخرى.' : 'Password updated.');
    } catch (err) {
      setError(resolveErrorText(err));
    }
  };

  const handleRequestVipIntent = async (planCode: string) => {
    setVipNotice('');
    try {
      const res = await apiRequest<{
        messageAr: string;
        messageEn: string;
        isVip: boolean;
      }>('/api/vip/intent', {
        method: 'POST',
        body: JSON.stringify({planCode}),
      });
      setVipNotice(language === 'ar' ? res.messageAr : res.messageEn);
      await loadVipAndSafety();
    } catch (err) {
      setVipNotice(resolveErrorText(err));
    }
  };

  const handleUnblockUser = async (targetId: string) => {
    try {
      await apiRequest(`/api/users/${encodeURIComponent(targetId)}/block`, {
        method: 'DELETE',
      });
      setBlockedUsers((prev) => prev.filter((b) => b.id !== targetId));
    } catch {
      // ignore
    }
  };

  const handleLogout = async () => {
    setError('');
    setSuccessMsg('');
    await apiRequest('/api/auth/logout', {method: 'POST'}).catch(() => {});
    setMemoryTokens(null, undefined);
    onUserChange(null);
  };

  const openAvatarModal = () => {
    setAvatarError('');
    setPreviewDataUrl('');
    setShowAvatarModal(true);
  };

  const closeAvatarModal = () => {
    stopCameraStream();
    setShowAvatarModal(false);
    setPreviewDataUrl('');
    setAvatarError('');
  };

  const handleSelectAvatarFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAvatarError('');
    stopCameraStream();
    try {
      const parsed = await readFileAsDataUrl(file);
      setPreviewDataUrl(parsed.dataUrl);
      setPreviewMime(parsed.mimeType);
    } catch (err) {
      const code = err instanceof Error ? err.message : 'ERR_INVALID_IMAGE';
      setAvatarError(translateErrorCode(code, language));
    }
  };

  const handleStartCamera = async () => {
    setAvatarError('');
    setPreviewDataUrl('');
    if (!navigator.mediaDevices?.getUserMedia) {
      cameraInputRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {facingMode: 'user', width: {ideal: 720}, height: {ideal: 720}},
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      window.setTimeout(() => {
        if (videoRef.current && streamRef.current) {
          videoRef.current.srcObject = streamRef.current;
          videoRef.current.play().catch(() => {});
        }
      }, 40);
    } catch {
      setAvatarError(t.cameraPermissionDenied);
    }
  };

  const handleCaptureCameraFrame = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setAvatarError(t.cameraPermissionDenied);
      return;
    }
    const size = Math.min(video.videoWidth, video.videoHeight);
    const sx = Math.max(0, Math.floor((video.videoWidth - size) / 2));
    const sy = Math.max(0, Math.floor((video.videoHeight - size) / 2));
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(720, size);
    canvas.height = Math.min(720, size);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, sx, sy, size, size, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    stopCameraStream();
    setPreviewDataUrl(dataUrl);
    setPreviewMime('image/jpeg');
  };

  const handleSaveAvatar = async () => {
    if (!previewDataUrl || avatarBusy) return;
    setAvatarBusy(true);
    setAvatarError('');
    try {
      const res = await apiRequest<{ok: boolean; avatarUrl: string; user: UserProfile}>(
        '/api/profile/avatar',
        {
          method: 'POST',
          body: JSON.stringify({
            base64: previewDataUrl,
            mimeType: previewMime,
          }),
        }
      );
      if (res.user) {
        onUserChange(res.user);
      }
      setSuccessMsg(t.avatarSavedNotice);
      closeAvatarModal();
    } catch (err) {
      setAvatarError(resolveErrorText(err));
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (avatarBusy) return;
    setAvatarBusy(true);
    setAvatarError('');
    try {
      const res = await apiRequest<{ok: boolean; user: UserProfile}>('/api/profile/avatar', {
        method: 'DELETE',
      });
      if (res.user) {
        onUserChange(res.user);
      }
      setSuccessMsg(t.avatarRemovedNotice);
      closeAvatarModal();
    } catch (err) {
      setAvatarError(resolveErrorText(err));
    } finally {
      setAvatarBusy(false);
    }
  };

  const isServerVip = Boolean(vipStatus?.isVip ?? user?.isVip);

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      {/* Global Appearance & Language Settings Card */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#9333EA]/35 bg-white dark:bg-[#090612] p-6 space-y-4 shadow-[0_0_28px_-14px_rgba(147,51,234,0.4)]">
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
                  ? 'bg-gradient-to-r from-[#7C3AED] to-[#EC4899] text-white'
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
                  ? 'bg-gradient-to-r from-[#7C3AED] to-[#EC4899] text-white'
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
        <section className="rounded-2xl border border-slate-200 dark:border-[#EC4899]/30 bg-white dark:bg-[#090612] p-6 sm:p-8 space-y-6 shadow-[0_0_36px_-14px_rgba(236,72,153,0.35)]">
          <div className="flex items-center gap-2 rounded-lg bg-slate-100 dark:bg-black p-1 w-fit border border-slate-200 dark:border-[#9333EA]/30">
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
                setSuccessMsg('');
              }}
              className={`rounded-md px-4 py-2 text-xs font-semibold cursor-pointer transition-colors ${
                mode === 'register'
                  ? 'bg-gradient-to-r from-[#7C3AED] to-[#EC4899] text-white'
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
                  ? 'bg-gradient-to-r from-[#7C3AED] to-[#EC4899] text-white'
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
                  className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F4F2ED] focus:border-[#EC4899] focus:outline-none"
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
                  className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F4F2ED] focus:border-[#EC4899] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="rounded-lg bg-gradient-to-r from-[#7C3AED] to-[#EC4899] px-6 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
              >
                {loading ? t.loggingIn : t.loginTitle}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-5">
              {/* Account Type Selector: Personal | Business | Child */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                  {language === 'ar' ? 'نوع الحساب' : 'Account Type'}
                </label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {(
                    [
                      {id: 'personal', label: t.accountTypePersonal, icon: UserCheck},
                      {id: 'business', label: t.accountTypeBusiness, icon: Building2},
                      {id: 'child', label: t.accountTypeChild, icon: Shield},
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setAccountType(opt.id);
                          setIsMinor(opt.id === 'child');
                        }}
                        className={`flex items-center gap-2 rounded-xl border p-3 text-xs font-semibold cursor-pointer ${
                          accountType === opt.id
                            ? 'border-[#EC4899] bg-gradient-to-r from-[#7C3AED] to-[#EC4899] text-white'
                            : 'border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] text-slate-700 dark:text-[#D1D5DB]'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {accountType === 'business' && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                    {language === 'ar' ? 'اسم المتجر الرسمي' : 'Store Name'}
                  </label>
                  <input
                    type="text"
                    required
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="CyberGear DZ"
                    className="w-full rounded-lg border border-emerald-500/40 bg-slate-50 dark:bg-[#08060F] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F4F2ED]"
                  />
                </div>
              )}

              {accountType === 'child' && (
                <div className="space-y-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 p-3">
                  <label className="block text-xs font-semibold text-cyan-800 dark:text-cyan-200">
                    {language === 'ar'
                      ? 'بريد ولي الأمر (مطلوب لحماية حسابات الأطفال)'
                      : 'Parent / Guardian Email (Minor Protection)'}
                  </label>
                  <input
                    type="email"
                    required
                    dir="ltr"
                    value={guardianEmail}
                    onChange={(e) => setGuardianEmail(e.target.value)}
                    placeholder="parent@example.com"
                    className="w-full rounded-lg border border-cyan-500/40 bg-white dark:bg-[#08060F] px-3.5 py-2 text-xs text-slate-900 dark:text-[#F4F2ED]"
                  />
                </div>
              )}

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
                    className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F4F2ED] focus:border-[#EC4899] focus:outline-none"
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
                    className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F4F2ED] focus:border-[#EC4899] focus:outline-none"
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
                    className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F4F2ED] focus:border-[#EC4899] focus:outline-none"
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
                    className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F4F2ED] focus:border-[#EC4899] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                    {language === 'ar' ? 'سنة الميلاد (للتحقق من العمر تلقائياً)' : 'Birth Year (Automatic Age Verification)'}
                  </label>
                  <input
                    type="number"
                    required
                    min={1920}
                    max={new Date().getFullYear() - 4}
                    dir="ltr"
                    placeholder="2005"
                    value={birthYear}
                    onChange={(e) => {
                      const v = e.target.value;
                      setBirthYear(v);
                      const yr = Number(v);
                      if (Number.isInteger(yr) && yr >= 1920 && yr <= new Date().getFullYear()) {
                        if (new Date().getFullYear() - yr < 18) {
                          setIsMinor(true);
                        }
                      }
                    }}
                    className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F4F2ED] focus:border-[#EC4899] focus:outline-none"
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
                    className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F4F2ED] focus:border-[#EC4899] focus:outline-none"
                  >
                    {countries.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.flag} {getCountryLabel(c)}
                      </option>
                    ))}
                  </select>
                </div>

                {accountType !== 'child' && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                      {t.regionOptionalLabel}
                    </label>
                    <select
                      value={regionState}
                      onChange={(e) => setRegionState(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F4F2ED] focus:border-[#EC4899] focus:outline-none"
                    >
                      <option value="">{t.noRegionOption}</option>
                      {selectedCountry?.states.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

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
                    className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F4F2ED] focus:border-[#EC4899] focus:outline-none"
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
                            ? 'bg-gradient-to-r from-[#7C3AED] to-[#EC4899] border-[#EC4899] text-white'
                            : 'border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] text-slate-700 dark:text-[#D1D5DB]'
                        }`}
                      >
                        <PlatformIcon platform={p.id} />
                        <span>{p.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {accountType !== 'child' && (
                <label className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-[#9CA3AF] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isMinor}
                    onChange={(e) => setIsMinor(e.target.checked)}
                    className="rounded accent-[#EC4899]"
                  />
                  <span>{t.minorAccountLabel}</span>
                </label>
              )}

              <p className="text-xs text-slate-500 dark:text-[#9CA3AF]">
                <ShieldCheck className="inline h-4 w-4 text-emerald-500 me-1.5" />
                {t.privacyNote}
              </p>

              <button
                type="submit"
                disabled={loading}
                className="rounded-lg bg-gradient-to-r from-[#7C3AED] to-[#EC4899] px-6 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
              >
                {loading ? t.creatingAccount : t.registerTitle}
              </button>
            </form>
          )}
        </section>
      ) : (
        /* Active Player Profile + Centered Neon Card + Profile Photo Manager */
        <div className="space-y-8">
          <section
            style={{background: user.profileTheme?.bgThemeId === 'theme-celebrity-spectrum' ? 'linear-gradient(135deg,rgba(6,182,212,.18),rgba(124,58,237,.18),rgba(236,72,153,.2))' : undefined}}
            className={`rounded-3xl border p-6 sm:p-8 space-y-6 ${user.profileTheme?.bgThemeId === 'theme-obsidian-pro' ? 'bg-[#130F21]' : 'bg-white dark:bg-[#090612]'} ${
              isServerVip
                ? 'border-[#F59E0B]/60 shadow-[0_0_40px_-12px_rgba(245,158,11,0.45)]'
                : 'border-slate-200 dark:border-[#9333EA]/40 shadow-[0_0_42px_-14px_rgba(236,72,153,0.42)]'
            }`}
          >
            {successMsg && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                {successMsg}
              </div>
            )}

            {/* Top Action Row: Quick Bio/Country summary & Logout */}
            <div className="flex items-center justify-between gap-3">
              <div className="text-xs text-slate-500 dark:text-[#C4B5FD]/80">
                {userCountryDisplay}
                {user.regionState ? ` · ${user.regionState}` : ''} · {t.directMessagesLabel}:{' '}
                {user.allowDmFrom === 'nobody' ? t.nobodyLabel : t.friendsOnlyLabel}
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/15 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-[#F4F2ED] hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                <span>{t.logoutBtn}</span>
              </button>
            </div>

            {user.profileTheme?.coverId && <div aria-label={language === 'ar' ? 'غلاف الملف الشخصي' : 'Profile cover'} className="h-24 sm:h-32 -mx-2 rounded-2xl border border-white/10 bg-gradient-to-r from-[#312E81] via-[#7C3AED] to-[#BE185D]" style={{backgroundImage: user.profileTheme.coverId === 'cover-vice-horizon' ? `linear-gradient(90deg,rgba(20,10,45,.25),rgba(20,10,45,.35)),url('${viceHorizonCover}')` : user.profileTheme.coverId === 'cover-citadel-glow' ? `linear-gradient(90deg,rgba(20,10,45,.25),rgba(20,10,45,.35)),url('${citadelGlowCover}')` : undefined, backgroundSize:'cover', backgroundPosition:'center'}} />}

            {/* Centered Neon Profile Showcase (Matching Reference #2) */}
            <div className="flex flex-col items-center text-center space-y-4 pb-6 border-b border-slate-200 dark:border-white/10">
              <div className="relative flex flex-col items-center">
                {isServerVip && (
                  <Crown className="h-6 w-6 text-[#F59E0B] mb-1 drop-shadow-[0_0_10px_rgba(245,158,11,0.75)]" />
                )}
                {user.profileTheme?.badgeId && <span className="mb-1 inline-flex items-center gap-1 rounded-full border border-[#F59E0B]/50 bg-[#F59E0B]/10 px-2.5 py-1 text-[10px] font-bold text-[#D97706]"><Award className="h-3 w-3" />{language === 'ar' ? 'شارة مفعّلة' : 'Equipped badge'}</span>}
                <div className="relative">
                  {user.profileTheme?.frameId && <span aria-hidden="true" className="pointer-events-none absolute -inset-1.5 rounded-full border-[3px] shadow-[0_0_16px_rgba(168,85,247,0.55)]" style={{borderColor: user.profileTheme.frameId === 'frame-cyber-pink' ? '#EC4899' : user.profileTheme.frameId === 'frame-champion-emerald' ? '#10B981' : '#9333EA'}} />}
                  <AvatarBadge
                    displayName={user.displayName}
                    avatarUrl={user.avatarUrl}
                    avatarColor={user.avatarColor}
                    size="2xl"
                    ringState={isServerVip ? 'vip' : 'neon'}
                    onClick={openAvatarModal}
                  />
                  <button
                    type="button"
                    onClick={openAvatarModal}
                    aria-label={t.changePhotoBtn}
                    title={t.changePhotoBtn}
                    className="absolute bottom-0 end-0 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white dark:border-[#090612] bg-gradient-to-r from-[#7C3AED] to-[#EC4899] text-white shadow-[0_0_14px_rgba(236,72,153,0.7)] hover:scale-105 transition-transform cursor-pointer"
                  >
                    <Camera className="h-4 w-4" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={openAvatarModal}
                  className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-[#EC4899] hover:underline cursor-pointer"
                >
                  <Camera className="h-3 w-3" />
                  <span>{t.changePhotoBtn}</span>
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-[#F8FAFC]">
                    {user.displayName}
                  </h1>
                  <UserBadges
                    isVip={isServerVip}
                    isCelebrityVerified={user.isCelebrityVerified}
                    isCreator={Boolean(studioData && (studioData.totals.postsCount > 0 || studioData.totals.videosCount > 0))}
                    accountType={user.accountType}
                    level={user.level}
                    platforms={[]}
                  />
                </div>
                <p className="font-mono text-xs text-slate-500 dark:text-[#9CA3AF]" dir="ltr">
                  @{user.username} · {user.xp || 0} XP · {user.dailyStreak || 0}d
                </p>
                {user.bio && (
                  <p className="max-w-md text-xs text-slate-600 dark:text-[#D1D5DB]">
                    {user.bio}
                  </p>
                )}
              </div>

              {/* Colored Platform Badges Row */}
              <div className="flex flex-wrap items-center justify-center gap-2">
                {user.platforms.map((p) => (
                  <span
                    key={p}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-bold ${
                      PLATFORM_PILL_STYLES[p]
                    }`}
                  >
                    <PlatformIcon platform={p} />
                    <span>{p}</span>
                  </span>
                ))}
              </div>

              {/* Real 3-Column Stats Bar */}
              <div className="grid w-full max-w-md grid-cols-3 gap-3 pt-1">
                <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/70 px-3 py-2.5">
                  <div className="font-display text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {followers.length}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                    {t.followersWord}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/70 px-3 py-2.5">
                  <div className="font-display text-lg font-extrabold text-[#EC4899] tabular-nums">
                    {studioData?.totals.totalLikes ?? 0}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                    {t.likesWord}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/70 px-3 py-2.5">
                  <div className="font-display text-lg font-extrabold text-[#A855F7] tabular-nums">
                    {(studioData?.totals.postsCount ?? 0) + (studioData?.totals.videosCount ?? 0)}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                    {language === 'ar' ? 'منشورات' : 'Posts'}
                  </div>
                </div>
              </div>

              {/* Primary Neon Pink Edit Profile CTA */}
              <button
                type="button"
                onClick={() => {
                  setProfileSection('edit');
                  editSectionRef.current?.scrollIntoView({behavior: 'smooth', block: 'start'});
                }}
                className="w-full max-w-md rounded-2xl bg-gradient-to-r from-[#EC4899] to-[#DB2777] py-3 text-sm font-bold text-white shadow-[0_0_24px_rgba(236,72,153,0.5)] hover:opacity-95 transition-opacity cursor-pointer"
              >
                {t.editProfileCta}
              </button>
            </div>

            {/* Profile Inner Navigation */}
            <div ref={editSectionRef} className="flex flex-wrap gap-2">
              {(
                [
                  {id: 'edit', label: t.saveProfile, icon: Globe},
                  {id: 'requests', label: `${t.followRequestsTitle} (${followRequests.length})`, icon: UserPlus},
                  {id: 'studio', label: t.creatorStudioTitle, icon: BarChart3},
                  {id: 'vip', label: t.vipMembershipTitle, icon: Crown},
                  {id: 'security', label: t.securityCenterTitle, icon: KeyRound},
                  {id: 'rewards', label: language === 'ar' ? 'XP والتزيينات' : 'XP & Style', icon: Award},
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => { setProfileSection(tab.id); if (tab.id === 'rewards' && user) { setGamificationLoading(true); setGamificationError(''); apiRequest<typeof gamification & Record<string, unknown>>('/api/gamification/overview').then((result) => { setGamification(result); setGamificationError(''); }).catch((error) => { setGamificationError(error instanceof Error ? error.message : 'تعذر تحميل مركز XP'); }).finally(() => setGamificationLoading(false)); } }}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                      profileSection === tab.id
                        ? 'bg-gradient-to-r from-[#7C3AED] to-[#EC4899] text-white shadow-[0_0_14px_rgba(236,72,153,0.45)]'
                        : 'border border-slate-200 dark:border-white/15 text-slate-600 dark:text-[#D1D5DB]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <section className="rounded-2xl border border-[#9333EA]/30 bg-gradient-to-br from-[#21113D] via-[#170D2A] to-[#3A1237] p-4 text-white shadow-[0_10px_30px_-18px_rgba(168,85,247,.8)]">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-sm font-extrabold"><Award className="h-4 w-4 text-[#F0ABFC]" />{language === 'ar' ? 'مستوى اللاعب والتزيينات' : 'Player level & cosmetics'}</div>
                  <div className="mt-1 text-[11px] text-white/70">{language === 'ar' ? 'اجمع XP وافتح إطارات وأغلفة وثيمات وشارات.' : 'Earn XP to unlock frames, covers, themes and badges.'}</div>
                </div>
                <button type="button" onClick={() => { setProfileSection('rewards'); if (user) { setGamificationLoading(true); setGamificationError(''); apiRequest<typeof gamification & Record<string, unknown>>('/api/gamification/overview').then((result) => { setGamification(result); setGamificationError(''); }).catch((error) => { setGamificationError(error instanceof Error ? error.message : 'تعذر تحميل مركز XP'); }).finally(() => setGamificationLoading(false)); } }} className="shrink-0 rounded-lg bg-white/15 px-3 py-2 text-[11px] font-bold hover:bg-white/25">{language === 'ar' ? 'افتح المركز' : 'Open hub'}</button>
              </div>
              <div className="mt-4 flex items-center justify-between text-xs"><span>LEVEL {gamification?.level ?? user.level ?? 1}</span><span>{gamification?.xp ?? user.xp ?? 0} XP</span></div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-black/35"><div className="h-full rounded-full bg-gradient-to-r from-[#C4B5FD] to-[#F9A8D4]" style={{width: `${Math.max(0, Math.min(100, (gamification?.xp ?? user.xp ?? 0) % 100))}%`}} /></div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-white/75"><span>{language === 'ar' ? 'سلسلة الدخول' : 'Daily streak'}: 🔥 {gamification?.dailyStreak ?? user.dailyStreak ?? 0}</span><span>{gamificationLoading ? (language === 'ar' ? 'جارٍ التحميل…' : 'Loading…') : gamificationError ? (language === 'ar' ? 'تعذر الاتصال بمركز XP' : 'XP hub unavailable') : `${gamification?.cosmetics?.length ?? 0} ${language === 'ar' ? 'تزيينات' : 'cosmetics'}`}</span></div>
            </section>

            {profileSection === 'edit' && (
              <form onSubmit={handleSaveProfile} className="space-y-4">
                {error && <p className="text-xs text-[#F43F5E]">{error}</p>}

                <div className="space-y-2">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">{language === 'ar' ? 'المنشورات المحفوظة' : 'Saved posts'} ({savedPosts.length})</h3>
                  {savedPosts.map((post) => <div key={post.id} className="rounded-xl border border-slate-200 dark:border-white/10 p-3 text-xs"><div className="font-semibold line-clamp-2">{post.content || (language === 'ar' ? 'منشور بصورة' : 'Image post')}</div><div className="mt-1 text-[10px] text-slate-500">{post.game_name || ''} · @{post.username || ''}</div></div>)}
                  {savedPosts.length === 0 && <p className="text-[11px] text-slate-500">{language === 'ar' ? 'احفظ أي منشور لتجده هنا.' : 'Save any post to find it here.'}</p>}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                      {t.editDisplayNameLabel}
                    </label>
                    <input
                      type="text"
                      value={editDisplayName}
                      onChange={(e) => setEditDisplayName(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] px-3 py-2 text-sm text-slate-900 dark:text-[#F4F2ED]"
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
                      className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] px-3 py-2 text-sm text-slate-900 dark:text-[#F4F2ED]"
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
                      disabled={user.isMinor || user.accountType === 'child'}
                      className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] px-3 py-2 text-sm text-slate-900 dark:text-[#F4F2ED]"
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
                      {t.directMessagesLabel}
                    </label>
                    <select
                      value={editAllowDm}
                      onChange={(e) => setEditAllowDm(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] px-3 py-2 text-sm text-slate-900 dark:text-[#F4F2ED]"
                    >
                      <option value="friends">{t.friendsOnlyLabel}</option>
                      <option value="nobody">{t.nobodyLabel}</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                      {t.friendRequestsPrivacyLabel}
                    </label>
                    <select
                      value={editAllowFriendRequests}
                      onChange={(e) => setEditAllowFriendRequests(e.target.value)}
                      disabled={user.isMinor || user.accountType === 'child'}
                      className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] px-3 py-2 text-sm text-slate-900 dark:text-[#F4F2ED]"
                    >
                      <option value="everyone">{t.everyoneLabel}</option>
                      <option value="nobody">{t.nobodyLabel}</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                      {t.commentsWord}
                    </label>
                    <select
                      value={editAllowCommentsFrom}
                      onChange={(e) => setEditAllowCommentsFrom(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] px-3 py-2 text-sm text-slate-900 dark:text-[#F4F2ED]"
                    >
                      <option value="everyone">{t.everyoneLabel}</option>
                      <option value="friends">{t.friendsOnlyLabel}</option>
                      <option value="nobody">{t.nobodyLabel}</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                      YouTube
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={editYoutube}
                      onChange={(e) => setEditYoutube(e.target.value)}
                      placeholder="https://youtube.com/@..."
                      className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] px-3 py-2 text-xs text-slate-900 dark:text-[#F4F2ED]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-[#D1D5DB]">
                      Discord
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={editDiscord}
                      onChange={(e) => setEditDiscord(e.target.value)}
                      placeholder="username#0000"
                      className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] px-3 py-2 text-xs text-slate-900 dark:text-[#F4F2ED]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-4 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-[#D1D5DB] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editIsPrivate}
                      disabled={user.isMinor || user.accountType === 'child'}
                      onChange={(e) => setEditIsPrivate(e.target.checked)}
                      className="rounded accent-[#A855F7]"
                    />
                    <Lock className="h-3.5 w-3.5 text-[#A855F7]" />
                    <span>{t.privateAccountLabel}</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-[#D1D5DB] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editAllowReposts}
                      onChange={(e) => setEditAllowReposts(e.target.checked)}
                      className="rounded accent-[#EC4899]"
                    />
                    <Repeat2 className="h-3.5 w-3.5 text-[#EC4899]" />
                    <span>{t.repostBtn}</span>
                  </label>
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
                              ? 'bg-gradient-to-r from-[#7C3AED] to-[#EC4899] border-[#EC4899] text-white'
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
                    className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#08060F] p-3 text-sm text-slate-900 dark:text-[#F4F2ED]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="rounded-lg bg-gradient-to-r from-[#7C3AED] to-[#EC4899] px-5 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
                >
                  {loading ? t.savingProfile : t.saveProfile}
                </button>
              </form>
            )}

            {/* Follow Requests & Followers */}
            {profileSection === 'requests' && (
              <div className="space-y-5">
                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {t.followRequestsTitle} ({followRequests.length})
                  </h3>
                  {followRequests.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      {language === 'ar' ? 'لا توجد طلبات متابعة معلّقة.' : 'No pending follow requests.'}
                    </p>
                  ) : (
                    followRequests.map((fr) => (
                      <div
                        key={fr.requestId}
                        className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-white/10 p-3"
                      >
                        <div className="flex items-center gap-2.5">
                          <AvatarBadge
                            displayName={fr.displayName}
                            avatarUrl={fr.avatarUrl}
                            avatarColor={fr.avatarColor}
                            size="sm"
                          />
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            {fr.displayName} <span className="font-mono text-slate-400">@{fr.username}</span>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleRespondFollowRequest(fr.requestId, 'accept')}
                            className="rounded-lg bg-emerald-500 px-3 py-1 text-xs font-bold text-white cursor-pointer"
                          >
                            {t.acceptBtn}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRespondFollowRequest(fr.requestId, 'reject')}
                            className="rounded-lg border border-rose-500/40 px-3 py-1 text-xs font-bold text-rose-500 cursor-pointer"
                          >
                            {t.declineBtn}
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {t.followersWord} ({followers.length})
                  </h3>
                  {followers.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-white/10 p-3"
                    >
                      <div className="flex items-center gap-2.5">
                        <AvatarBadge
                          displayName={f.displayName}
                          avatarUrl={f.avatarUrl}
                          avatarColor={f.avatarColor}
                          size="sm"
                        />
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {f.displayName} (@{f.username})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveFollower(f.id)}
                        className="rounded-lg border border-rose-500/40 px-2.5 py-1 text-[11px] font-semibold text-rose-500 cursor-pointer"
                      >
                        {t.removeFriendBtn}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {profileSection === 'rewards' && (
              <section className="rounded-2xl border border-[#9333EA]/30 bg-white dark:bg-[#090612] p-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2"><Award className="h-5 w-5 text-[#A855F7]" /><h2 className="text-base font-bold">{language === 'ar' ? 'مركز XP والتزيينات' : 'XP & Customization'}</h2></div>
                  <div className="flex items-center gap-2"><button type="button" onClick={async()=>{setGamificationLoading(true);setGamificationError('');try{const fresh=await apiRequest<typeof gamification & Record<string,unknown>>('/api/gamification/overview');setGamification(fresh);}catch(e){setGamificationError(e instanceof Error?e.message:'تعذر تحميل البيانات');}finally{setGamificationLoading(false);}}} className="rounded-lg border border-[#A855F7]/40 px-2.5 py-1 text-[10px] font-bold text-[#A855F7]">{language === 'ar' ? 'تحديث' : 'Refresh'}</button><span className="rounded-full bg-[#A855F7]/15 px-3 py-1 text-xs font-bold text-[#A855F7]">LV {gamification?.level ?? user?.level ?? 1}</span></div>
                </div>
                <div className="rounded-2xl bg-gradient-to-r from-[#4C1D95] to-[#BE185D] p-4 text-white">
                  <div className="flex items-center justify-between text-xs"><span>{language === 'ar' ? 'رصيد الخبرة' : 'Experience'}</span><span>{gamification?.xp ?? user?.xp ?? 0} XP</span></div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-black/25"><div className="h-full rounded-full bg-white" style={{width: `${Math.max(0, Math.min(100, ((gamification?.xp ?? user?.xp ?? 0) % 100)))}%`}} /></div>
                  <div className="mt-2 flex items-center gap-2 text-xs"><Flame className="h-4 w-4" />{language === 'ar' ? 'سلسلة الدخول:' : 'Daily streak:'} {gamification?.dailyStreak ?? user?.dailyStreak ?? 0}</div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={Boolean(gamification?.claimedToday)} onClick={async () => { try { const r = await apiRequest<{dailyStreak:number;xp:number}>('/api/gamification/daily-claim',{method:'POST'}); setGamificationNotice(language === 'ar' ? `ربحت 30 XP! سلسلة ${r.dailyStreak} يوم.` : `+30 XP! ${r.dailyStreak}-day streak.`); const fresh = await apiRequest<typeof gamification & Record<string, unknown>>('/api/gamification/overview'); setGamification(fresh); } catch (e) { setGamificationNotice(e instanceof Error ? e.message : ''); } }} className="rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#EC4899] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{gamification?.claimedToday ? (language === 'ar' ? 'تم استلام مكافأة اليوم' : 'Daily reward claimed') : (language === 'ar' ? 'استلام 30 XP اليوم' : 'Claim 30 XP')}</button>
                  <button type="button" onClick={async () => { const level = gamification?.level ?? user?.level ?? 1; const xp = gamification?.xp ?? user?.xp ?? 0; const streak = gamification?.dailyStreak ?? user?.dailyStreak ?? 0; const text = `FICG • ${user?.displayName} • Level ${level} • ${xp} XP • ${streak} day streak`; try { const canvas = document.createElement('canvas'); canvas.width = 1200; canvas.height = 630; const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Canvas unavailable'); const bg = ctx.createLinearGradient(0,0,1200,630); bg.addColorStop(0,'#24104A'); bg.addColorStop(1,'#9D174D'); ctx.fillStyle = bg; ctx.fillRect(0,0,1200,630); ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.beginPath(); ctx.roundRect(56,56,1088,518,38); ctx.fill(); ctx.fillStyle = '#F9A8D4'; ctx.font = 'bold 42px sans-serif'; ctx.fillText('FACE INTEL COMMUNITY GAMING',100,150); ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 78px sans-serif'; ctx.fillText((user?.displayName || user?.username || 'FICG PLAYER').slice(0,24),100,285); ctx.font = 'bold 48px sans-serif'; ctx.fillText(`LEVEL ${level}  •  ${xp} XP`,100,390); ctx.font = '36px sans-serif'; ctx.fillText(`🔥 ${streak} DAY STREAK`,100,470); ctx.font = '26px sans-serif'; ctx.fillStyle = '#FBCFE8'; ctx.fillText('PLAY • CREATE • CONNECT',100,535); const blob = await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Image export failed')),'image/png')); const file = new File([blob],'ficg-player-card.png',{type:'image/png'}); if (navigator.share && navigator.canShare?.({files:[file]})) await navigator.share({title:'FICG Player Card',text,files:[file]}); else if (navigator.share) await navigator.share({title:'FICG Player Card',text}); else { await navigator.clipboard?.writeText(text); setGamificationNotice(language === 'ar' ? 'تم نسخ بطاقة اللاعب النصية.' : 'Player card details copied.'); } } catch (e) { if (e instanceof Error && e.name !== 'AbortError') setGamificationNotice(e.message); } }} className="rounded-xl border border-[#A855F7]/40 px-4 py-2 text-xs font-bold text-[#A855F7]">{language === 'ar' ? 'مشاركة بطاقة اللاعب' : 'Share player card'}</button>
                </div>
                {gamificationNotice && <p className="text-xs text-emerald-500">{gamificationNotice}</p>}
                {gamificationLoading && <p className="text-xs text-slate-500">{language === 'ar' ? 'جارٍ تحميل مستوى XP والتزيينات…' : 'Loading XP and cosmetics…'}</p>}
                {gamificationError && <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-500">{language === 'ar' ? 'تعذر تحميل التزيينات. تحقق من الاتصال ثم أعد فتح الملف الشخصي.' : `Could not load cosmetics: ${gamificationError}`}</div>}
                <div className="space-y-2"><h3 className="text-sm font-bold">{language === 'ar' ? 'التزيينات المتاحة' : 'Available cosmetics'}</h3>
                  {(gamification?.cosmetics || []).length === 0 && !gamificationLoading ? <p className="rounded-xl border border-dashed border-slate-300 dark:border-white/15 p-4 text-xs text-slate-500">{language === 'ar' ? 'لا توجد تزيينات متاحة حالياً. سيظهر هنا كل إطار وغلاف وثيم وشارة تفتحها بنقاط XP.' : 'No cosmetics are available yet. Frames, covers, themes and badges unlocked with XP will appear here.'}</p> : <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{(gamification?.cosmetics || []).map((item) => <div key={item.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-white/10 p-3"><div className="flex min-w-0 items-center gap-2"><span className="h-8 w-8 shrink-0 rounded-lg border border-white/20" style={{background:item.previewColor.startsWith('#') || item.previewColor.startsWith('linear-gradient(') ? item.previewColor : 'linear-gradient(135deg,#7C3AED,#EC4899)', backgroundImage:item.previewColor.startsWith('/') ? `url("${item.previewColor}")` : undefined, backgroundSize:'cover', backgroundPosition:'center'}}/><div className="min-w-0"><div className="truncate text-xs font-semibold">{item.title}</div><div className="text-[10px] text-slate-500">{item.unlocked ? (language === 'ar' ? 'مفتوح' : 'Unlocked') : item.celebrityOnly ? (language === 'ar' ? 'حصري للمشاهير الموثقين' : 'Verified celebrities only') : (language === 'ar' ? `يفتح في المستوى ${item.minLevel}` : `Unlocks at level ${item.minLevel}`)}</div></div></div><button type="button" disabled={!item.unlocked || item.equipped} onClick={async()=>{try{const equipped=await apiRequest<{profileTheme:UserProfile['profileTheme']}>('/api/cosmetics/equip',{method:'POST',body:JSON.stringify({cosmeticId:item.id})});if(user)onUserChange({...user,profileTheme:equipped.profileTheme});const fresh=await apiRequest<typeof gamification & Record<string,unknown>>('/api/gamification/overview');setGamification(fresh);setGamificationNotice(language==='ar'?'تم تفعيل التزيين.':'Cosmetic equipped.');}catch(e){setGamificationNotice(e instanceof Error?e.message:'');}}} className="shrink-0 rounded-lg border border-[#A855F7]/40 px-2.5 py-1.5 text-[10px] font-bold text-[#A855F7] disabled:opacity-40">{item.equipped ? (language === 'ar' ? 'مفعّل' : 'Equipped') : item.unlocked ? (language === 'ar' ? 'تفعيل' : 'Equip') : (language === 'ar' ? 'مقفل' : 'Locked')}</button></div>)}</div>}
                </div>
              </section>
            )}

            {/* Creator Studio, Drafts, Saved & Reposts */}
            {profileSection === 'studio' && (
              <div className="space-y-5">
                {studioData && (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-slate-200 dark:border-white/10 p-3 text-center">
                      <div className="font-mono text-lg font-bold text-[#A855F7]">
                        {studioData.totals.totalViews}
                      </div>
                      <div className="text-[11px] text-slate-500">{t.storyViewsLabel}</div>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-white/10 p-3 text-center">
                      <div className="font-mono text-lg font-bold text-[#EC4899]">
                        {studioData.totals.totalLikes}
                      </div>
                      <div className="text-[11px] text-slate-500">{t.likesWord}</div>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-white/10 p-3 text-center">
                      <div className="font-mono text-lg font-bold text-[#38BDF8]">
                        {studioData.totals.totalComments}
                      </div>
                      <div className="text-[11px] text-slate-500">{t.commentsWord}</div>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-white/10 p-3 text-center">
                      <div className="font-mono text-lg font-bold text-[#F59E0B]">
                        {studioData.totals.totalReposts}
                      </div>
                      <div className="text-[11px] text-slate-500">{t.repostBtn}</div>
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    {language === 'ar' ? 'المسودات المحفوظة' : 'Saved Drafts'} ({studioData?.drafts.length || 0})
                  </h3>
                  {(studioData?.drafts || []).map((d) => (
                    <div
                      key={d.id}
                      className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-white/10 p-3 text-xs"
                    >
                      <span>
                        {d.title} · {d.game_id}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteDraft(d.id)}
                        className="text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                      {t.savedBtn} ({savedVideos.length})
                    </h3>
                    {savedVideos.map((v) => (
                      <div
                        key={v.id}
                        className="rounded-xl border border-slate-200 dark:border-white/10 p-2.5 text-xs"
                      >
                        {v.title} · {v.game_name}
                      </div>
                    ))}
                  </div>
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                      {t.repostBtn} ({myReposts.length})
                    </h3>
                    {myReposts.map((r) => (
                      <div
                        key={r.id}
                        className="rounded-xl border border-slate-200 dark:border-white/10 p-3 text-xs space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#EC4899]">
                            {r.target_type === 'video'
                              ? (language === 'ar' ? 'فيديو مُعاد نشره' : 'Reposted video')
                              : (language === 'ar' ? 'منشور مُعاد نشره' : 'Reposted post')}
                          </span>
                          <span className="text-[10px] text-slate-500">{r.game_name || ''}</span>
                        </div>
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {r.title || (language === 'ar' ? 'محتوى بدون عنوان' : 'Untitled content')}
                        </div>
                        {r.caption && (
                          <p className="text-slate-600 dark:text-slate-300 line-clamp-2">{r.caption}</p>
                        )}
                        {(r.original_display_name || r.original_username) && (
                          <div className="text-[10px] text-slate-500">
                            {language === 'ar' ? 'بواسطة' : 'By'} {r.original_display_name || `@${r.original_username}`}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Subscription-Ready Server-Verified VIP Membership Section */}
          {profileSection === 'vip' && (
            <section className="rounded-2xl border border-[#F59E0B]/40 bg-white dark:bg-[#090612] p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Crown className="h-5 w-5 text-[#F59E0B]" />
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-[#F4F2ED]">
                    {t.vipMembershipTitle}
                  </h2>
                </div>

                {isServerVip ? (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-500">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>{t.vipVerifiedActive}</span>
                  </span>
                ) : (
                  <span className="text-xs font-medium text-[#F59E0B]">
                    {t.vipPendingNotice}
                  </span>
                )}
              </div>

              <div className="rounded-xl border border-[#38BDF8]/35 bg-[#38BDF8]/10 px-4 py-2.5 text-xs text-sky-800 dark:text-sky-200">
                {t.vipBadgeNote}
              </div>

              {vipNotice && (
                <div className="rounded-xl border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-4 py-3 text-xs text-slate-800 dark:text-[#FDE68A]">
                  {vipNotice}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {vipPlans.map((plan) => (
                  <div
                    key={plan.code}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#08060F] p-4 space-y-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h3 className="font-display text-base font-bold text-slate-900 dark:text-[#F4F2ED]">
                          {language === 'ar' ? plan.nameAr : plan.nameEn}
                        </h3>
                        <span className="font-mono text-sm font-bold text-[#F59E0B]">
                          ${plan.priceUsd}
                        </span>
                      </div>
                      <ul className="space-y-1.5 text-xs text-slate-600 dark:text-[#9CA3AF]">
                        {(language === 'ar' ? plan.benefitsAr : plan.benefitsEn).map((b, i) => (
                          <li key={i}>• {b}</li>
                        ))}
                      </ul>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRequestVipIntent(plan.code)}
                      className="min-h-[40px] w-full rounded-lg border border-[#F59E0B]/50 bg-[#F59E0B]/15 px-4 py-2 text-xs font-semibold text-[#D97706] dark:text-[#FBBF24] hover:bg-[#F59E0B]/25 cursor-pointer"
                    >
                      {t.requestVipBtn}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Security Center, Sessions & Blocked Users */}
          {profileSection === 'security' && (
            <div className="space-y-6">
              <section className="rounded-2xl border border-slate-200 dark:border-[#9333EA]/30 bg-white dark:bg-[#090612] p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-[#A855F7]" />
                    <span>{t.securityCenterTitle}</span>
                  </h2>
                  <button
                    type="button"
                    onClick={handleRevokeOthers}
                    className="rounded-lg border border-rose-500/40 px-3 py-1.5 text-xs font-semibold text-rose-500 cursor-pointer"
                  >
                    {language === 'ar' ? 'تسجيل الخروج من الجلسات الأخرى' : 'Revoke Other Sessions'}
                  </button>
                </div>

                <div className="space-y-2">
                  {sessions.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-white/10 px-3 py-2 text-xs"
                    >
                      <div>
                        <div className="font-bold text-slate-900 dark:text-white">
                          {s.device_label} {s.id === currentSessionId ? '(Current)' : ''}
                        </div>
                        <div className="text-[11px] text-slate-500">{s.last_seen_at.slice(0, 16)}</div>
                      </div>
                      {s.id !== currentSessionId && (
                        <button
                          type="button"
                          onClick={() => handleRevokeSession(s.id)}
                          className="text-rose-500 font-semibold cursor-pointer"
                        >
                          {t.closeLabel}
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <form onSubmit={handleChangePassword} className="grid grid-cols-1 gap-2 sm:grid-cols-3 pt-2">
                  <input
                    type="password"
                    required
                    value={curPwd}
                    onChange={(e) => setCurPwd(e.target.value)}
                    placeholder={language === 'ar' ? 'كلمة المرور الحالية' : 'Current password'}
                    className="rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPwd}
                    onChange={(e) => setNewPwd(e.target.value)}
                    placeholder={language === 'ar' ? 'كلمة المرور الجديدة' : 'New password'}
                    className="rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-[#9333EA] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                  >
                    {language === 'ar' ? 'تحديث كلمة المرور' : 'Update Password'}
                  </button>
                </form>
              </section>

              <section className="rounded-2xl border border-slate-200 dark:border-[#9333EA]/30 bg-white dark:bg-[#090612] p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <Ban className="h-5 w-5 text-[#F43F5E]" />
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-[#F4F2ED]">
                    {t.blockedUsersTitle} ({blockedUsers.length})
                  </h2>
                </div>

                {blockedUsers.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-[#9CA3AF]">
                    {language === 'ar' ? 'لا يوجد مستخدمون محظورون حالياً.' : 'No blocked users.'}
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-white/10">
                    {blockedUsers.map((b) => (
                      <div
                        key={b.id}
                        className="flex items-center justify-between gap-3 py-2.5"
                      >
                        <div className="flex items-center gap-2.5">
                          <AvatarBadge
                            displayName={b.displayName}
                            avatarUrl={b.avatarUrl}
                            avatarColor={b.avatarColor}
                            size="sm"
                          />
                          <div>
                            <div className="text-xs font-bold text-slate-900 dark:text-[#F4F2ED]">
                              {b.displayName}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 dark:text-[#9CA3AF]">
                              @{b.username}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleUnblockUser(b.id)}
                          className="rounded-lg border border-slate-200 dark:border-white/15 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-[#D1D5DB] hover:border-[#EC4899] cursor-pointer"
                        >
                          {t.unblockWord}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* Profile Photo Picker / Camera Capture / Live Preview Modal */}
          {showAvatarModal && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
              onClick={closeAvatarModal}
            >
              <div
                className="w-full max-w-md rounded-3xl border border-[#9333EA]/50 bg-white dark:bg-[#090612] p-6 space-y-5 shadow-[0_0_48px_-12px_rgba(236,72,153,0.55)]"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3">
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Camera className="h-4 w-4 text-[#EC4899]" />
                    <span>{previewDataUrl ? t.avatarPreviewTitle : t.changePhotoBtn}</span>
                  </h3>
                  <button
                    type="button"
                    onClick={closeAvatarModal}
                    aria-label={t.closeLabel}
                    className="rounded-full p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleSelectAvatarFile}
                  className="hidden"
                />
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="user"
                  onChange={handleSelectAvatarFile}
                  className="hidden"
                />

                {avatarError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-3.5 py-2.5 text-xs text-[#F43F5E]"
                  >
                    {avatarError}
                  </div>
                )}

                {cameraActive ? (
                  <div className="space-y-4">
                    <div className="relative mx-auto aspect-square w-60 overflow-hidden rounded-full border-2 border-[#EC4899] bg-black shadow-[0_0_28px_rgba(236,72,153,0.45)]">
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        className="h-full w-full object-cover scale-x-[-1]"
                      />
                    </div>
                    <div className="flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={handleCaptureCameraFrame}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#EC4899] px-5 py-2.5 text-xs font-bold text-white cursor-pointer"
                      >
                        <Camera className="h-4 w-4" />
                        <span>{t.capturePhotoBtn}</span>
                      </button>
                      <button
                        type="button"
                        onClick={stopCameraStream}
                        className="rounded-xl border border-slate-200 dark:border-white/15 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-[#D1D5DB] cursor-pointer"
                      >
                        {t.cancelPhotoBtn}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-4">
                    <AvatarBadge
                      displayName={user.displayName}
                      avatarUrl={previewDataUrl || user.avatarUrl}
                      avatarColor={user.avatarColor}
                      size="2xl"
                      ringState="neon"
                    />

                    {previewDataUrl ? (
                      <div className="flex flex-wrap items-center justify-center gap-2 w-full">
                        <button
                          type="button"
                          disabled={avatarBusy}
                          onClick={handleSaveAvatar}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#EC4899] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
                        >
                          <Upload className="h-4 w-4" />
                          <span>{avatarBusy ? t.savingProfile : t.savePhotoBtn}</span>
                        </button>
                        <button
                          type="button"
                          disabled={avatarBusy}
                          onClick={() => setPreviewDataUrl('')}
                          className="rounded-xl border border-slate-200 dark:border-white/15 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-[#D1D5DB] cursor-pointer"
                        >
                          {t.cancelPhotoBtn}
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-2.5 w-full">
                        <button
                          type="button"
                          onClick={() => galleryInputRef.current?.click()}
                          className="flex items-center justify-center gap-2 rounded-xl border border-[#9333EA]/45 bg-[#7C3AED]/10 py-2.5 text-xs font-bold text-[#7C3AED] dark:text-[#DDD6FE] hover:bg-[#7C3AED]/20 cursor-pointer"
                        >
                          <ImageIcon className="h-4 w-4" />
                          <span>{t.uploadFromGalleryBtn}</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleStartCamera}
                          className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#EC4899] py-2.5 text-xs font-bold text-white shadow-[0_0_16px_rgba(236,72,153,0.4)] cursor-pointer"
                        >
                          <Camera className="h-4 w-4" />
                          <span>{t.takePhotoCameraBtn}</span>
                        </button>

                        {user.avatarUrl && (
                          <button
                            type="button"
                            disabled={avatarBusy}
                            onClick={handleRemoveAvatar}
                            className="flex items-center justify-center gap-2 rounded-xl border border-[#F43F5E]/40 py-2 text-xs font-semibold text-[#F43F5E] hover:bg-[#F43F5E]/10 disabled:opacity-50 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>{t.removePhotoBtn}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
