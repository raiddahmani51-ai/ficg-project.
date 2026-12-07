import {
  Gamepad2,
  Mic,
  Plus,
  Radio,
  Send,
  Shield,
  ShieldAlert,
  Swords,
  Trophy,
  Users,
  Video,
} from 'lucide-react';
import {FormEvent, useCallback, useEffect, useState} from 'react';
import {getTranslations} from '../i18n/translations';
import {ApiError, apiRequest} from '../services/api';
import {ficgChatSocket} from '../services/chatSocket';
import {AppTab, GameInfo, LanguageCode, UserProfile} from '../types/ficg';
import {AvatarBadge} from './AvatarBadge';

interface CommunityHubViewProps {
  language: LanguageCode;
  user: UserProfile | null;
  games: GameInfo[];
  onNavigateTab: (tab: AppTab) => void;
}

interface GroupRow {
  id: string;
  name: string;
  description: string;
  game_id: string;
  platform: string;
  privacy: string;
  members_count: number;
}

interface ClanRow {
  id: string;
  name: string;
  tag: string;
  emblem_color: string;
  description: string;
  game_id: string;
  points: number;
  members_count: number;
}

interface TournamentRow {
  id: string;
  title: string;
  game_id: string;
  prize_label: string;
  starts_at: string;
  status: string;
}

interface LfgRow {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  avatarColor: string;
  avatarUrl?: string;
  isVip: boolean;
  gameId: string;
  platform: string;
  language: string;
  regionGeneral: string;
  skillLevel: string;
  playStyle: string;
  note: string;
  maxPlayers: number;
}

interface LiveRoomRow {
  id: string;
  host_id: string;
  room_type: 'audio' | 'video';
  title: string;
  game_id: string;
  status: string;
  viewers_count: number;
  username: string;
  display_name: string;
  is_vip: number;
}

interface RoomMessage {
  id: string;
  sender_id: string;
  username?: string;
  display_name?: string;
  content: string;
  created_at: string;
}

export function CommunityHubView({language, user, games, onNavigateTab}: CommunityHubViewProps) {
  const t = getTranslations(language);
  const [subTab, setSubTab] = useState<'groups' | 'clans' | 'tournaments' | 'lfg' | 'live'>('groups');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Community Hub Data
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [myGroupIds, setMyGroupIds] = useState<string[]>([]);
  const [clans, setClans] = useState<ClanRow[]>([]);
  const [tournaments, setTournaments] = useState<TournamentRow[]>([]);
  const [lfgList, setLfgList] = useState<LfgRow[]>([]);

  // Live Rooms
  const [liveRooms, setLiveRooms] = useState<LiveRoomRow[]>([]);
  const [restrictedForMinor, setRestrictedForMinor] = useState(false);
  const [videoStreamReady, setVideoStreamReady] = useState(false);
  const [liveNotice, setLiveNotice] = useState('');
  const [activeRoom, setActiveRoom] = useState<LiveRoomRow | null>(null);
  const [roomMessages, setRoomMessages] = useState<RoomMessage[]>([]);
  const [roomMsgInput, setRoomMsgInput] = useState('');

  // Create forms
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [groupGameId, setGroupGameId] = useState('gta6');
  const [groupPrivacy, setGroupPrivacy] = useState<'public' | 'private'>('public');

  const [clanName, setClanName] = useState('');
  const [clanTag, setClanTag] = useState('');
  const [clanDesc, setClanDesc] = useState('');
  const [clanGameId, setClanGameId] = useState('freefire');

  const [lfgGameId, setLfgGameId] = useState('freefire');
  const [lfgPlatform, setLfgPlatform] = useState('Mobile');
  const [lfgRegion, setLfgRegion] = useState('شمال أفريقيا');
  const [lfgSkill, setLfgSkill] = useState('متوسط');
  const [lfgStyle, setLfgStyle] = useState<'competitive' | 'casual'>('competitive');
  const [lfgNote, setLfgNote] = useState('');

  const [roomTitle, setRoomTitle] = useState('');
  const [roomGameId, setRoomGameId] = useState('gta6');

  const loadHub = useCallback(async () => {
    try {
      const [hubRes, liveRes] = await Promise.all([
        apiRequest<{
          groups: GroupRow[];
          myGroupIds: string[];
          clans: ClanRow[];
          tournaments: TournamentRow[];
          lfg: LfgRow[];
        }>('/api/community-hub'),
        apiRequest<{
          rooms: LiveRoomRow[];
          restrictedForMinor: boolean;
          videoStreamReady: boolean;
          notice?: string;
          videoStreamNotice?: string;
        }>('/api/live/rooms'),
      ]);
      setGroups(hubRes.groups || []);
      setMyGroupIds(hubRes.myGroupIds || []);
      setClans(hubRes.clans || []);
      setTournaments(hubRes.tournaments || []);
      setLfgList(hubRes.lfg || []);
      setLiveRooms(liveRes.rooms || []);
      setRestrictedForMinor(Boolean(liveRes.restrictedForMinor));
      setVideoStreamReady(Boolean(liveRes.videoStreamReady));
      setLiveNotice(liveRes.notice || liveRes.videoStreamNotice || '');
    } catch {
      // ignore offline
    }
  }, []);

  useEffect(() => {
    loadHub();
  }, [loadHub, user?.id]);

  useEffect(() => {
    const unsub = ficgChatSocket.subscribe((ev) => {
      if (ev.type === 'live:message' && activeRoom && ev.roomId === activeRoom.id) {
        setRoomMessages((prev) => {
          if (prev.some((m) => m.id === ev.message.id)) return prev;
          return [...prev, ev.message];
        });
      }
      if (ev.type === 'live:error') {
        setError(ev.error);
      }
    });
    return () => unsub();
  }, [activeRoom]);

  const requireAuthOrRedirect = (): boolean => {
    if (!user) {
      onNavigateTab('profile');
      return false;
    }
    return true;
  };

  const handleCreateGroup = async (e: FormEvent) => {
    e.preventDefault();
    if (!requireAuthOrRedirect()) return;
    setError('');
    setNotice('');
    try {
      await apiRequest('/api/groups', {
        method: 'POST',
        body: JSON.stringify({
          name: groupName,
          description: groupDesc,
          gameId: groupGameId,
          privacy: groupPrivacy,
        }),
      });
      setGroupName('');
      setGroupDesc('');
      setNotice(language === 'ar' ? 'تم إنشاء المجموعة بنجاح.' : 'Group created.');
      await loadHub();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.errGeneric);
    }
  };

  const handleToggleGroupJoin = async (groupId: string) => {
    if (!requireAuthOrRedirect()) return;
    try {
      const res = await apiRequest<{status: string}>(`/api/groups/${encodeURIComponent(groupId)}/join`, {
        method: 'POST',
      });
      setNotice(
        res.status === 'pending'
          ? language === 'ar'
            ? 'تم إرسال طلب الانضمام للمجموعة الخاصة.'
            : 'Join request sent to private group.'
          : res.status === 'active'
            ? language === 'ar'
              ? 'تم الانضمام للمجموعة بنجاح.'
              : 'Joined group.'
            : language === 'ar'
              ? 'غادرت المجموعة.'
              : 'Left group.'
      );
      await loadHub();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.errGeneric);
    }
  };

  const handleCreateClan = async (e: FormEvent) => {
    e.preventDefault();
    if (!requireAuthOrRedirect()) return;
    setError('');
    setNotice('');
    try {
      await apiRequest('/api/clans', {
        method: 'POST',
        body: JSON.stringify({
          name: clanName,
          tag: clanTag,
          description: clanDesc,
          gameId: clanGameId,
        }),
      });
      setClanName('');
      setClanTag('');
      setClanDesc('');
      setNotice(language === 'ar' ? 'تم إنشاء الكلان بنجاح.' : 'Clan created.');
      await loadHub();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.errGeneric);
    }
  };

  const handleJoinClan = async (clanId: string) => {
    if (!requireAuthOrRedirect()) return;
    try {
      const res = await apiRequest<{joined: boolean}>(`/api/clans/${encodeURIComponent(clanId)}/join`, {
        method: 'POST',
      });
      setNotice(
        res.joined
          ? language === 'ar'
            ? 'انضممت إلى الكلان بنجاح.'
            : 'Joined clan.'
          : language === 'ar'
            ? 'تمت مغادرة الكلان.'
            : 'Left clan.'
      );
      await loadHub();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.errGeneric);
    }
  };

  const handleRegisterTournament = async (id: string) => {
    if (!requireAuthOrRedirect()) return;
    setError('');
    try {
      await apiRequest(`/api/tournaments/${encodeURIComponent(id)}/register`, {method: 'POST'});
      setNotice(language === 'ar' ? 'تم تسجيلك في البطولة بنجاح.' : 'Registered for tournament.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.errGeneric);
    }
  };

  const handleCreateLfg = async (e: FormEvent) => {
    e.preventDefault();
    if (!requireAuthOrRedirect()) return;
    setError('');
    try {
      await apiRequest('/api/lfg', {
        method: 'POST',
        body: JSON.stringify({
          gameId: lfgGameId,
          platform: lfgPlatform,
          language,
          regionGeneral: lfgRegion,
          skillLevel: lfgSkill,
          playStyle: lfgStyle,
          note: lfgNote,
          maxPlayers: 4,
        }),
      });
      setLfgNote('');
      setNotice(language === 'ar' ? 'تم نشر طلب البحث عن لاعبين.' : 'LFG post published.');
      await loadHub();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.errGeneric);
    }
  };

  const handleApplyLfg = async (id: string) => {
    if (!requireAuthOrRedirect()) return;
    setError('');
    try {
      await apiRequest(`/api/lfg/${encodeURIComponent(id)}/apply`, {method: 'POST'});
      setNotice(language === 'ar' ? 'تم إرسال طلب الانضمام لصاحب الجلسة.' : 'Applied to squad.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.errGeneric);
    }
  };

  const handleCreateAudioRoom = async (e: FormEvent) => {
    e.preventDefault();
    if (!requireAuthOrRedirect()) return;
    setError('');
    try {
      await apiRequest('/api/live/rooms', {
        method: 'POST',
        body: JSON.stringify({roomType: 'audio', title: roomTitle, gameId: roomGameId}),
      });
      setRoomTitle('');
      setNotice(language === 'ar' ? 'تم فتح الغرفة الصوتية المباشرة.' : 'Audio room started.');
      await loadHub();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.errGeneric);
    }
  };

  const handleJoinRoom = async (room: LiveRoomRow) => {
    if (!requireAuthOrRedirect()) return;
    setError('');
    try {
      const res = await apiRequest<{viewersCount: number; messages: RoomMessage[]}>(
        `/api/live/rooms/${encodeURIComponent(room.id)}/join`,
        {method: 'POST'}
      );
      setActiveRoom({...room, viewers_count: res.viewersCount});
      setRoomMessages(res.messages || []);
      ficgChatSocket.sendRaw({type: 'live:join', roomId: room.id});
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.errGeneric);
    }
  };

  const handleSendRoomMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !activeRoom || !roomMsgInput.trim()) return;
    const text = roomMsgInput.trim();
    setRoomMsgInput('');
    const sentViaWs = ficgChatSocket.sendRaw({
      type: 'live:message',
      roomId: activeRoom.id,
      content: text,
    });
    if (!sentViaWs) {
      try {
        const res = await apiRequest<{id: string; createdAt: string}>(
          `/api/live/rooms/${encodeURIComponent(activeRoom.id)}/messages`,
          {method: 'POST', body: JSON.stringify({content: text})}
        );
        setRoomMessages((prev) => [
          ...prev,
          {
            id: res.id,
            sender_id: user.id,
            username: user.username,
            display_name: user.displayName,
            content: text,
            created_at: res.createdAt,
          },
        ]);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : t.errGeneric);
      }
    }
  };

  const handleEndRoom = async (roomId: string) => {
    try {
      await apiRequest(`/api/live/rooms/${encodeURIComponent(roomId)}/end`, {method: 'POST'});
      setActiveRoom(null);
      await loadHub();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.errGeneric);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-[#F4F2ED] flex items-center gap-2">
          <Users className="h-6 w-6 text-[#A855F7]" />
          <span>{t.navCommunity}</span>
        </h1>
        <div className="flex flex-wrap gap-2">
          {(
            [
              {id: 'groups', label: t.groupsTitle, icon: Users},
              {id: 'clans', label: t.clansTitle, icon: Swords},
              {id: 'tournaments', label: t.tournamentsTitle, icon: Trophy},
              {id: 'lfg', label: t.lfgTitle, icon: Gamepad2},
              {id: 'live', label: t.liveRoomsTitle, icon: Radio},
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                  subTab === item.id
                    ? 'bg-gradient-to-r from-[#7C3AED] to-[#EC4899] text-white'
                    : 'border border-slate-200 dark:border-white/15 bg-white dark:bg-[#090612] text-slate-700 dark:text-[#D1D5DB]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-4 py-2.5 text-xs text-[#F43F5E]">
          {error}
        </div>
      )}

      {/* GROUPS */}
      {subTab === 'groups' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleCreateGroup}
            className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612] p-5 space-y-3 h-fit"
          >
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Plus className="h-4 w-4 text-[#EC4899]" />
              <span>{language === 'ar' ? 'إنشاء مجموعة ألعاب' : 'Create Gaming Group'}</span>
            </h2>
            <input
              type="text"
              required
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder={language === 'ar' ? 'اسم المجموعة' : 'Group name'}
              className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
            <textarea
              rows={2}
              value={groupDesc}
              onChange={(e) => setGroupDesc(e.target.value)}
              placeholder={language === 'ar' ? 'وصف ونشاط المجموعة...' : 'Description...'}
              className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black p-3 text-xs text-slate-900 dark:text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={groupGameId}
                onChange={(e) => setGroupGameId(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-2.5 py-2 text-xs text-slate-900 dark:text-white"
              >
                <option value="all">{t.allGames}</option>
                {games.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              <select
                value={groupPrivacy}
                onChange={(e) => setGroupPrivacy(e.target.value as 'public' | 'private')}
                className="rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-2.5 py-2 text-xs text-slate-900 dark:text-white"
              >
                <option value="public">{t.everyoneLabel}</option>
                <option value="private">{t.privateAccountLabel}</option>
              </select>
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#EC4899] py-2.5 text-xs font-bold text-white cursor-pointer"
            >
              {language === 'ar' ? 'إنشاء المجموعة' : 'Create Group'}
            </button>
          </form>

          <div className="lg:col-span-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {groups.map((grp) => {
              const joined = myGroupIds.includes(grp.id);
              return (
                <div
                  key={grp.id}
                  className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612] p-5 flex flex-col justify-between space-y-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        {grp.name}
                      </h3>
                      <span className="rounded-md bg-[#7C3AED]/15 px-2 py-0.5 text-[10px] font-bold text-[#A855F7]">
                        {grp.privacy === 'private' ? 'Private' : 'Public'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-[#9CA3AF]">{grp.description}</p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-white/10 text-xs">
                    <span className="text-slate-500 dark:text-[#9CA3AF] tabular-nums">
                      {grp.members_count} {t.playersCountWord} · {grp.platform}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleGroupJoin(grp.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                        joined
                          ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                          : 'bg-[#9333EA] text-white'
                      }`}
                    >
                      {joined
                        ? language === 'ar'
                          ? 'منضم ✓'
                          : 'Joined ✓'
                        : language === 'ar'
                          ? 'انضمام'
                          : 'Join'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* CLANS */}
      {subTab === 'clans' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleCreateClan}
            className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612] p-5 space-y-3 h-fit"
          >
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              {language === 'ar' ? 'تأسيس كلان / فريق جديد' : 'Create Clan / Squad'}
            </h2>
            <input
              type="text"
              required
              value={clanName}
              onChange={(e) => setClanName(e.target.value)}
              placeholder={language === 'ar' ? 'اسم الكلان' : 'Clan name'}
              className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
            <input
              type="text"
              required
              maxLength={6}
              dir="ltr"
              value={clanTag}
              onChange={(e) => setClanTag(e.target.value.toUpperCase())}
              placeholder="TAG (2-6 chars e.g. DZPRO)"
              className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
            />
            <select
              value={clanGameId}
              onChange={(e) => setClanGameId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-3 py-2 text-xs text-slate-900 dark:text-white"
            >
              {games.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
            <textarea
              rows={2}
              value={clanDesc}
              onChange={(e) => setClanDesc(e.target.value)}
              placeholder={language === 'ar' ? 'شروط أو وصف الفريق' : 'Clan description'}
              className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black p-3 text-xs text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#EC4899] py-2.5 text-xs font-bold text-white cursor-pointer"
            >
              {language === 'ar' ? 'تأسيس الكلان' : 'Create Clan'}
            </button>
          </form>

          <div className="lg:col-span-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {clans.map((clan) => (
              <div
                key={clan.id}
                className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612] p-5 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="flex h-10 w-10 items-center justify-center rounded-xl font-mono text-xs font-bold text-white"
                      style={{backgroundColor: clan.emblem_color || '#7C3AED'}}
                    >
                      [{clan.tag}]
                    </span>
                    <div>
                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        {clan.name}
                      </h3>
                      <p className="text-[11px] text-[#F59E0B] font-mono">
                        {clan.points} pts · {clan.members_count} {t.playersCountWord}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleJoinClan(clan.id)}
                    className="rounded-lg bg-[#9333EA] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    {language === 'ar' ? 'انضمام / تبديل' : 'Join / Toggle'}
                  </button>
                </div>
                <p className="text-xs text-slate-600 dark:text-[#9CA3AF]">{clan.description}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TOURNAMENTS */}
      {subTab === 'tournaments' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {tournaments.map((trn) => (
            <div
              key={trn.id}
              className="rounded-2xl border border-[#F59E0B]/35 bg-white dark:bg-[#090612] p-5 space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    {trn.title}
                  </h3>
                  <p className="text-xs text-[#F59E0B] font-semibold mt-1">{trn.prize_label}</p>
                </div>
                <Trophy className="h-6 w-6 text-[#F59E0B] shrink-0" />
              </div>
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#9CA3AF] pt-2 border-t border-slate-100 dark:border-white/10">
                <span>
                  {trn.starts_at.slice(0, 10)} · {trn.status}
                </span>
                <button
                  type="button"
                  onClick={() => handleRegisterTournament(trn.id)}
                  className="rounded-lg bg-gradient-to-r from-[#7C3AED] to-[#EC4899] px-4 py-1.5 font-semibold text-white cursor-pointer"
                >
                  {language === 'ar' ? 'سجّل في البطولة' : 'Register'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* LFG (FIND A PLAYER - PRIVACY SAFE) */}
      {subTab === 'lfg' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleCreateLfg}
            className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612] p-5 space-y-3 h-fit"
          >
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              {language === 'ar' ? 'ابحث عن زملاء لعب' : 'Post Squad Request'}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">
              <Shield className="inline h-3.5 w-3.5 text-emerald-500 me-1" />
              {language === 'ar'
                ? 'تظهر المنطقة العامة فقط لحماية خصوصيتك دون أي موقع جغرافي دقيق.'
                : 'Only general region is displayed—never exact GPS location.'}
            </p>
            <select
              value={lfgGameId}
              onChange={(e) => setLfgGameId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-3 py-2 text-xs text-slate-900 dark:text-white"
            >
              {games.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={lfgPlatform}
                onChange={(e) => setLfgPlatform(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-2.5 py-2 text-xs text-slate-900 dark:text-white"
              >
                <option value="Mobile">Mobile</option>
                <option value="PC">PC</option>
                <option value="PlayStation">PlayStation</option>
                <option value="Xbox">Xbox</option>
              </select>
              <select
                value={lfgStyle}
                onChange={(e) => setLfgStyle(e.target.value as 'competitive' | 'casual')}
                className="rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-2.5 py-2 text-xs text-slate-900 dark:text-white"
              >
                <option value="competitive">{language === 'ar' ? 'تنافسي' : 'Competitive'}</option>
                <option value="casual">{language === 'ar' ? 'ودي / ممتع' : 'Casual'}</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={lfgRegion}
                onChange={(e) => setLfgRegion(e.target.value)}
                placeholder={language === 'ar' ? 'المنطقة العامة' : 'Region'}
                className="rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={lfgSkill}
                onChange={(e) => setLfgSkill(e.target.value)}
                placeholder={language === 'ar' ? 'المستوى' : 'Skill level'}
                className="rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <textarea
              rows={2}
              value={lfgNote}
              onChange={(e) => setLfgNote(e.target.value)}
              placeholder={language === 'ar' ? 'ملاحظات (مثلاً: رانك ليلاً بمايك)...' : 'Squad note...'}
              className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black p-3 text-xs text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#EC4899] py-2.5 text-xs font-bold text-white cursor-pointer"
            >
              {language === 'ar' ? 'نشر طلب اللعب' : 'Publish LFG'}
            </button>
          </form>

          <div className="lg:col-span-8 space-y-3">
            {lfgList.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612] p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3">
                  <AvatarBadge
                    displayName={item.displayName}
                    avatarUrl={item.avatarUrl}
                    avatarColor={item.avatarColor}
                    size="md"
                    ringState={item.isVip ? 'vip' : 'none'}
                  />
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                      <span>{item.displayName}</span>
                      <span className="rounded-md bg-[#7C3AED]/15 px-2 py-0.5 text-[10px] text-[#A855F7]">
                        {item.gameId} · {item.platform}
                      </span>
                      <span className="rounded-md bg-slate-100 dark:bg-white/10 px-2 py-0.5 text-[10px]">
                        {item.skillLevel} · {item.playStyle}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-[#D1D5DB]">{item.note}</p>
                    <p className="text-[11px] text-slate-400">
                      {item.regionGeneral} · Max {item.maxPlayers}
                    </p>
                  </div>
                </div>
                {user?.id !== item.userId && (
                  <button
                    type="button"
                    onClick={() => handleApplyLfg(item.id)}
                    className="rounded-xl bg-[#EC4899] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
                  >
                    {language === 'ar' ? 'طلب انضمام' : 'Apply'}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* LIVE & AUDIO ROOMS */}
      {subTab === 'live' && (
        <div className="space-y-5">
          {restrictedForMinor ? (
            <div className="rounded-2xl border border-cyan-500/40 bg-cyan-500/10 p-6 flex items-center gap-3 text-sm text-cyan-800 dark:text-cyan-200">
              <ShieldAlert className="h-6 w-6 shrink-0 text-cyan-500" />
              <span>{liveNotice || t.childLiveBlocked}</span>
            </div>
          ) : (
            <>
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
                <Video className="h-4 w-4 shrink-0 text-amber-500" />
                <span>
                  {videoStreamReady
                    ? liveNotice
                    : liveNotice ||
                      'غرف الدردشة الصوتية التفاعلية المباشرة تعمل الآن عبر WebSocket؛ أما البث المرئي المباشر (Video SFU) فمتوقف مؤقتاً لحين ربط خادم وسائط مستقل.'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <form
                  onSubmit={handleCreateAudioRoom}
                  className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612] p-5 space-y-3 h-fit"
                >
                  <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Mic className="h-4 w-4 text-[#EC4899]" />
                    <span>{language === 'ar' ? 'فتح غرفة صوتية تفاعلية' : 'Start Audio Room'}</span>
                  </h2>
                  <input
                    type="text"
                    required
                    value={roomTitle}
                    onChange={(e) => setRoomTitle(e.target.value)}
                    placeholder={language === 'ar' ? 'عنوان الغرفة...' : 'Room title...'}
                    className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                  <select
                    value={roomGameId}
                    onChange={(e) => setRoomGameId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-3 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="all">{t.allGames}</option>
                    {games.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="w-full rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#EC4899] py-2.5 text-xs font-bold text-white cursor-pointer"
                  >
                    {language === 'ar' ? 'بدء الغرفة المباشرة' : 'Go Live (Audio)'}
                  </button>
                </form>

                <div className="lg:col-span-8 space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {liveRooms.length === 0 ? (
                      <div className="sm:col-span-2 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090612] p-8 text-center text-xs text-slate-500">
                        {language === 'ar'
                          ? 'لا توجد غرف نشطة الآن. افتح أول غرفة صوتية لمناقشة ألعابك!'
                          : 'No live rooms right now. Start one!'}
                      </div>
                    ) : (
                      liveRooms.map((room) => (
                        <div
                          key={room.id}
                          className="rounded-2xl border border-[#EC4899]/35 bg-white dark:bg-[#090612] p-4 space-y-2.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-500 px-2.5 py-0.5 text-[10px] font-bold text-white">
                              <Radio className="h-3 w-3 animate-pulse" />
                              LIVE
                            </span>
                            <span className="text-[11px] text-slate-500 tabular-nums">
                              {room.viewers_count} {t.playersCountWord}
                            </span>
                          </div>
                          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                            {room.title}
                          </h3>
                          <p className="text-xs text-slate-500">
                            Host: {room.display_name} (@{room.username})
                          </p>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleJoinRoom(room)}
                              className="flex-1 rounded-lg bg-[#9333EA] py-1.5 text-xs font-semibold text-white cursor-pointer"
                            >
                              {language === 'ar' ? 'دخول الغرفة' : 'Join Room'}
                            </button>
                            {user?.id === room.host_id && (
                              <button
                                type="button"
                                onClick={() => handleEndRoom(room.id)}
                                className="rounded-lg border border-rose-500/40 px-3 py-1.5 text-xs font-semibold text-rose-500 cursor-pointer"
                              >
                                {language === 'ar' ? 'إنهاء' : 'End'}
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {activeRoom && (
                    <div className="rounded-2xl border border-[#A855F7]/50 bg-white dark:bg-[#090612] p-4 space-y-3">
                      <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-2">
                        <div>
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            {activeRoom.title}
                          </div>
                          <div className="text-[11px] text-[#A855F7]">
                            {activeRoom.viewers_count} {t.playersCountWord}
                          </div>
                        </div>
                      </div>
                      <div className="max-h-56 overflow-y-auto space-y-2 rounded-xl bg-slate-50 dark:bg-black p-3">
                        {roomMessages.length === 0 ? (
                          <p className="text-xs text-slate-500 text-center py-4">
                            {language === 'ar' ? 'ابدأ المحادثة داخل الغرفة...' : 'Say hi in this room...'}
                          </p>
                        ) : (
                          roomMessages.map((m) => (
                            <div key={m.id} className="text-xs">
                              <span className="font-bold text-[#A855F7]">
                                {m.display_name || m.username || 'Player'}:{' '}
                              </span>
                              <span className="text-slate-800 dark:text-[#E5E7EB]">{m.content}</span>
                            </div>
                          ))
                        )}
                      </div>
                      <form onSubmit={handleSendRoomMessage} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={roomMsgInput}
                          onChange={(e) => setRoomMsgInput(e.target.value)}
                          placeholder={t.typeMessagePlaceholder}
                          className="flex-1 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black px-3 py-2 text-xs text-slate-900 dark:text-white"
                        />
                        <button
                          type="submit"
                          className="rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#EC4899] px-4 py-2 text-xs font-bold text-white cursor-pointer"
                        >
                          <Send className="h-3.5 w-3.5" />
                        </button>
                      </form>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
