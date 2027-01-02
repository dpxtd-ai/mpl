import { useEffect, useMemo, useState } from 'react';
import { signInWithPopup, type User } from 'firebase/auth';
import {
  ArrowLeftRight,
  CheckCircle2,
  Gavel,
  Pencil,
  Plus,
  Radio,
  RotateCcw,
  Shield,
  Trash2,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import {
  activateMatchLive,
  assignMatchScorer,
  assignPlayerToTeam,
  completeMatchAndSyncStats,
  compressPlayerPhoto,
  computeBatterStats,
  computeBowlerStats,
  formatOvers,
  groupOutcomesByOver,
  normalizePhotoUrl,
  recordDeliveryAndScore,
  releasePlayerToPool,
  removeLiveScore,
  removeMatchFixture,
  removePlayer,
  removeTeam,
  rollbackLastDelivery,
  sanitizeId,
  saveLiveScore,
  saveMatchFixture,
  savePlayer,
  saveTeam,
  subscribeMatchDeliveries,
  updateLiveScoreScoring,
} from '../lib/cricketService';
import { DEFAULT_LIVE_SCORE } from '../data/seedData';
import { auth, BOOTSTRAPPED_ADMIN_EMAIL, googleProvider } from '../lib/firebase';
import { ExcelImportHistoryTab } from './ExcelImportHistoryTab';
import { HomePageManagerTab } from './HomePageManagerTab';
import { PlayerAvatar } from './PlayerAvatar';
import { UsersAccessTab } from './UsersAccessTab';
import type {
  AppUser,
  AuctionArchive,
  HomeSlide,
  LiveMatchStatus,
  LiveScore,
  MatchDelivery,
  MatchFixture,
  MatchFormat,
  MatchStatus,
  Player,
  PlayerRole,
  Team,
  TeamProfile,
  WicketType,
} from '../types/cricket';

export type ManagerTab =
  | 'teams'
  | 'register'
  | 'auction'
  | 'schedule'
  | 'scorer'
  | 'import'
  | 'home'
  | 'users';

interface TeamManagerDrawerProps {
  open: boolean;
  initialTab: ManagerTab;
  onClose: () => void;
  user: User | null;
  appUser: AppUser | null;
  appUsers: AppUser[];
  profile: TeamProfile;
  homeSlides: HomeSlide[];
  auctionArchives: AuctionArchive[];
  teams: Team[];
  liveScores: LiveScore[];
  players: Player[];
  matches: MatchFixture[];
  isLiveSynced: boolean;
}

const CUSTOM_PLAYER_OPTION = '__custom__';

function PlayerSelectOrInput({
  value,
  onChange,
  options,
  placeholder,
  disabled,
  className,
  disabledOptionName,
  disabledOptionNames,
  disabledReason,
}: {
  value: string;
  onChange: (next: string) => void;
  options: Player[];
  placeholder: string;
  disabled?: boolean;
  className: string;
  disabledOptionName?: string;
  disabledOptionNames?: string[];
  disabledReason?: string;
}) {
  const [customMode, setCustomMode] = useState(false);
  const valueMatchesOption =
    !value || options.some((p) => p.name.trim().toLowerCase() === value.trim().toLowerCase());
  const disabledSet = new Set<string>();
  if (disabledOptionName?.trim()) disabledSet.add(disabledOptionName.trim().toLowerCase());
  if (disabledOptionNames) {
    for (const nm of disabledOptionNames) {
      if (nm.trim()) disabledSet.add(nm.trim().toLowerCase());
    }
  }
  const isNameDisabled = (name: string) => {
    const key = name.trim().toLowerCase();
    return Boolean(key && disabledSet.has(key) && key !== value.trim().toLowerCase());
  };

  if (customMode) {
    return (
      <div className="flex items-center gap-1">
        <input
          type="text"
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={className}
        />
        <button
          type="button"
          disabled={disabled}
          onClick={() => setCustomMode(false)}
          className="px-2 py-1.5 text-[10px] font-medium border border-[#DCE3DE] rounded-md bg-white text-[#4B5B54] hover:text-[#141E1A] cursor-pointer shrink-0"
        >
          List
        </button>
      </div>
    );
  }

  return (
    <select
      disabled={disabled}
      value={value}
      onChange={(e) => {
        if (e.target.value === CUSTOM_PLAYER_OPTION) {
          setCustomMode(true);
          return;
        }
        onChange(e.target.value);
      }}
      className={className}
    >
      <option value="">{placeholder}</option>
      {!valueMatchesOption && (
        <option value={value} disabled={isNameDisabled(value)}>
          {value}
          {isNameDisabled(value) && disabledReason ? ` (${disabledReason})` : ''}
        </option>
      )}
      {options.map((p) => {
        const isDisabledOpt = isNameDisabled(p.name);
        return (
          <option key={p.id} value={p.name} disabled={isDisabledOpt}>
            {p.name}
            {p.jerseyNumber > 0 ? ` (#${p.jerseyNumber})` : ''}
            {isDisabledOpt && disabledReason ? ` (${disabledReason})` : ''}
          </option>
        );
      })}
      <option value={CUSTOM_PLAYER_OPTION}>+ Type custom name...</option>
    </select>
  );
}

export function TeamManagerDrawer({
  open,
  initialTab,
  onClose,
  user,
  appUser,
  appUsers,
  profile,
  homeSlides,
  auctionArchives,
  teams,
  liveScores,
  players,
  matches,
  isLiveSynced,
}: TeamManagerDrawerProps) {
  const [tab, setTab] = useState<ManagerTab>(initialTab);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Team creation state
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamCode, setNewTeamCode] = useState('');
  const [newTeamOwner, setNewTeamOwner] = useState('');
  const [newTeamPoints, setNewTeamPoints] = useState('10000');

  // Player registration state
  const [newPlayerName, setNewPlayerName] = useState('');
  const [newPlayerNum, setNewPlayerNum] = useState('1');
  const [newPlayerRole, setNewPlayerRole] = useState<PlayerRole>('all-rounder');
  const [newPlayerBatStyle, setNewPlayerBatStyle] = useState('Right-hand bat');
  const [newPlayerBowlStyle, setNewPlayerBowlStyle] = useState('Right-arm medium');
  const [newPlayerBasePts, setNewPlayerBasePts] = useState('500');
  const [newPlayerPhoto, setNewPlayerPhoto] = useState('');
  const [newPlayerBio, setNewPlayerBio] = useState('');

  // Auction assignment state
  const [auctionPlayerId, setAuctionPlayerId] = useState('');
  const [auctionTeamId, setAuctionTeamId] = useState('');
  const [auctionBuyPoints, setAuctionBuyPoints] = useState('500');

  // Match scheduling state
  const [teamAId, setTeamAId] = useState('');
  const [teamBId, setTeamBId] = useState('');
  const [newFormat, setNewFormat] = useState<MatchFormat>('Overarm');
  const [newOvers, setNewOvers] = useState('6');
  const [newDate, setNewDate] = useState('Sat, 9 Jan 2027');
  const [newTime, setNewTime] = useState('10:00');
  const [newVenue, setNewVenue] = useState('Mothawada');
  const [newStatus, setNewStatus] = useState<MatchStatus>('upcoming');

  // Scorer state
  const [selectedScorerMatchId, setSelectedScorerMatchId] = useState('');
  const [deliveries, setDeliveries] = useState<MatchDelivery[]>([]);
  const [commentaryInput, setCommentaryInput] = useState('');
  const [draftLive, setDraftLive] = useState<LiveScore>(DEFAULT_LIVE_SCORE);
  const [latestMsgManual, setLatestMsgManual] = useState(false);
  const [confirmResetLive, setConfirmResetLive] = useState(false);
  const [confirmRollback, setConfirmRollback] = useState(false);

  // Addition-by-run / extra runs state
  const [extraKind, setExtraKind] = useState<'run' | 'Wd' | 'Nb'>('run');
  const [extraRunsInput, setExtraRunsInput] = useState('1');

  // Inline Wicket Details state
  const [wicketOpen, setWicketOpen] = useState(false);
  const [wicketType, setWicketType] = useState<WicketType>('caught');
  const [wicketDismissedSide, setWicketDismissedSide] = useState<'striker' | 'nonStriker'>('striker');
  const [wicketBowler, setWicketBowler] = useState('');
  const [wicketFielder, setWicketFielder] = useState('');
  const [wicketRuns, setWicketRuns] = useState('0');
  const [wicketNextBatter, setWicketNextBatter] = useState('');
  const [wicketCommentary, setWicketCommentary] = useState('');
  const [wicketCommTouched, setWicketCommTouched] = useState(false);

  // Toss popup state when starting a live match
  const [tossFixture, setTossFixture] = useState<MatchFixture | null>(null);
  const [tossWinnerId, setTossWinnerId] = useState('');
  const [tossDecision, setTossDecision] = useState<'bat' | 'bowl'>('bat');
  const [tossStriker, setTossStriker] = useState('');
  const [tossNonStriker, setTossNonStriker] = useState('');
  const [tossBowler, setTossBowler] = useState('');
  const [tossScorerEmail, setTossScorerEmail] = useState('');
  const [tossError, setTossError] = useState<string | null>(null);

  // Admin inline edit state
  const [editingTeam, setEditingTeam] = useState<Team | null>(null);
  const [editingPlayer, setEditingPlayer] = useState<Player | null>(null);
  const [editingMatch, setEditingMatch] = useState<MatchFixture | null>(null);
  const [editingSaleId, setEditingSaleId] = useState<string | null>(null);
  const [editingSaleTeamId, setEditingSaleTeamId] = useState('');
  const [editingSalePoints, setEditingSalePoints] = useState('');

  const isAdmin =
    Boolean(user) &&
    user?.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() &&
    user?.emailVerified === true;

  const isActiveStaff = Boolean(user) && !isAdmin && Boolean(appUser?.active);
  const userEmailLower = (user?.email ?? '').trim().toLowerCase();

  const activeLiveScores = useMemo(
    () => liveScores.filter((s) => s.status === 'live' || s.status === 'innings-break'),
    [liveScores]
  );

  // Map each currently assigned staff scorer email -> their active live match (1 staff = 1 live match)
  const busyScorerMap = useMemo(() => {
    const map = new Map<string, LiveScore>();
    for (const s of activeLiveScores) {
      const email = (s.assignedScorerEmail ?? '').trim().toLowerCase();
      if (email && email !== BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
        map.set(email, s);
      }
    }
    return map;
  }, [activeLiveScores]);

  const eligibleStaffScorers = useMemo(
    () => appUsers.filter((u) => u.active && u.canScorer),
    [appUsers]
  );

  const staffAssignedLive = useMemo(() => {
    if (isAdmin || !userEmailLower) return null;
    const exactMatch = activeLiveScores.find(
      (s) => (s.assignedScorerEmail ?? '').trim().toLowerCase() === userEmailLower
    );
    if (exactMatch) return exactMatch;
    // Fallback for legacy live matches started before per-match scorer assignment existed
    return (
      activeLiveScores.find((s) => !(s.assignedScorerEmail ?? '').trim()) ?? null
    );
  }, [isAdmin, userEmailLower, activeLiveScores]);

  const live = useMemo<LiveScore>(() => {
    if (!isAdmin) {
      return staffAssignedLive ?? DEFAULT_LIVE_SCORE;
    }
    if (selectedScorerMatchId) {
      const found = liveScores.find(
        (s) => s.activeMatchId === selectedScorerMatchId || s.id === selectedScorerMatchId
      );
      if (found) return found;
    }
    return activeLiveScores[0] ?? liveScores[0] ?? DEFAULT_LIVE_SCORE;
  }, [isAdmin, staffAssignedLive, selectedScorerMatchId, liveScores, activeLiveScores]);

  const hasAssignedMatchForStaff = isAdmin || Boolean(staffAssignedLive);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, open]);

  useEffect(() => {
    setDraftLive(live);
    setLatestMsgManual(false);
  }, [live]);

  useEffect(() => {
    if (!open || !hasAssignedMatchForStaff) {
      setDeliveries([]);
      return;
    }
    const targetMatchId = (live.activeMatchId || '').trim();
    if (!targetMatchId) {
      setDeliveries([]);
      return;
    }
    const unsub = subscribeMatchDeliveries(targetMatchId, setDeliveries);
    return () => unsub();
  }, [open, hasAssignedMatchForStaff, live.activeMatchId]);


  const activeTeams = teams.filter((t) => t.active !== false);

  useEffect(() => {
    if (auctionTeamId && !activeTeams.some((t) => t.id === auctionTeamId)) {
      setAuctionTeamId(activeTeams[0]?.id ?? '');
    } else if (!auctionTeamId && activeTeams.length > 0) {
      setAuctionTeamId(activeTeams[0].id);
    }
    if (!teamAId && teams.length > 0) {
      setTeamAId(teams[0].id);
    }
    if (!teamBId && teams.length > 1) {
      setTeamBId(teams[1].id);
    }
  }, [teams, activeTeams.map((t) => t.id).join(','), auctionTeamId, teamAId, teamBId]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  const canTeams = isAdmin || (isActiveStaff && Boolean(appUser?.canTeams));
  const canRegister = isAdmin || (isActiveStaff && Boolean(appUser?.canRegister));
  const canAuction = isAdmin || (isActiveStaff && Boolean(appUser?.canAuction));
  const canSchedule = isAdmin || (isActiveStaff && Boolean(appUser?.canSchedule));
  const canScorer = isAdmin || (isActiveStaff && Boolean(appUser?.canScorer));
  const hasAnyStaffPerm = canTeams || canRegister || canAuction || canSchedule || canScorer;

  useEffect(() => {
    const activePool = players.filter((p) => p.inCurrentAuction !== false);
    const selectablePool = isAdmin
      ? activePool
      : activePool.filter((p) => p.auctionStatus === 'unsold');

    if (auctionPlayerId && !selectablePool.some((p) => p.id === auctionPlayerId)) {
      const next = selectablePool.find((p) => p.auctionStatus === 'unsold') ?? selectablePool[0];
      setAuctionPlayerId(next?.id ?? '');
      if (next) setAuctionBuyPoints(String(next.basePoints || 500));
      return;
    }

    if (!auctionPlayerId && selectablePool.length > 0) {
      const firstUnsold =
        selectablePool.find((p) => p.auctionStatus === 'unsold') ?? selectablePool[0];
      setAuctionPlayerId(firstUnsold.id);
      setAuctionBuyPoints(String(firstUnsold.basePoints || 500));
    }
  }, [players, auctionPlayerId, isAdmin]);

  const visibleTabs: Array<{ id: ManagerTab; label: string }> = isAdmin
    ? [
        { id: 'teams', label: 'Teams' },
        { id: 'register', label: 'Register Player' },
        { id: 'auction', label: 'Auction' },
        { id: 'schedule', label: 'Schedule' },
        { id: 'scorer', label: 'Live Scorer' },
        { id: 'import', label: 'Excel & History' },
        { id: 'home', label: 'Home Page' },
        { id: 'users', label: 'Users & Access' },
      ]
    : isActiveStaff && hasAnyStaffPerm
      ? [
          ...(canTeams ? [{ id: 'teams' as const, label: 'Teams' }] : []),
          ...(canRegister ? [{ id: 'register' as const, label: 'Register Player' }] : []),
          ...(canAuction ? [{ id: 'auction' as const, label: 'Auction' }] : []),
          ...(canSchedule ? [{ id: 'schedule' as const, label: 'Schedule' }] : []),
          ...(canScorer ? [{ id: 'scorer' as const, label: 'Live Scorer' }] : []),
        ]
      : [];

  useEffect(() => {
    if (!open || visibleTabs.length === 0) return;
    if (!visibleTabs.some((t) => t.id === tab)) {
      setTab(visibleTabs[0].id);
    }
  }, [open, tab, visibleTabs.map((t) => t.id).join(',')]);

  const photoMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of players) {
      if (p.photoUrl) map.set(p.name.trim().toLowerCase(), p.photoUrl);
    }
    return map;
  }, [players]);

  const photoFor = (name: string) => photoMap.get(name.trim().toLowerCase()) ?? '';

  const buildAutoWicketSentence = (
    overLabel: string,
    dismissal: WicketType,
    batterOut: string,
    bowler: string,
    fielder: string,
    extraRuns: number
  ) => {
    const b = batterOut || 'Batter';
    const bw = bowler || 'Bowler';
    const fl = fielder.trim();
    if (dismissal === 'caught') {
      return fl
        ? `${overLabel} — WICKET! ${b} caught by ${fl} off ${bw}.`
        : `${overLabel} — WICKET! ${b} caught out off ${bw}.`;
    }
    if (dismissal === 'bowled') {
      return `${overLabel} — WICKET! ${b} clean bowled by ${bw}.`;
    }
    if (dismissal === 'stumped') {
      return fl
        ? `${overLabel} — WICKET! ${b} stumped by ${fl} off ${bw}.`
        : `${overLabel} — WICKET! ${b} stumped off ${bw}.`;
    }
    if (dismissal === 'run-out') {
      const runNote = extraRuns > 0 ? ` (${extraRuns} run${extraRuns === 1 ? '' : 's'} completed)` : '';
      return fl
        ? `${overLabel} — WICKET! ${b} run out by ${fl}${runNote}.`
        : `${overLabel} — WICKET! ${b} run out${runNote}.`;
    }
    return `${overLabel} — WICKET! ${b} lbw b ${bw}.`;
  };

  useEffect(() => {
    if (!wicketOpen || wicketCommTouched) return;
    const nextOverLabel = formatOvers(draftLive.legalBalls + 1);
    const outName =
      wicketDismissedSide === 'striker' ? draftLive.strikerName : draftLive.nonStrikerName;
    setWicketCommentary(
      buildAutoWicketSentence(
        nextOverLabel,
        wicketType,
        outName,
        wicketBowler || draftLive.bowlerName,
        wicketFielder,
        Math.max(0, Math.round(Number(wicketRuns) || 0))
      )
    );
  }, [
    wicketOpen,
    wicketCommTouched,
    wicketType,
    wicketDismissedSide,
    wicketBowler,
    wicketFielder,
    wicketRuns,
    draftLive.legalBalls,
    draftLive.strikerName,
    draftLive.nonStrikerName,
    draftLive.bowlerName,
  ]);

  if (!open) return null;

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
  };

  const handleSignIn = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : '';
      if (code === 'auth/unauthorized-domain') {
        const host = window.location.hostname || 'this domain';
        showNotice(
          'err',
          `Domain "${host}" is not authorized for sign-in yet. Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains (project deductive-fire-ddrm3), then try again.`
        );
      } else if (code === 'auth/popup-blocked') {
        showNotice('err', 'Sign-in popup was blocked by your browser. Please allow popups for this site and try again.');
      } else if (code === 'auth/popup-closed-by-user') {
        showNotice('err', 'Sign-in popup was closed before completing login.');
      } else {
        showNotice('err', err instanceof Error ? err.message : 'Sign-in was canceled.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canTeams || newTeamName.trim().length < 2) return;
    const teamId = sanitizeId(`team-${newTeamName}`);
    if (teams.some((t) => t.id === teamId)) {
      showNotice(
        'err',
        isAdmin
          ? 'A team with this name already exists. Use Edit on the list below to modify it.'
          : 'A team with this name already exists. Only Admin can edit existing teams.'
      );
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const parsedPts = Number(newTeamPoints);
      const pts =
        newTeamPoints.trim() === '' || !Number.isFinite(parsedPts)
          ? 10000
          : Math.max(0, Math.round(parsedPts));
      const rawCode = (
        newTeamCode.trim() || newTeamName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4)
      )
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 6);
      const code = rawCode.length >= 2 ? rawCode : rawCode.length === 1 ? `${rawCode}X` : 'TM';
      const team: Team = {
        id: teamId,
        name: newTeamName.trim(),
        shortCode: code,
        ownerName: newTeamOwner.trim() || 'Team Owner',
        totalPoints: pts,
        remainingPoints: pts,
        playersCount: 0,
        active: true,
        isPublic: true,
      };
      await saveTeam(team);
      setNewTeamName('');
      setNewTeamCode('');
      setNewTeamOwner('');
      showNotice('ok', `Created team ${team.name} with ${pts.toLocaleString()} points credit.`);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Could not create team.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTeamEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !editingTeam || editingTeam.name.trim().length < 2) return;
    setBusy(true);
    setFeedback(null);
    try {
      const original = teams.find((t) => t.id === editingTeam.id);
      const spent = original ? Math.max(0, original.totalPoints - original.remainingPoints) : 0;
      const newTotal = Math.max(spent, Math.round(editingTeam.totalPoints || 0));
      const rawEditCode = editingTeam.shortCode
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 6);
      await saveTeam({
        ...editingTeam,
        name: editingTeam.name.trim(),
        shortCode: rawEditCode.length >= 2 ? rawEditCode : rawEditCode.length === 1 ? `${rawEditCode}X` : 'TM',
        ownerName: editingTeam.ownerName.trim() || 'Team Owner',
        totalPoints: newTotal,
        remainingPoints: Math.max(0, newTotal - spent),
      });
      setEditingTeam(null);
      showNotice('ok', `Updated team ${editingTeam.name.trim()}.`);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Could not update team.');
    } finally {
      setBusy(false);
    }
  };

  const handleEditPlayerPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingPlayer) return;
    setBusy(true);
    try {
      const compressed = await compressPlayerPhoto(file);
      setEditingPlayer({ ...editingPlayer, photoUrl: compressed });
      showNotice('ok', 'Replacement photo ready to save.');
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to process photo.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleSavePlayerEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !editingPlayer || editingPlayer.name.trim().length < 2) return;
    setBusy(true);
    setFeedback(null);
    try {
      await savePlayer({
        ...editingPlayer,
        name: editingPlayer.name.trim(),
        photoUrl: normalizePhotoUrl(editingPlayer.photoUrl),
        jerseyNumber: Math.max(0, Math.min(99, Math.round(editingPlayer.jerseyNumber || 0))),
        basePoints: Math.max(0, Math.round(editingPlayer.basePoints || 0)),
        battingStyle: editingPlayer.battingStyle.trim() || 'Right-hand bat',
        bowlingStyle: editingPlayer.bowlingStyle.trim() || 'None',
        bio: editingPlayer.bio.trim(),
        matches: Math.max(0, Math.round(editingPlayer.matches || 0)),
        runs: Math.max(0, Math.round(editingPlayer.runs || 0)),
        wickets: Math.max(0, Math.round(editingPlayer.wickets || 0)),
        catches: Math.max(0, Math.round(editingPlayer.catches || 0)),
      });
      setEditingPlayer(null);
      showNotice('ok', `Updated player ${editingPlayer.name.trim()}.`);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Could not update player.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveMatchEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !editingMatch) return;
    const teamA = teams.find((t) => t.id === editingMatch.teamAId);
    const teamB = teams.find((t) => t.id === editingMatch.teamBId);
    if (teamA && teamB && teamA.id === teamB.id) {
      showNotice('err', 'Please choose two different teams.');
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await saveMatchFixture({
        ...editingMatch,
        teamAName: teamA ? teamA.name : editingMatch.teamAName,
        teamAShort: teamA ? teamA.shortCode : editingMatch.teamAShort,
        teamBName: teamB ? teamB.name : editingMatch.teamBName,
        teamBShort: teamB ? teamB.shortCode : editingMatch.teamBShort,
        overs: Math.max(1, Math.min(90, Math.round(editingMatch.overs || 6))),
        date: editingMatch.date.trim() || 'TBD',
        time: editingMatch.time.trim() || '10:00',
        venue: editingMatch.venue.trim() || 'Mothawada',
        series: `${editingMatch.format} League`,
      });
      setEditingMatch(null);
      showNotice('ok', 'Match fixture updated.');
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Could not update match.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateAuctionSale = async (player: Player) => {
    if (!isAdmin) return;
    const targetTeam = teams.find((t) => t.id === editingSaleTeamId);
    if (!targetTeam) {
      showNotice('err', 'Select a team for this player.');
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const pts = Number(editingSalePoints) || 0;
      await assignPlayerToTeam(player, targetTeam, pts, teams);
      setEditingSaleId(null);
      showNotice('ok', `Updated ${player.name} → ${targetTeam.name} (${pts.toLocaleString()} pts).`);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Could not update auction sale.');
    } finally {
      setBusy(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setFeedback(null);
    try {
      const compressed = await compressPlayerPhoto(file);
      setNewPlayerPhoto(compressed);
      showNotice('ok', 'Player photo resized and ready to save.');
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to process photo.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterPlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canRegister || newPlayerName.trim().length < 2) return;
    setBusy(true);
    setFeedback(null);
    try {
      const player: Player = {
        id: sanitizeId(`p-${newPlayerName}-${Date.now().toString().slice(-4)}`),
        name: newPlayerName.trim(),
        jerseyNumber: Math.max(0, Math.min(99, Math.round(Number(newPlayerNum) || 0))),
        role: newPlayerRole,
        battingStyle: newPlayerBatStyle.trim() || 'Right-hand bat',
        bowlingStyle: newPlayerBowlStyle.trim() || 'None',
        photoUrl: normalizePhotoUrl(newPlayerPhoto),
        basePoints: Math.max(0, Math.round(Number(newPlayerBasePts) || 0)),
        soldPoints: 0,
        auctionStatus: 'unsold',
        teamId: '',
        teamName: '',
        matches: 0,
        innings: 0,
        runs: 0,
        highScore: '0',
        battingAvg: 0,
        strikeRate: 0,
        fifties: 0,
        hundreds: 0,
        wickets: 0,
        bowlingAvg: 0,
        economy: 0,
        bestBowling: '-',
        catches: 0,
        isCaptain: false,
        recentScores: [],
        bio: newPlayerBio.trim(),
        inCurrentAuction: true,
        rank: 0,
        leagueStats: [],
        isPublic: true,
      };
      await savePlayer(player);
      setNewPlayerName('');
      setNewPlayerPhoto('');
      setNewPlayerBio('');
      setAuctionPlayerId(player.id);
      setAuctionBuyPoints(String(player.basePoints || 500));
      showNotice(
        'ok',
        `Registered ${player.name} to the auction pool (Base: ${player.basePoints.toLocaleString()} pts).`
      );
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to register player.');
    } finally {
      setBusy(false);
    }
  };

  const handleSellPlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAuction) return;
    const player = players.find((p) => p.id === auctionPlayerId);
    const team = teams.find((t) => t.id === auctionTeamId);
    if (!player || !team) {
      showNotice('err', 'Select both a registered player and a buying team.');
      return;
    }
    if (team.active === false) {
      showNotice('err', `${team.name} is inactive and cannot participate in the auction.`);
      return;
    }
    if (!isAdmin && player.auctionStatus === 'sold') {
      showNotice('err', 'Only Admin can edit or reassign an already sold player.');
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const pts = Number(auctionBuyPoints) || 0;
      await assignPlayerToTeam(player, team, pts, teams);
      if (!isAdmin) {
        const nextUnsold = players.find(
          (p) => p.id !== player.id && p.inCurrentAuction !== false && p.auctionStatus === 'unsold'
        );
        setAuctionPlayerId(nextUnsold?.id ?? '');
        setAuctionBuyPoints(String(nextUnsold?.basePoints || 500));
      }
      showNotice(
        'ok',
        `${player.name} sold to ${team.name} for ${pts.toLocaleString()} pts! Credit deducted automatically.`
      );
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Auction assignment failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleReleasePlayer = async (player: Player) => {
    if (!isAdmin) return;
    setBusy(true);
    setFeedback(null);
    try {
      await releasePlayerToPool(player, teams);
      showNotice(
        'ok',
        `${player.name} released to auction pool and ${player.soldPoints.toLocaleString()} pts refunded.`
      );
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Release failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleScheduleMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSchedule) return;
    const teamA = teams.find((t) => t.id === teamAId);
    const teamB = teams.find((t) => t.id === teamBId);
    if (!teamA || !teamB) {
      showNotice('err', 'Create and select two teams before scheduling a match.');
      return;
    }
    if (teamA.id === teamB.id) {
      showNotice('err', 'Please choose two different teams.');
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const fixture: MatchFixture = {
        id: sanitizeId(`m-${teamA.shortCode}-${teamB.shortCode}-${Date.now().toString().slice(-4)}`),
        teamAId: teamA.id,
        teamAName: teamA.name,
        teamAShort: teamA.shortCode,
        teamBId: teamB.id,
        teamBName: teamB.name,
        teamBShort: teamB.shortCode,
        format: newFormat,
        overs: Math.max(1, Math.min(90, Math.round(Number(newOvers) || 6))),
        date: newDate.trim() || 'TBD',
        time: newTime.trim() || '10:00',
        venue: newVenue.trim() || 'Mothawada',
        status: newStatus,
        series: `${newFormat} League`,
        teamAScore: '',
        teamBScore: '',
        resultSummary: '',
        tossSummary: 'Toss before start',
        playerOfMatch: '',
        sortOrder: matches.length + 1,
        isPublic: true,
      };
      await saveMatchFixture(fixture);
      showNotice(
        'ok',
        `Scheduled ${teamA.name} vs ${teamB.name} (${fixture.format}, ${fixture.overs} overs).`
      );
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to schedule match.');
    } finally {
      setBusy(false);
    }
  };

  const getTeamSoldRoster = (teamId: string, teamName: string, teamShort?: string): Player[] => {
    const cleanId = teamId.trim().toLowerCase();
    const cleanName = teamName.trim().toLowerCase();
    const cleanShort = (teamShort ?? '').trim().toLowerCase();
    const matchedTeam = teams.find(
      (t) =>
        (cleanId && t.id.trim().toLowerCase() === cleanId) ||
        (cleanName && t.name.trim().toLowerCase() === cleanName) ||
        (cleanShort && t.shortCode.trim().toLowerCase() === cleanShort)
    );
    const resolvedId = matchedTeam?.id.trim().toLowerCase() ?? cleanId;
    const resolvedName = matchedTeam?.name.trim().toLowerCase() ?? cleanName;

    return players.filter((p) => {
      if (p.auctionStatus !== 'sold') return false;
      const pTeamId = (p.teamId ?? '').trim().toLowerCase();
      const pTeamName = (p.teamName ?? '').trim().toLowerCase();
      return (
        (resolvedId && pTeamId === resolvedId) ||
        (cleanId && pTeamId === cleanId) ||
        (resolvedName && pTeamName === resolvedName) ||
        (cleanName && pTeamName === cleanName)
      );
    });
  };

  const syncTossPlayers = (fixture: MatchFixture, winnerId: string, decision: 'bat' | 'bowl') => {
    const winnerIsA = winnerId === fixture.teamAId;
    const batIsA = (winnerIsA && decision === 'bat') || (!winnerIsA && decision === 'bowl');
    const batRoster = getTeamSoldRoster(
      batIsA ? fixture.teamAId : fixture.teamBId,
      batIsA ? fixture.teamAName : fixture.teamBName,
      batIsA ? fixture.teamAShort : fixture.teamBShort
    );
    const bowlRoster = getTeamSoldRoster(
      batIsA ? fixture.teamBId : fixture.teamAId,
      batIsA ? fixture.teamBName : fixture.teamAName,
      batIsA ? fixture.teamBShort : fixture.teamAShort
    );
    setTossStriker(batRoster[0]?.name ?? '');
    setTossNonStriker(batRoster[1]?.name ?? '');
    setTossBowler(bowlRoster[0]?.name ?? '');
  };

  const openTossModal = (fixture: MatchFixture) => {
    setTossError(null);
    setTossFixture(fixture);
    setTossWinnerId(fixture.teamAId);
    setTossDecision('bat');
    syncTossPlayers(fixture, fixture.teamAId, 'bat');
    if (isAdmin) {
      const firstFreeStaff = eligibleStaffScorers.find(
        (u) => !busyScorerMap.has(u.email.toLowerCase())
      );
      setTossScorerEmail(
        firstFreeStaff ? firstFreeStaff.email.toLowerCase() : BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
      );
    } else {
      setTossScorerEmail(userEmailLower);
    }
  };

  const handleConfirmStartLive = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!isAdmin && !canScorer) || !tossFixture) return;
    setTossError(null);

    const chosenEmail = isAdmin ? tossScorerEmail.trim().toLowerCase() : userEmailLower;
    const isSelfAdmin = isAdmin && chosenEmail === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
    if (!chosenEmail) {
      const msg = 'Please select a staff user (or Admin) to score this live match.';
      setTossError(msg);
      showNotice('err', msg);
      return;
    }
    if (!isSelfAdmin) {
      const busyMatch = busyScorerMap.get(chosenEmail);
      if (busyMatch) {
        const msg = isAdmin
          ? `This staff user is already scoring "${busyMatch.matchTitle}". Each staff user can be assigned to one live match at a time.`
          : `You are already assigned to live match "${busyMatch.matchTitle}". Complete it first before starting another match.`;
        setTossError(msg);
        showNotice('err', msg);
        return;
      }
    }
    const chosenStaff = eligibleStaffScorers.find((u) => u.email.toLowerCase() === chosenEmail);
    const assignedScorerName = isSelfAdmin
      ? 'Admin'
      : isAdmin
        ? chosenStaff?.displayName || chosenEmail
        : appUser?.displayName || user?.displayName || chosenEmail;

    if (
      tossStriker.trim() &&
      tossNonStriker.trim() &&
      tossStriker.trim().toLowerCase() === tossNonStriker.trim().toLowerCase()
    ) {
      const msg = 'Opening Striker and Non-Striker must be two different players.';
      setTossError(msg);
      showNotice('err', msg);
      return;
    }

    const winnerIsA = tossWinnerId === tossFixture.teamAId;
    const winnerName = winnerIsA ? tossFixture.teamAName : tossFixture.teamBName;
    const battingIsA =
      (winnerIsA && tossDecision === 'bat') || (!winnerIsA && tossDecision === 'bowl');

    const battingTeam = battingIsA ? tossFixture.teamAName : tossFixture.teamBName;
    const battingShort = battingIsA ? tossFixture.teamAShort : tossFixture.teamBShort;
    const bowlingTeam = battingIsA ? tossFixture.teamBName : tossFixture.teamAName;
    const bowlingShort = battingIsA ? tossFixture.teamBShort : tossFixture.teamAShort;
    const tossSummary = `${winnerName} won the toss and elected to ${tossDecision === 'bat' ? 'bat' : 'bowl'} first`;

    setBusy(true);
    setFeedback(null);
    try {
      await activateMatchLive(tossFixture, {
        tossSummary,
        battingTeam,
        battingShort,
        bowlingTeam,
        bowlingShort,
        strikerName: tossStriker.trim() || 'Striker',
        nonStrikerName: tossNonStriker.trim() || 'Non-Striker',
        bowlerName: tossBowler.trim() || 'Bowler',
        assignedScorerEmail: chosenEmail,
        assignedScorerName,
      });
      setSelectedScorerMatchId(tossFixture.id);
      setTossError(null);
      setTossFixture(null);
      setTab('scorer');
      showNotice(
        'ok',
        `${tossFixture.teamAName} vs ${tossFixture.teamBName} is now LIVE! Assigned scorer: ${assignedScorerName}.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to start match.';
      setTossError(msg);
      showNotice('err', msg);
    } finally {
      setBusy(false);
    }
  };

  const getPrevOverBowler = (state: LiveScore): string => {
    if (state.legalBalls < 6) return '';
    const completedOverNum = Math.floor(state.legalBalls / 6);
    const curInn = state.inningsNumber || 1;
    const prevBalls = deliveries
      .filter(
        (d) =>
          (d.inningsNumber || 1) === curInn &&
          d.overNumber === completedOverNum &&
          d.bowlerName.trim()
      )
      .sort((a, b) => b.seq - a.seq);
    return prevBalls[0]?.bowlerName.trim() ?? '';
  };

  const isWaitingForNewOverBowler = (state: LiveScore): boolean =>
    state.status !== 'completed' &&
    state.status !== 'innings-break' &&
    state.legalBalls >= 6 &&
    state.legalBalls % 6 === 0 &&
    state.legalBalls < state.oversLimit * 6;

  const isWaitingForNewBatter = (state: LiveScore): boolean =>
    state.status !== 'completed' &&
    state.status !== 'innings-break' &&
    (!state.strikerName.trim() || !state.nonStrikerName.trim());

  const getOutBatterNames = (state: LiveScore): string[] => {
    const curInn = state.inningsNumber || 1;
    return computeBatterStats(deliveries, curInn, true)
      .filter((b) => b.isOut)
      .map((b) => b.name);
  };

  const commitDelivery = async (params: {
    outcome: string;
    runsAdded: number;
    isLegal: boolean;
    isWicket: boolean;
    wicketTypeValue: WicketType;
    dismissedSide?: 'striker' | 'nonStriker';
    bowlerOverride?: string;
    fielderName?: string;
    nextBatterName?: string;
    customCommentary?: string;
    batRunsOverride?: number;
  }) => {
    if (!canScorer) return;
    if (draftLive.status === 'completed') {
      showNotice(
        'err',
        isAdmin
          ? 'This match is already completed. Use "Rollback Last Ball" if it was closed by mistake.'
          : 'This match is already completed.'
      );
      return;
    }
    if (!draftLive.strikerName.trim() || !draftLive.nonStrikerName.trim()) {
      showNotice(
        'err',
        'Please select both Striker and Non-Striker names and save before recording the next ball.'
      );
      return;
    }
    const chosenBowler = (params.bowlerOverride ?? draftLive.bowlerName).trim();
    const prevOverBowler = getPrevOverBowler(draftLive);
    const newOverPending = isWaitingForNewOverBowler(draftLive);
    if (!chosenBowler) {
      const doneOver = Math.floor(draftLive.legalBalls / 6);
      showNotice(
        'err',
        doneOver > 0
          ? `Over ${doneOver} completed! Please select a different bowler${prevOverBowler ? ` (not ${prevOverBowler})` : ''} before recording the next ball.`
          : 'Please select a bowler manually before recording the next ball.'
      );
      return;
    }
    if (
      newOverPending &&
      prevOverBowler &&
      chosenBowler.toLowerCase() === prevOverBowler.toLowerCase()
    ) {
      const doneOver = Math.floor(draftLive.legalBalls / 6);
      showNotice(
        'err',
        `${prevOverBowler} bowled over ${doneOver} and cannot continue the next over. Please select a different bowler for over ${doneOver + 1}.`
      );
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const curInnings = draftLive.inningsNumber || 1;
      const next: LiveScore = { ...draftLive, status: 'live' };
      const preStriker = next.strikerName.trim();
      const preNonStriker = next.nonStrikerName.trim();
      const preBowler = chosenBowler;
      next.bowlerName = preBowler;

      const runsAdded = Math.max(0, Math.round(params.runsAdded));
      const batRuns =
        params.batRunsOverride !== undefined
          ? Math.max(0, Math.round(params.batRunsOverride))
          : params.isLegal && !params.isWicket
            ? runsAdded
            : 0;

      next.runs += runsAdded;
      if (params.wicketTypeValue !== 'run-out') {
        next.bowlerRuns += runsAdded;
      }

      if (params.isLegal) {
        next.legalBalls += 1;
        next.bowlerLegalBalls += 1;
        next.strikerBalls += 1;
      }

      let dismissedBatter = '';
      if (params.isWicket) {
        next.wickets = Math.min(10, next.wickets + 1);
        if (params.wicketTypeValue !== 'run-out') {
          next.bowlerWickets = Math.min(10, next.bowlerWickets + 1);
        }
        dismissedBatter = params.dismissedSide === 'nonStriker' ? preNonStriker : preStriker;
      } else if (batRuns > 0) {
        next.strikerRuns += batRuns;
        if (batRuns === 4 && params.isLegal) next.strikerFours += 1;
        if (batRuns === 6 && params.isLegal) next.strikerSixes += 1;
      }

      const overLabel = formatOvers(next.legalBalls);
      const overNumber = Math.max(
        1,
        Math.floor(Math.max(0, next.legalBalls - (params.isLegal ? 1 : 0)) / 6) + 1
      );
      const ballInOver = params.isLegal ? ((next.legalBalls - 1) % 6) + 1 : next.legalBalls % 6;
      const seq = deliveries.length > 0 ? Math.max(...deliveries.map((d) => d.seq)) + 1 : 1;

      const newDeliveryRecord: Omit<MatchDelivery, 'id' | 'isPublic'> = {
        matchId: next.activeMatchId || '',
        inningsNumber: curInnings,
        overNumber,
        ballInOver,
        overLabel,
        outcome: params.outcome,
        runsAdded,
        isLegal: params.isLegal,
        strikerName: preStriker,
        nonStrikerName: preNonStriker,
        bowlerName: preBowler,
        wicketType: params.wicketTypeValue,
        dismissedBatter,
        fielderName: params.fielderName?.trim() || '',
        commentary: '',
        seq,
        timestampIso: new Date().toISOString(),
      };

      const curInnDeliveries = deliveries.filter((d) => (d.inningsNumber || 1) === curInnings);
      const updatedBowlerRows = computeBowlerStats(
        [
          ...curInnDeliveries,
          {
            inningsNumber: curInnings,
            overNumber,
            bowlerName: preBowler,
            runsAdded,
            isLegal: params.isLegal,
            wicketType: params.wicketTypeValue,
          },
        ],
        curInnings,
        true
      );
      const own = updatedBowlerRows.find(
        (r) => r.name.trim().toLowerCase() === preBowler.toLowerCase()
      );
      if (own) {
        next.bowlerLegalBalls = own.legalBalls;
        next.bowlerMaidens = own.maidens;
        next.bowlerRuns = own.runs;
        next.bowlerWickets = own.wickets;
      }

      const textNote =
        params.customCommentary?.trim() ||
        commentaryInput.trim() ||
        `${overLabel} — ${preBowler} to ${preStriker}, ${
          params.isWicket
            ? 'WICKET!'
            : params.outcome.startsWith('Wd')
              ? `wide, ${runsAdded} extra${runsAdded === 1 ? '' : 's'}.`
              : params.outcome.startsWith('Nb')
                ? `no ball, ${runsAdded} extra${runsAdded === 1 ? '' : 's'}.`
                : runsAdded === 0
                  ? 'no run.'
                  : `${runsAdded} run${runsAdded === 1 ? '' : 's'}.`
        }`;
      newDeliveryRecord.commentary = textNote;

      next.recentBalls = [...next.recentBalls, params.outcome].slice(-12);
      next.lastCommentary = textNote;
      next.commentaryLog = [textNote, ...next.commentaryLog].slice(0, 12);

      // Check innings/match end conditions
      const inningsOversDone = next.legalBalls >= next.oversLimit * 6;
      const inningsAllOut = next.wickets >= 10;
      const isFirstInningsComplete =
        curInnings === 1 && next.target === 0 && (inningsOversDone || inningsAllOut);

      let isMatchCompleted = false;
      if (next.target > 0) {
        const needed = next.target - next.runs;
        const left = Math.max(0, next.oversLimit * 6 - next.legalBalls);
        if (needed <= 0) {
          isMatchCompleted = true;
          next.status = 'completed';
          const wktsLeft = Math.max(0, 10 - next.wickets);
          next.statusNote = `${next.battingTeam} won by ${wktsLeft} wicket${wktsLeft === 1 ? '' : 's'}`;
        } else if (inningsAllOut || left === 0) {
          isMatchCompleted = true;
          next.status = 'completed';
          if (next.runs === next.target - 1) {
            next.statusNote = 'Match Tied!';
          } else {
            const margin = Math.max(0, needed - 1);
            next.statusNote = `${next.bowlingTeam} won by ${margin} run${margin === 1 ? '' : 's'}`;
          }
        } else {
          next.statusNote = `${next.battingTeam} need ${needed} runs in ${left} balls`;
        }
      } else {
        next.statusNote = `${next.battingTeam} ${next.runs}/${next.wickets} (${overLabel}/${next.oversLimit} ov)`;
      }

      // Handle wicket batter replacement or clearing (forces selection before continuing)
      let waitingForNextBatter = false;
      if (params.isWicket && !isFirstInningsComplete && !isMatchCompleted) {
        const nextName = params.nextBatterName?.trim() || '';
        if (params.dismissedSide === 'nonStriker') {
          next.nonStrikerName = nextName;
          next.nonStrikerRuns = 0;
          next.nonStrikerBalls = 0;
          next.nonStrikerFours = 0;
          next.nonStrikerSixes = 0;
        } else {
          next.strikerName = nextName;
          next.strikerRuns = 0;
          next.strikerBalls = 0;
          next.strikerFours = 0;
          next.strikerSixes = 0;
        }
        waitingForNextBatter = !nextName;
      }

      // Auto-swap strike: odd runs swap; dot/even on last legal ball of over swaps; odd on last legal ball keeps same striker
      const runsForSwap = params.isLegal ? runsAdded : Math.max(0, runsAdded - 1);
      const shouldSwapForRuns = !params.isWicket && runsForSwap % 2 === 1;
      const shouldSwapForOver = params.isLegal && next.legalBalls % 6 === 0;
      if (!isFirstInningsComplete && !isMatchCompleted && shouldSwapForRuns !== shouldSwapForOver) {
        const tmp = {
          n: next.strikerName,
          r: next.strikerRuns,
          b: next.strikerBalls,
          f: next.strikerFours,
          s: next.strikerSixes,
        };
        next.strikerName = next.nonStrikerName;
        next.strikerRuns = next.nonStrikerRuns;
        next.strikerBalls = next.nonStrikerBalls;
        next.strikerFours = next.nonStrikerFours;
        next.strikerSixes = next.nonStrikerSixes;
        next.nonStrikerName = tmp.n;
        next.nonStrikerRuns = tmp.r;
        next.nonStrikerBalls = tmp.b;
        next.nonStrikerFours = tmp.f;
        next.nonStrikerSixes = tmp.s;
      }

      const overCompleted =
        !isFirstInningsComplete &&
        !isMatchCompleted &&
        shouldSwapForOver &&
        next.legalBalls < next.oversLimit * 6;
      if (overCompleted) {
        next.bowlerName = '';
        next.statusNote = `Over ${overNumber} completed — select next bowler (not ${preBowler}) · ${next.battingTeam} ${next.runs}/${next.wickets}`.slice(
          0,
          180
        );
      }

      // Auto transition 1st innings -> Innings Break & 2nd innings team swap
      let liveToPersist: LiveScore = next;
      if (isFirstInningsComplete) {
        const firstSummary = `${next.battingTeam} ${next.runs}/${next.wickets} (${overLabel} ov)`.slice(0, 80);
        const targetScore = next.runs + 1;
        const newBatTeam = next.bowlingTeam;
        const newBatShort = next.bowlingShort;
        const newBowlTeam = next.battingTeam;
        const newBowlShort = next.battingShort;
        const breakMsg = `Innings Break! ${firstSummary}. Target ${targetScore} for ${newBatTeam}. Select openers & bowler for 2nd innings.`.slice(
          0,
          240
        );
        liveToPersist = {
          ...next,
          status: 'innings-break',
          statusNote: `Innings Break · Target ${targetScore} for ${newBatTeam} (${next.oversLimit} ov)`.slice(0, 180),
          inningsNumber: 2,
          target: targetScore,
          firstInningsSummary: firstSummary,
          battingTeam: newBatTeam,
          battingShort: newBatShort,
          bowlingTeam: newBowlTeam,
          bowlingShort: newBowlShort,
          runs: 0,
          wickets: 0,
          legalBalls: 0,
          strikerName: '',
          strikerRuns: 0,
          strikerBalls: 0,
          strikerFours: 0,
          strikerSixes: 0,
          nonStrikerName: '',
          nonStrikerRuns: 0,
          nonStrikerBalls: 0,
          nonStrikerFours: 0,
          nonStrikerSixes: 0,
          bowlerName: '',
          bowlerLegalBalls: 0,
          bowlerMaidens: 0,
          bowlerRuns: 0,
          bowlerWickets: 0,
          recentBalls: [],
          lastCommentary: breakMsg,
          commentaryLog: [breakMsg, ...next.commentaryLog].slice(0, 12),
        };
      }

      await recordDeliveryAndScore(
        liveToPersist,
        newDeliveryRecord,
        isAdmin,
        isFirstInningsComplete
      );

      setDraftLive(liveToPersist);
      setCommentaryInput('');
      setWicketOpen(false);
      setWicketFielder('');
      setWicketNextBatter('');
      setWicketRuns('0');
      setWicketCommTouched(false);

      if (isFirstInningsComplete) {
        showNotice(
          'ok',
          `1st Innings complete (${liveToPersist.firstInningsSummary})! Auto-switched to 2nd Innings: ${liveToPersist.battingTeam} need ${liveToPersist.target}. Select openers and bowler to begin.`
        );
      } else if (isMatchCompleted) {
        const fixture = matches.find((m) => m.id === liveToPersist.activeMatchId);
        if (fixture) {
          try {
            const monthYear = new Date().toLocaleString(undefined, {
              month: 'long',
              year: 'numeric',
            });
            const allDeliveriesWithLast: MatchDelivery[] = [
              ...deliveries,
              {
                ...newDeliveryRecord,
                id: `temp-${seq}`,
                isPublic: true,
              },
            ];
            const result = await completeMatchAndSyncStats(
              fixture,
              liveToPersist,
              players,
              allDeliveriesWithLast,
              profile.name,
              monthYear
            );
            setDraftLive({
              ...liveToPersist,
              status: 'completed',
              statusNote: result.resultSummary.slice(0, 180),
            });
            showNotice(
              'ok',
              `Match completed! ${result.resultSummary} (Synced stats for ${result.syncedCount} player${result.syncedCount === 1 ? '' : 's'}).`
            );
          } catch (syncErr) {
            showNotice(
              'err',
              `Match finished (${liveToPersist.statusNote}), but auto-syncing player stats failed: ${syncErr instanceof Error ? syncErr.message : 'Please try Complete Match & Sync Stats.'}`
            );
          }
        } else {
          showNotice('ok', `Match completed! ${liveToPersist.statusNote}`);
        }
      } else if (overCompleted && waitingForNextBatter) {
        showNotice(
          'ok',
          `Over ${overNumber} completed & WICKET! Select next batter and a different bowler (not ${preBowler}) before continuing.`
        );
      } else if (waitingForNextBatter) {
        showNotice(
          'ok',
          `Wicket recorded (${dismissedBatter} out)! Please select the next batter name and save before recording the next ball.`
        );
      } else if (overCompleted) {
        const strikeInfo = liveToPersist.strikerName
          ? ` ${liveToPersist.strikerName} on strike.`
          : '';
        showNotice(
          'ok',
          `Over ${overNumber} completed! Recorded ${params.outcome} (${liveToPersist.battingShort} ${liveToPersist.runs}/${liveToPersist.wickets}).${strikeInfo} Select another bowler (not ${preBowler}) for over ${overNumber + 1}.`
        );
      } else {
        showNotice(
          'ok',
          `Recorded ${params.outcome} · ${liveToPersist.battingShort} ${liveToPersist.runs}/${liveToPersist.wickets} (${overLabel})`
        );
      }
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Unable to save ball.');
    } finally {
      setBusy(false);
    }
  };

  const applyBall = async (ball: '0' | '1' | '2' | '3' | '4' | '6' | 'W' | 'Wd' | 'Nb') => {
    if (!canScorer) return;
    if (draftLive.status === 'completed') {
      showNotice(
        'err',
        isAdmin
          ? 'This match is completed. Use "Rollback Last Ball" if closed by mistake.'
          : 'This match is completed.'
      );
      return;
    }
    if (!draftLive.strikerName.trim() || !draftLive.nonStrikerName.trim()) {
      showNotice(
        'err',
        'Please select both Striker and Non-Striker names and save before recording the next ball.'
      );
      return;
    }
    const currentBowler = draftLive.bowlerName.trim();
    const prevOverBowler = getPrevOverBowler(draftLive);
    const newOverPending = isWaitingForNewOverBowler(draftLive);
    if (!currentBowler) {
      const doneOver = Math.floor(draftLive.legalBalls / 6);
      showNotice(
        'err',
        doneOver > 0
          ? `Over ${doneOver} completed! Please select a different bowler${prevOverBowler ? ` (not ${prevOverBowler})` : ''} before recording the next ball.`
          : 'Please select a bowler manually before recording the next ball.'
      );
      return;
    }
    if (
      newOverPending &&
      prevOverBowler &&
      currentBowler.toLowerCase() === prevOverBowler.toLowerCase()
    ) {
      const doneOver = Math.floor(draftLive.legalBalls / 6);
      showNotice(
        'err',
        `${prevOverBowler} bowled over ${doneOver} and cannot continue the next over. Please select a different bowler for over ${doneOver + 1}.`
      );
      return;
    }
    if (ball === 'W') {
      setWicketType('caught');
      setWicketDismissedSide('striker');
      setWicketBowler(draftLive.bowlerName || '');
      setWicketFielder('');
      setWicketRuns('0');
      setWicketNextBatter('');
      setWicketCommTouched(false);
      setWicketOpen(true);
      return;
    }
    const isExtra = ball === 'Wd' || ball === 'Nb';
    const runsAdded =
      ball === 'Wd' || ball === 'Nb' || ball === '1'
        ? 1
        : ball === '2'
          ? 2
          : ball === '3'
            ? 3
            : ball === '4'
              ? 4
              : ball === '6'
                ? 6
                : 0;
    await commitDelivery({
      outcome: ball,
      runsAdded,
      isLegal: !isExtra,
      isWicket: false,
      wicketTypeValue: 'none',
    });
  };

  const handleAddExtraRuns = async (kind: 'run' | 'Wd' | 'Nb', amount: number) => {
    const safeRuns = Math.max(0, Math.min(12, Math.round(amount)));
    if (kind === 'run') {
      if (safeRuns === 0) return;
      await commitDelivery({
        outcome: String(safeRuns),
        runsAdded: safeRuns,
        isLegal: true,
        isWicket: false,
        wicketTypeValue: 'none',
        batRunsOverride: safeRuns,
      });
    } else {
      const total = 1 + safeRuns;
      const label = safeRuns > 0 ? `${kind}+${safeRuns}` : kind;
      await commitDelivery({
        outcome: label,
        runsAdded: total,
        isLegal: false,
        isWicket: false,
        wicketTypeValue: 'none',
        batRunsOverride: 0,
      });
    }
  };

  const handleConfirmWicket = async (e: React.FormEvent) => {
    e.preventDefault();
    const extraR = Math.max(0, Math.min(6, Math.round(Number(wicketRuns) || 0)));
    const outcome = extraR > 0 ? `W+${extraR}` : 'W';
    await commitDelivery({
      outcome,
      runsAdded: extraR,
      isLegal: true,
      isWicket: true,
      wicketTypeValue: wicketType,
      dismissedSide: wicketDismissedSide,
      bowlerOverride: wicketBowler || draftLive.bowlerName,
      fielderName: wicketFielder,
      nextBatterName: wicketNextBatter,
      customCommentary: wicketCommentary,
      batRunsOverride: 0,
    });
  };

  const isOpeningMessage = (text: string) => {
    const trimmed = text.trim();
    return trimmed.length === 0 || trimmed.startsWith('Match started!');
  };

  const formatOpeningMessage = (
    state: LiveScore,
    striker: string,
    nonStriker: string,
    bowler: string
  ) =>
    `Match started! ${state.tossSummary || 'Toss completed'}. Openers: ${striker} & ${nonStriker}. First over by ${bowler}.`.slice(
      0,
      240
    );

  const buildSyncedLatestMessage = (
    state: LiveScore,
    striker: string,
    nonStriker: string,
    bowler: string,
    reason: 'players' | 'swap'
  ) => {
    if (isOpeningMessage(state.lastCommentary) || (state.legalBalls === 0 && state.recentBalls.length === 0)) {
      return formatOpeningMessage(state, striker, nonStriker, bowler);
    }
    if (reason === 'swap') {
      return `Strike swapped: ${striker} is now on strike, ${nonStriker} at non-striker end.`.slice(0, 240);
    }
    return `Crease updated: ${striker} & ${nonStriker} batting, ${bowler} bowling.`.slice(0, 240);
  };

  const handleCreaseFieldChange = (
    field: 'strikerName' | 'nonStrikerName' | 'bowlerName',
    value: string
  ) => {
    setDraftLive((prev) => {
      const next = { ...prev, [field]: value };
      if (!latestMsgManual) {
        const s = next.strikerName.trim() || 'Striker';
        const ns = next.nonStrikerName.trim() || 'Non-Striker';
        const bw = next.bowlerName.trim() || 'Bowler';
        next.lastCommentary = buildSyncedLatestMessage(prev, s, ns, bw, 'players');
        if (prev.legalBalls === 0 && prev.recentBalls.length === 0 && prev.commentaryLog.length <= 1) {
          next.commentaryLog = [next.lastCommentary];
        }
      }
      return next;
    });
  };

  const handleSavePlayersOnCrease = async () => {
    if (!canScorer) return;
    const prevLive = draftLive;
    const s = draftLive.strikerName.trim();
    const ns = draftLive.nonStrikerName.trim();
    const bw = draftLive.bowlerName.trim();
    if (!s || !ns) {
      showNotice('err', 'Please select both Striker and Non-Striker names before saving.');
      return;
    }
    if (s.toLowerCase() === ns.toLowerCase()) {
      showNotice('err', 'Striker and Non-Striker must be two different players.');
      return;
    }
    const prevOverBowler = getPrevOverBowler(draftLive);
    if (
      isWaitingForNewOverBowler(draftLive) &&
      prevOverBowler &&
      bw &&
      bw.toLowerCase() === prevOverBowler.toLowerCase()
    ) {
      const doneOver = Math.floor(draftLive.legalBalls / 6);
      showNotice(
        'err',
        `${prevOverBowler} bowled over ${doneOver} and cannot continue the next over. Please select a different bowler for over ${doneOver + 1}.`
      );
      return;
    }
    const curInn = draftLive.inningsNumber || 1;
    const batterRows = computeBatterStats(deliveries, curInn, true);
    const sRow = batterRows.find((r) => r.name.trim().toLowerCase() === s.toLowerCase());
    const nsRow = batterRows.find((r) => r.name.trim().toLowerCase() === ns.toLowerCase());
    const bowlerStatsForSelection =
      deliveries.length > 0 && bw
        ? computeBowlerStats(deliveries, curInn, true).find(
            (r) => r.name.trim().toLowerCase() === bw.toLowerCase()
          )
        : undefined;
    const nextCommentary = latestMsgManual
      ? draftLive.lastCommentary.trim().slice(0, 240)
      : buildSyncedLatestMessage(draftLive, s, ns, bw || 'TBD', 'players');
    const nextLog =
      draftLive.legalBalls === 0 &&
      draftLive.recentBalls.length === 0 &&
      draftLive.commentaryLog.length <= 1 &&
      nextCommentary
        ? [nextCommentary]
        : draftLive.commentaryLog;
    if (
      draftLive.status === 'innings-break' &&
      (draftLive.inningsNumber || 1) === 1 &&
      (draftLive.legalBalls >= draftLive.oversLimit * 6 || draftLive.wickets >= 10)
    ) {
      showNotice(
        'err',
        '1st Innings is finished. Click "Switch to 2nd Innings" above to swap teams and set the target first.'
      );
      return;
    }
    const resumingFromBreak = draftLive.status === 'innings-break' && Boolean(s && ns && bw);
    const updated: LiveScore = {
      ...draftLive,
      status: resumingFromBreak ? 'live' : draftLive.status,
      statusNote: resumingFromBreak
        ? `${draftLive.battingTeam} ${draftLive.runs}/${draftLive.wickets} (${formatOvers(draftLive.legalBalls)}/${draftLive.oversLimit} ov)${draftLive.target > 0 ? ` · Target ${draftLive.target}` : ''}`.slice(0, 180)
        : draftLive.statusNote,
      strikerName: s,
      strikerRuns: sRow?.runs ?? 0,
      strikerBalls: sRow?.balls ?? 0,
      strikerFours: sRow?.fours ?? 0,
      strikerSixes: sRow?.sixes ?? 0,
      nonStrikerName: ns,
      nonStrikerRuns: nsRow?.runs ?? 0,
      nonStrikerBalls: nsRow?.balls ?? 0,
      nonStrikerFours: nsRow?.fours ?? 0,
      nonStrikerSixes: nsRow?.sixes ?? 0,
      bowlerName: bw,
      ...(deliveries.length > 0
        ? {
            bowlerLegalBalls: bowlerStatsForSelection?.legalBalls ?? 0,
            bowlerMaidens: bowlerStatsForSelection?.maidens ?? 0,
            bowlerRuns: bowlerStatsForSelection?.runs ?? 0,
            bowlerWickets: bowlerStatsForSelection?.wickets ?? 0,
          }
        : {}),
      lastCommentary: nextCommentary,
      commentaryLog: nextLog,
    };
    setDraftLive(updated);
    setBusy(true);
    setFeedback(null);
    try {
      if (isAdmin) {
        await saveLiveScore(updated);
      } else {
        await updateLiveScoreScoring(updated);
      }
      setLatestMsgManual(false);
      showNotice('ok', 'Saved player names and latest update message.');
    } catch (err) {
      setDraftLive(prevLive);
      showNotice('err', err instanceof Error ? err.message : 'Could not save player names.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartSecondInnings = async () => {
    if (!canScorer) return;
    if ((draftLive.inningsNumber || 1) !== 1) return;
    const prevLive = draftLive;
    const firstSummary = `${draftLive.battingTeam} ${draftLive.runs}/${draftLive.wickets} (${formatOvers(draftLive.legalBalls)} ov)`.slice(0, 80);
    const targetScore = draftLive.runs + 1;
    const newBatTeam = draftLive.bowlingTeam;
    const newBatShort = draftLive.bowlingShort;
    const newBowlTeam = draftLive.battingTeam;
    const newBowlShort = draftLive.battingShort;
    const breakMsg = `Innings Break! ${firstSummary}. Target ${targetScore} for ${newBatTeam}. Select openers & bowler for 2nd innings.`.slice(
      0,
      240
    );
    const next: LiveScore = {
      ...draftLive,
      status: 'innings-break',
      statusNote: `Innings Break · Target ${targetScore} for ${newBatTeam} (${draftLive.oversLimit} ov)`.slice(0, 180),
      inningsNumber: 2,
      target: targetScore,
      firstInningsSummary: firstSummary,
      battingTeam: newBatTeam,
      battingShort: newBatShort,
      bowlingTeam: newBowlTeam,
      bowlingShort: newBowlShort,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      strikerName: '',
      strikerRuns: 0,
      strikerBalls: 0,
      strikerFours: 0,
      strikerSixes: 0,
      nonStrikerName: '',
      nonStrikerRuns: 0,
      nonStrikerBalls: 0,
      nonStrikerFours: 0,
      nonStrikerSixes: 0,
      bowlerName: '',
      bowlerLegalBalls: 0,
      bowlerMaidens: 0,
      bowlerRuns: 0,
      bowlerWickets: 0,
      recentBalls: [],
      lastCommentary: breakMsg,
      commentaryLog: [breakMsg, ...draftLive.commentaryLog].slice(0, 12),
    };
    setDraftLive(next);
    setBusy(true);
    setFeedback(null);
    try {
      if (isAdmin) {
        await saveLiveScore(next);
      } else {
        await updateLiveScoreScoring(next, true);
      }
      setLatestMsgManual(false);
      showNotice(
        'ok',
        `Switched to 2nd Innings! Target ${targetScore} for ${newBatTeam}. Select openers & bowler below and save.`
      );
    } catch (err) {
      setDraftLive(prevLive);
      showNotice('err', err instanceof Error ? err.message : 'Could not switch to 2nd innings.');
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteActiveMatch = async () => {
    if (!isAdmin) return;
    const fixture = matches.find((m) => m.id === draftLive.activeMatchId);
    if (!fixture) {
      showNotice('err', 'No linked scheduled match found for the current live scoreboard.');
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const monthYear = new Date().toLocaleString(undefined, { month: 'long', year: 'numeric' });
      const result = await completeMatchAndSyncStats(
        fixture,
        draftLive,
        players,
        deliveries,
        profile.name,
        monthYear
      );
      setDraftLive({
        ...draftLive,
        status: 'completed',
        statusNote: result.resultSummary.slice(0, 180),
      });
      showNotice(
        'ok',
        `Match completed! ${result.resultSummary} · Synced stats & rankings for ${result.syncedCount} player(s).`
      );
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to complete match.');
    } finally {
      setBusy(false);
    }
  };

  const handleRollbackLastBall = async () => {
    if (!isAdmin) return;
    if (deliveries.length === 0) {
      showNotice('err', 'No recorded deliveries to rollback.');
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const fixture = matches.find((m) => m.id === draftLive.activeMatchId);
      const res = await rollbackLastDelivery(draftLive, deliveries, fixture);
      setDraftLive(res.nextLive);
      setConfirmRollback(false);
      showNotice(
        'ok',
        `Rolled back ${res.removedDelivery.overLabel} (${res.removedDelivery.outcome})${res.revertedInnings ? ' and returned to 1st Innings' : ''}${res.reopenedMatch ? ' and reopened match' : ''}. You can now save the corrected ball.`
      );
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to rollback last ball.');
    } finally {
      setBusy(false);
    }
  };

  const selectedAuctionTeam = teams.find((t) => t.id === auctionTeamId);
  const selectedAuctionPlayer = players.find((p) => p.id === auctionPlayerId);

  const battingRoster = getTeamSoldRoster('', draftLive.battingTeam, draftLive.battingShort);
  const bowlingRoster = getTeamSoldRoster('', draftLive.bowlingTeam, draftLive.bowlingShort);
  const battingNameOptions = battingRoster.length > 0 ? battingRoster : players;
  const bowlingNameOptions = bowlingRoster.length > 0 ? bowlingRoster : players;

  const tossWinnerIsA = tossFixture ? tossWinnerId === tossFixture.teamAId : true;
  const tossBatIsA = tossFixture
    ? (tossWinnerIsA && tossDecision === 'bat') || (!tossWinnerIsA && tossDecision === 'bowl')
    : true;
  const tossBatTeamId = tossFixture ? (tossBatIsA ? tossFixture.teamAId : tossFixture.teamBId) : '';
  const tossBatTeamName = tossFixture ? (tossBatIsA ? tossFixture.teamAName : tossFixture.teamBName) : '';
  const tossBatTeamShort = tossFixture ? (tossBatIsA ? tossFixture.teamAShort : tossFixture.teamBShort) : '';
  const tossBowlTeamId = tossFixture ? (tossBatIsA ? tossFixture.teamBId : tossFixture.teamAId) : '';
  const tossBowlTeamName = tossFixture ? (tossBatIsA ? tossFixture.teamBName : tossFixture.teamAName) : '';
  const tossBowlTeamShort = tossFixture ? (tossBatIsA ? tossFixture.teamBShort : tossFixture.teamAShort) : '';

  const tossBatRoster = tossFixture
    ? getTeamSoldRoster(tossBatTeamId, tossBatTeamName, tossBatTeamShort)
    : [];
  const tossBowlRoster = tossFixture
    ? getTeamSoldRoster(tossBowlTeamId, tossBowlTeamName, tossBowlTeamShort)
    : [];
  const tossBatOptions = tossBatRoster.length > 0 ? tossBatRoster : players;
  const tossBowlOptions = tossBowlRoster.length > 0 ? tossBowlRoster : players;

  const currentInningsDeliveriesForScorer = deliveries.filter(
    (d) => (d.inningsNumber || 1) === (draftLive.inningsNumber || 1)
  );
  const scorerOverGroups =
    currentInningsDeliveriesForScorer.length > 0
      ? groupOutcomesByOver(
          currentInningsDeliveriesForScorer.map((d) => ({ outcome: d.outcome, isLegal: d.isLegal }))
        )
      : groupOutcomesByOver(draftLive.recentBalls.map((b) => ({ outcome: b })));
  const activeBowlerHeaderStats = (() => {
    const bwName = draftLive.bowlerName.trim();
    if (currentInningsDeliveriesForScorer.length === 0) {
      return {
        wickets: draftLive.bowlerWickets,
        runs: draftLive.bowlerRuns,
        legalBalls: draftLive.bowlerLegalBalls,
      };
    }
    if (!bwName) {
      return { wickets: 0, runs: 0, legalBalls: 0 };
    }
    const found = computeBowlerStats(
      currentInningsDeliveriesForScorer,
      draftLive.inningsNumber || 1,
      true
    ).find((r) => r.name.trim().toLowerCase() === bwName.toLowerCase());
    return found ?? { wickets: 0, runs: 0, legalBalls: 0 };
  })();
  const prevOverBowlerName = getPrevOverBowler(draftLive);
  const newOverBowlerRequired = isWaitingForNewOverBowler(draftLive);
  const bowlerRepeatedFromPrevOver = Boolean(
    newOverBowlerRequired &&
      prevOverBowlerName &&
      draftLive.bowlerName.trim() &&
      draftLive.bowlerName.trim().toLowerCase() === prevOverBowlerName.toLowerCase()
  );
  const bowlerNeedsAttention =
    draftLive.status !== 'completed' &&
    (!draftLive.bowlerName.trim() || bowlerRepeatedFromPrevOver);
  const strikerNeedsAttention =
    draftLive.status !== 'completed' && !draftLive.strikerName.trim();
  const nonStrikerNeedsAttention =
    draftLive.status !== 'completed' && !draftLive.nonStrikerName.trim();
  const batterNeedsAttention = isWaitingForNewBatter(draftLive);
  const outBatterNames = getOutBatterNames(draftLive);

  return (
    <div
      className="fixed inset-0 z-50 bg-white w-full h-dvh flex flex-col overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Manage League"
    >
      <div className="border-b border-[#DCE3DE] bg-white z-10 shrink-0 w-full">
        <div className="max-w-[1100px] w-full mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#141E1A]">
            Manage League &amp; Auction
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close manager view"
            className="w-10 h-10 inline-flex items-center justify-center rounded-md text-[#4B5B54] hover:text-[#141E1A] hover:bg-[#F1F4F2] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {feedback && (
        <div className="max-w-[1100px] w-full mx-auto px-4 sm:px-6 pt-3 shrink-0">
          <div
            className={`px-3.5 py-2.5 text-xs rounded-md border flex items-center justify-between gap-3 ${
              feedback.type === 'ok'
                ? 'bg-[#EEF6F2] border-[#BDD8C9] text-[#124E36]'
                : 'bg-[#FDF2F2] border-[#EFC6C6] text-[#9E2A2B]'
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              aria-label="Dismiss message"
              className="p-0.5 hover:opacity-70 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {!user ? (
        <div className="flex-1 min-h-0 overflow-y-auto scroll-pane w-full bg-[#F6F8F6]">
          <div className="max-w-md w-full mx-auto px-4 sm:px-6 py-16 sm:py-24">
            <div className="bg-white border border-[#DCE3DE] rounded-xl p-6 sm:p-8 space-y-5 text-center">
              <div className="space-y-1.5">
                <h3 className="font-display text-3xl font-bold tracking-tight text-[#141E1A]">
                  Sign In
                </h3>
                <p className="text-xs text-[#4B5B54]">
                  Sign in with your authorized Google account to manage assigned menus.
                </p>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={handleSignIn}
                className="w-full py-2.5 px-4 text-sm font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                Sign in with Google
              </button>
            </div>
          </div>
        </div>
      ) : visibleTabs.length === 0 ? (
        <div className="flex-1 min-h-0 overflow-y-auto scroll-pane w-full bg-[#F6F8F6]">
          <div className="max-w-md w-full mx-auto px-4 sm:px-6 py-16">
            <div className="bg-white border border-[#DCE3DE] rounded-xl p-6 text-center space-y-2">
              <p className="font-display text-xl font-bold text-[#141E1A]">
                No menu access assigned
              </p>
              <p className="text-xs text-[#4B5B54]">
                Contact the league admin to authorize{' '}
                <strong className="font-mono text-[#141E1A]">{user.email}</strong> under Users &amp; Access.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Navigation tabs */}
          <div className="border-b border-[#DCE3DE] shrink-0 w-full bg-white">
            <div className="max-w-[1100px] w-full mx-auto px-3 sm:px-6 pt-1 flex items-center gap-1 overflow-x-auto overflow-y-hidden no-scrollbar">
              {visibleTabs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setFeedback(null);
                    setTab(item.id);
                  }}
                  className={`px-3 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[42px] ${
                    tab === item.id
                      ? 'border-[#124E36] text-[#141E1A]'
                      : 'border-transparent text-[#4B5B54] hover:text-[#141E1A]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto scroll-pane w-full">
            <div className="max-w-[1100px] w-full mx-auto px-4 sm:px-6 py-6 pb-16 space-y-6">
              {/* 1. TEAMS */}
              {tab === 'teams' && canTeams && (
            <div className="space-y-6">
              <form onSubmit={handleCreateTeam} className="space-y-3 pb-6 border-b border-[#DCE3DE]">
                <p className="text-xs font-medium text-[#141E1A]">
                  Create franchise team & add auction points
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    required
                    disabled={!canTeams}
                    value={newTeamName}
                    onChange={(e) => setNewTeamName(e.target.value)}
                    placeholder="Team name (e.g. Challengers11)"
                    className="sm:col-span-2 px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
                  />
                  <input
                    disabled={!canTeams}
                    value={newTeamCode}
                    onChange={(e) => setNewTeamCode(e.target.value)}
                    placeholder="Code (CH11)"
                    maxLength={6}
                    className="px-3 py-2 text-sm font-mono uppercase border border-[#DCE3DE] rounded-md text-[#141E1A]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    disabled={!canTeams}
                    value={newTeamOwner}
                    onChange={(e) => setNewTeamOwner(e.target.value)}
                    placeholder="Owner / Captain name"
                    className="px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
                  />
                  <input
                    type="number"
                    min={0}
                    required
                    disabled={!canTeams}
                    value={newTeamPoints}
                    onChange={(e) => setNewTeamPoints(e.target.value)}
                    placeholder="Starting points (e.g. 10000)"
                    className="px-3 py-2 text-sm font-mono tabular-nums border border-[#DCE3DE] rounded-md text-[#141E1A]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!canTeams || busy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Create Team
                </button>
              </form>

              <ul className="divide-y divide-[#EDF1EE]">
                {teams.map((t) => {
                  const isTeamActive = t.active !== false;
                  return (
                  <li key={t.id} className={`py-3 space-y-3 text-sm ${isTeamActive ? '' : 'opacity-75'}`}>
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="font-medium text-[#141E1A] flex flex-wrap items-center gap-2">
                          <span>
                            {t.name}{' '}
                            <span className="font-mono text-xs text-[#64756D]">({t.shortCode})</span>
                          </span>
                          <span
                            className={`text-[11px] font-medium px-2 py-0.5 rounded-sm border ${
                              isTeamActive
                                ? 'bg-[#ECF7F1] border-[#BFE0CE] text-[#124E36]'
                                : 'bg-[#F4F6F5] border-[#DCE3DE] text-[#64756D]'
                            }`}
                          >
                            {isTeamActive ? 'Active' : 'Inactive'}
                          </span>
                        </p>
                        <p className="text-xs text-[#4B5B54] font-mono tabular-nums">
                          Owner: {t.ownerName} · Credit: {t.remainingPoints.toLocaleString()} / {t.totalPoints.toLocaleString()} pts · {t.playersCount} players
                        </p>
                      </div>
                      {isAdmin && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              setFeedback(null);
                              try {
                                const nextActive = !isTeamActive;
                                await saveTeam({ ...t, active: nextActive });
                                showNotice(
                                  'ok',
                                  nextActive
                                    ? `${t.name} is now Active and available in the Auction.`
                                    : `${t.name} marked Inactive and hidden from the Auction.`
                                );
                              } catch (err) {
                                showNotice(
                                  'err',
                                  err instanceof Error ? err.message : 'Could not update team status.'
                                );
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className={`px-2.5 py-1 text-[11px] font-medium rounded-md border cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                              isTeamActive
                                ? 'border-[#CBD5CE] bg-white text-[#4B5B54] hover:border-[#9E2A2B] hover:text-[#9E2A2B]'
                                : 'border-[#124E36] bg-[#ECF7F1] text-[#124E36] hover:bg-[#124E36] hover:text-white'
                            }`}
                          >
                            {isTeamActive ? 'Set Inactive' : 'Set Active'}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              setEditingTeam(editingTeam?.id === t.id ? null : { ...t })
                            }
                            aria-label={`Edit ${t.name}`}
                            className="p-2 text-[#4B5B54] hover:text-[#124E36] cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {isLiveSynced && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await removeTeam(t.id);
                                  if (editingTeam?.id === t.id) setEditingTeam(null);
                                  showNotice('ok', `Deleted team ${t.name}.`);
                                } catch (err) {
                                  showNotice('err', err instanceof Error ? err.message : 'Delete failed.');
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              aria-label={`Delete ${t.name}`}
                              className="p-2 text-[#4B5B54] hover:text-[#9E2A2B] cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {isAdmin && editingTeam?.id === t.id && (
                      <form
                        onSubmit={handleSaveTeamEdit}
                        className="p-3 rounded-md bg-[#F6F8F6] border border-[#DCE3DE] space-y-2.5"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            required
                            disabled={busy}
                            value={editingTeam.name}
                            onChange={(e) => setEditingTeam({ ...editingTeam, name: e.target.value })}
                            placeholder="Team name"
                            className="sm:col-span-2 px-2.5 py-1.5 text-xs border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                          />
                          <input
                            required
                            maxLength={6}
                            disabled={busy}
                            value={editingTeam.shortCode}
                            onChange={(e) => setEditingTeam({ ...editingTeam, shortCode: e.target.value })}
                            placeholder="Code"
                            className="px-2.5 py-1.5 text-xs font-mono uppercase border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                          />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            disabled={busy}
                            value={editingTeam.ownerName}
                            onChange={(e) => setEditingTeam({ ...editingTeam, ownerName: e.target.value })}
                            placeholder="Owner / Captain name"
                            className="px-2.5 py-1.5 text-xs border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                          />
                          <input
                            type="number"
                            min={Math.max(0, t.totalPoints - t.remainingPoints)}
                            required
                            disabled={busy}
                            value={editingTeam.totalPoints}
                            onChange={(e) =>
                              setEditingTeam({ ...editingTeam, totalPoints: Number(e.target.value) })
                            }
                            placeholder="Total purse points"
                            className="px-2.5 py-1.5 text-xs font-mono tabular-nums border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                          />
                        </div>
                        <label className="inline-flex items-center gap-2 text-xs text-[#141E1A] cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={busy}
                            checked={editingTeam.active !== false}
                            onChange={(e) =>
                              setEditingTeam({ ...editingTeam, active: e.target.checked })
                            }
                            className="accent-[#124E36]"
                          />
                          <span>Active (include this team in Auction)</span>
                        </label>
                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={busy}
                            className="px-3 py-1.5 text-xs font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] disabled:opacity-50 cursor-pointer"
                          >
                            Save Team
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setEditingTeam(null)}
                            className="px-3 py-1.5 text-xs font-medium border border-[#DCE3DE] bg-white text-[#4B5B54] rounded-md cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    )}
                  </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* 2. REGISTER PLAYER WITH PHOTO */}
          {tab === 'register' && canRegister && (
            <div className="space-y-6">
              <form
                onSubmit={handleRegisterPlayer}
                className="space-y-4 pb-6 border-b border-[#DCE3DE]"
              >
                <p className="text-xs font-medium text-[#141E1A]">
                  Register player for auction (with photo)
                </p>

                <div className="flex items-center gap-4">
                  <PlayerAvatar
                    name={newPlayerName || 'Player'}
                    photoUrl={normalizePhotoUrl(newPlayerPhoto)}
                    size="lg"
                  />
                  <div className="flex-1 space-y-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#CBD5CE] bg-white text-[#141E1A] rounded-md hover:bg-[#F6F8F6] cursor-pointer">
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Upload Photo</span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={!canRegister || busy}
                        onChange={handlePhotoUpload}
                        className="hidden"
                      />
                    </label>
                    <input
                      type="url"
                      disabled={!canRegister}
                      value={newPlayerPhoto.startsWith('data:') ? '' : newPlayerPhoto}
                      onChange={(e) => setNewPlayerPhoto(e.target.value)}
                      placeholder="Or paste HTTPS / Google Drive photo link"
                      className="w-full px-3 py-1.5 text-xs border border-[#DCE3DE] rounded-md text-[#141E1A]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    required
                    disabled={!canRegister}
                    value={newPlayerName}
                    onChange={(e) => setNewPlayerName(e.target.value)}
                    placeholder="Player full name"
                    className="sm:col-span-2 px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
                  />
                  <input
                    type="number"
                    min={0}
                    max={99}
                    disabled={!canRegister}
                    value={newPlayerNum}
                    onChange={(e) => setNewPlayerNum(e.target.value)}
                    placeholder="Jersey #"
                    className="px-3 py-2 text-sm font-mono border border-[#DCE3DE] rounded-md text-[#141E1A]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <select
                    disabled={!canRegister}
                    value={newPlayerRole}
                    onChange={(e) => setNewPlayerRole(e.target.value as PlayerRole)}
                    className="px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A] bg-white"
                  >
                    <option value="batter">Batter</option>
                    <option value="bowler">Bowler</option>
                    <option value="all-rounder">All-Rounder</option>
                    <option value="wicketkeeper">Wicketkeeper</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    required
                    disabled={!canRegister}
                    value={newPlayerBasePts}
                    onChange={(e) => setNewPlayerBasePts(e.target.value)}
                    placeholder="Base auction points"
                    className="px-3 py-2 text-sm font-mono tabular-nums border border-[#DCE3DE] rounded-md text-[#141E1A]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    disabled={!canRegister}
                    value={newPlayerBatStyle}
                    onChange={(e) => setNewPlayerBatStyle(e.target.value)}
                    placeholder="Batting style"
                    className="px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
                  />
                  <input
                    disabled={!canRegister}
                    value={newPlayerBowlStyle}
                    onChange={(e) => setNewPlayerBowlStyle(e.target.value)}
                    placeholder="Bowling style (Overarm / Underarm)"
                    className="px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
                  />
                </div>

                <textarea
                  rows={2}
                  disabled={!canRegister}
                  value={newPlayerBio}
                  onChange={(e) => setNewPlayerBio(e.target.value)}
                  placeholder="Short note (optional)"
                  className="w-full px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
                />

                <button
                  type="submit"
                  disabled={!canRegister || busy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Register Player in Auction Pool
                </button>
              </form>

              <ul className="divide-y divide-[#EDF1EE]">
                {players.length === 0 ? (
                  <li className="py-4 text-xs text-[#4B5B54]">No players registered yet.</li>
                ) : (
                  players.map((p) => (
                    <li key={p.id} className="py-3 space-y-3 text-sm">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <PlayerAvatar name={p.name} photoUrl={p.photoUrl} size="xs" />
                          <div className="min-w-0">
                            <p className="font-medium text-[#141E1A] truncate">
                              {p.name}{' '}
                              <span className="text-xs font-mono text-[#124E36]">
                                (Rank {(p.rank ?? 0) > 0 ? `#${p.rank}` : '0'})
                              </span>
                            </p>
                            <p className="text-xs text-[#4B5B54] font-mono tabular-nums">
                              #{p.jerseyNumber} · Base {p.basePoints.toLocaleString()} pts ·{' '}
                              {p.auctionStatus === 'sold'
                                ? `Sold to ${p.teamName} (${p.soldPoints.toLocaleString()} pts)`
                                : p.inCurrentAuction === false
                                  ? 'Past League'
                                  : 'Unsold'}
                            </p>
                          </div>
                        </div>
                        {isAdmin && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                setEditingPlayer(editingPlayer?.id === p.id ? null : { ...p })
                              }
                              aria-label={`Edit ${p.name}`}
                              className="p-2 text-[#4B5B54] hover:text-[#124E36] cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await removePlayer(p, teams);
                                  if (editingPlayer?.id === p.id) setEditingPlayer(null);
                                  showNotice('ok', `Removed ${p.name} and refunded any spent points.`);
                                } catch (err) {
                                  showNotice('err', err instanceof Error ? err.message : 'Delete failed.');
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              aria-label={`Remove ${p.name}`}
                              className="p-2 text-[#4B5B54] hover:text-[#9E2A2B] cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>

                      {isAdmin && editingPlayer?.id === p.id && (
                        <form
                          onSubmit={handleSavePlayerEdit}
                          className="p-3 rounded-md bg-[#F6F8F6] border border-[#DCE3DE] space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-[#CBD5CE] bg-white text-[#141E1A] rounded-md cursor-pointer">
                              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Change Photo</span>
                              <input
                                type="file"
                                accept="image/*"
                                disabled={busy}
                                onChange={handleEditPlayerPhotoUpload}
                                className="hidden"
                              />
                            </label>
                            <input
                              type="url"
                              disabled={busy}
                              value={editingPlayer.photoUrl.startsWith('data:') ? '' : editingPlayer.photoUrl}
                              onChange={(e) =>
                                setEditingPlayer({ ...editingPlayer, photoUrl: e.target.value })
                              }
                              placeholder="Or HTTPS image URL"
                              className="flex-1 min-w-[160px] px-2.5 py-1.5 text-xs border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                            />
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <input
                              required
                              disabled={busy}
                              value={editingPlayer.name}
                              onChange={(e) => setEditingPlayer({ ...editingPlayer, name: e.target.value })}
                              placeholder="Player name"
                              className="sm:col-span-2 px-2.5 py-1.5 text-xs border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                            />
                            <input
                              type="number"
                              min={0}
                              max={99}
                              disabled={busy}
                              value={editingPlayer.jerseyNumber}
                              onChange={(e) =>
                                setEditingPlayer({ ...editingPlayer, jerseyNumber: Number(e.target.value) })
                              }
                              placeholder="Jersey #"
                              className="px-2.5 py-1.5 text-xs font-mono border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                            />
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            <select
                              disabled={busy}
                              value={editingPlayer.role}
                              onChange={(e) =>
                                setEditingPlayer({ ...editingPlayer, role: e.target.value as PlayerRole })
                              }
                              className="px-2 py-1.5 text-xs border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                            >
                              <option value="batter">Batter</option>
                              <option value="bowler">Bowler</option>
                              <option value="all-rounder">All-Rounder</option>
                              <option value="wicketkeeper">Wicketkeeper</option>
                            </select>
                            <input
                              type="number"
                              min={0}
                              disabled={busy}
                              value={editingPlayer.basePoints}
                              onChange={(e) =>
                                setEditingPlayer({ ...editingPlayer, basePoints: Number(e.target.value) })
                              }
                              placeholder="Base pts"
                              className="px-2 py-1.5 text-xs font-mono border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                            />
                            <input
                              disabled={busy}
                              value={editingPlayer.battingStyle}
                              onChange={(e) =>
                                setEditingPlayer({ ...editingPlayer, battingStyle: e.target.value })
                              }
                              placeholder="Batting style"
                              className="px-2 py-1.5 text-xs border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                            />
                            <input
                              disabled={busy}
                              value={editingPlayer.bowlingStyle}
                              onChange={(e) =>
                                setEditingPlayer({ ...editingPlayer, bowlingStyle: e.target.value })
                              }
                              placeholder="Bowling style"
                              className="px-2 py-1.5 text-xs border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                            />
                          </div>
                          <div className="grid grid-cols-4 gap-2">
                            <label className="text-[11px] text-[#4B5B54]">
                              Matches
                              <input
                                type="number"
                                min={0}
                                disabled={busy}
                                value={editingPlayer.matches}
                                onChange={(e) =>
                                  setEditingPlayer({ ...editingPlayer, matches: Number(e.target.value) })
                                }
                                className="mt-0.5 w-full px-2 py-1 text-xs font-mono border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                              />
                            </label>
                            <label className="text-[11px] text-[#4B5B54]">
                              Runs
                              <input
                                type="number"
                                min={0}
                                disabled={busy}
                                value={editingPlayer.runs}
                                onChange={(e) =>
                                  setEditingPlayer({ ...editingPlayer, runs: Number(e.target.value) })
                                }
                                className="mt-0.5 w-full px-2 py-1 text-xs font-mono border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                              />
                            </label>
                            <label className="text-[11px] text-[#4B5B54]">
                              Wickets
                              <input
                                type="number"
                                min={0}
                                disabled={busy}
                                value={editingPlayer.wickets}
                                onChange={(e) =>
                                  setEditingPlayer({ ...editingPlayer, wickets: Number(e.target.value) })
                                }
                                className="mt-0.5 w-full px-2 py-1 text-xs font-mono border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                              />
                            </label>
                            <label className="text-[11px] text-[#4B5B54]">
                              Catches
                              <input
                                type="number"
                                min={0}
                                disabled={busy}
                                value={editingPlayer.catches}
                                onChange={(e) =>
                                  setEditingPlayer({ ...editingPlayer, catches: Number(e.target.value) })
                                }
                                className="mt-0.5 w-full px-2 py-1 text-xs font-mono border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                              />
                            </label>
                          </div>
                          <textarea
                            rows={2}
                            disabled={busy}
                            value={editingPlayer.bio}
                            onChange={(e) => setEditingPlayer({ ...editingPlayer, bio: e.target.value })}
                            placeholder="Bio / note"
                            className="w-full px-2.5 py-1.5 text-xs border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="submit"
                              disabled={busy}
                              className="px-3 py-1.5 text-xs font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] disabled:opacity-50 cursor-pointer"
                            >
                              Save Player
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setEditingPlayer(null)}
                              className="px-3 py-1.5 text-xs font-medium border border-[#DCE3DE] bg-white text-[#4B5B54] rounded-md cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      )}
                    </li>
                  ))
                )}
              </ul>
            </div>
          )}

          {/* 3. AUCTION ASSIGNMENT & CREDIT DEDUCTION */}
          {tab === 'auction' && canAuction && (
            <div className="space-y-6">
              <form
                onSubmit={handleSellPlayer}
                className="space-y-4 pb-6 border-b border-[#DCE3DE]"
              >
                <p className="text-xs font-medium text-[#141E1A]">
                  Assign auctioned player to winning team (deducts points credit)
                </p>

                <label className="block text-xs text-[#4B5B54] space-y-1">
                  <span>Registered Player</span>
                  <select
                    disabled={!canAuction}
                    value={auctionPlayerId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setAuctionPlayerId(nextId);
                      const found = players.find((p) => p.id === nextId);
                      if (found) {
                        setAuctionBuyPoints(
                          String(found.soldPoints || found.basePoints || 500)
                        );
                      }
                    }}
                    className="w-full px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A] bg-white"
                  >
                    <option value="">Select a player…</option>
                    {players
                      .filter(
                        (p) =>
                          p.inCurrentAuction !== false && (isAdmin || p.auctionStatus === 'unsold')
                      )
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.auctionStatus === 'sold' ? `Sold · ${p.teamName}` : `Unsold · Base ${p.basePoints}`})
                        </option>
                      ))}
                  </select>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block text-xs text-[#4B5B54] space-y-1">
                    <span>Winning Team (active teams only)</span>
                    <select
                      disabled={!canAuction || activeTeams.length === 0}
                      value={auctionTeamId}
                      onChange={(e) => setAuctionTeamId(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A] bg-white"
                    >
                      <option value="">
                        {activeTeams.length === 0
                          ? 'No active teams — activate a team in Teams tab'
                          : 'Select team…'}
                      </option>
                      {activeTeams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.remainingPoints.toLocaleString()} pts left)
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block text-xs text-[#4B5B54] space-y-1">
                    <span>Winning Buy Points</span>
                    <input
                      type="number"
                      min={0}
                      required
                      disabled={!canAuction}
                      value={auctionBuyPoints}
                      onChange={(e) => setAuctionBuyPoints(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#DCE3DE] rounded-md text-[#141E1A]"
                    />
                  </label>
                </div>

                {selectedAuctionTeam && selectedAuctionPlayer && (
                  <p className="text-xs text-[#4B5B54] font-mono tabular-nums bg-[#F6F8F6] border border-[#DCE3DE] rounded-md p-3">
                    {selectedAuctionTeam.name} balance after sale:{' '}
                    <strong className="text-[#124E36]">
                      {(
                        selectedAuctionTeam.remainingPoints +
                        (selectedAuctionPlayer.teamId === selectedAuctionTeam.id
                          ? selectedAuctionPlayer.soldPoints
                          : 0) -
                        (Number(auctionBuyPoints) || 0)
                      ).toLocaleString()}{' '}
                      pts
                    </strong>
                  </p>
                )}

                <button
                  type="submit"
                  disabled={!canAuction || busy || !auctionPlayerId || !auctionTeamId}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] disabled:opacity-40 cursor-pointer"
                >
                  <Gavel className="w-3.5 h-3.5" aria-hidden="true" />
                  Confirm Sale & Deduct Points
                </button>
              </form>

              <div className="space-y-2">
                <p className="text-xs font-medium text-[#141E1A]">Sold Players</p>
                <ul className="divide-y divide-[#EDF1EE]">
                  {players.filter((p) => p.auctionStatus === 'sold').length === 0 ? (
                    <li className="py-3 text-xs text-[#4B5B54]">No players sold yet.</li>
                  ) : (
                    players
                      .filter((p) => p.auctionStatus === 'sold')
                      .map((p) => (
                        <li
                          key={p.id}
                          className="py-3 space-y-2.5 text-sm"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <PlayerAvatar name={p.name} photoUrl={p.photoUrl} size="xs" />
                              <div className="min-w-0">
                                <p className="font-medium text-[#141E1A] truncate">{p.name}</p>
                                <p className="text-xs text-[#4B5B54] font-mono tabular-nums">
                                  {p.teamName} · {p.soldPoints.toLocaleString()} pts
                                </p>
                              </div>
                            </div>
                            {isAdmin && (
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => {
                                    if (editingSaleId === p.id) {
                                      setEditingSaleId(null);
                                    } else {
                                      setEditingSaleId(p.id);
                                      setEditingSaleTeamId(p.teamId);
                                      setEditingSalePoints(String(p.soldPoints));
                                    }
                                  }}
                                  aria-label={`Edit sale for ${p.name}`}
                                  className="p-1.5 text-[#4B5B54] hover:text-[#124E36] cursor-pointer"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleReleasePlayer(p)}
                                  className="px-3 py-1 text-xs font-medium border border-[#CBD5CE] rounded-md text-[#141E1A] hover:border-[#9E2A2B] hover:text-[#9E2A2B] cursor-pointer whitespace-nowrap"
                                >
                                  Release & Refund
                                </button>
                              </div>
                            )}
                          </div>

                          {isAdmin && editingSaleId === p.id && (
                            <div className="p-3 rounded-md bg-[#F6F8F6] border border-[#DCE3DE] flex flex-wrap items-center gap-2">
                              <select
                                disabled={busy}
                                value={editingSaleTeamId}
                                onChange={(e) => setEditingSaleTeamId(e.target.value)}
                                className="flex-1 min-w-[140px] px-2.5 py-1.5 text-xs border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                              >
                                {teams
                                  .filter((t) => t.active !== false || t.id === p.teamId)
                                  .map((t) => (
                                    <option key={t.id} value={t.id}>
                                      {t.name} ({t.remainingPoints.toLocaleString()} left)
                                      {t.active === false ? ' · Inactive' : ''}
                                    </option>
                                  ))}
                              </select>
                              <input
                                type="number"
                                min={0}
                                disabled={busy}
                                value={editingSalePoints}
                                onChange={(e) => setEditingSalePoints(e.target.value)}
                                className="w-28 px-2.5 py-1.5 text-xs font-mono border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                              />
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleUpdateAuctionSale(p)}
                                className="px-3 py-1.5 text-xs font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] cursor-pointer"
                              >
                                Save Sale
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setEditingSaleId(null)}
                                className="px-3 py-1.5 text-xs font-medium border border-[#DCE3DE] bg-white text-[#4B5B54] rounded-md cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          )}
                        </li>
                      ))
                  )}
                </ul>
              </div>
            </div>
          )}

          {/* 4. SCHEDULE TEAM-VS-TEAM MATCH */}
          {tab === 'schedule' && canSchedule && (
            <div className="space-y-6">
              <form
                onSubmit={handleScheduleMatch}
                className="space-y-3 pb-6 border-b border-[#DCE3DE]"
              >
                <p className="text-xs font-medium text-[#141E1A]">
                  Schedule match between two teams
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="text-xs text-[#4B5B54] space-y-1">
                    <span>Team A</span>
                    <select
                      disabled={!canSchedule}
                      value={teamAId}
                      onChange={(e) => setTeamAId(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A] bg-white"
                    >
                      {teams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs text-[#4B5B54] space-y-1">
                    <span>Team B</span>
                    <select
                      disabled={!canSchedule}
                      value={teamBId}
                      onChange={(e) => setTeamBId(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A] bg-white"
                    >
                      {teams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <label className="text-xs text-[#4B5B54] space-y-1">
                    <span>Format</span>
                    <select
                      disabled={!canSchedule}
                      value={newFormat}
                      onChange={(e) => setNewFormat(e.target.value as MatchFormat)}
                      className="w-full px-2.5 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A] bg-white"
                    >
                      <option value="Overarm">Overarm</option>
                      <option value="Underarm">Underarm</option>
                    </select>
                  </label>
                  <label className="text-xs text-[#4B5B54] space-y-1">
                    <span>Overs</span>
                    <input
                      type="number"
                      min={1}
                      max={90}
                      disabled={!canSchedule}
                      value={newOvers}
                      onChange={(e) => setNewOvers(e.target.value)}
                      className="w-full px-2.5 py-2 text-sm font-mono border border-[#DCE3DE] rounded-md text-[#141E1A]"
                    />
                  </label>
                  <label className="text-xs text-[#4B5B54] space-y-1">
                    <span>Status</span>
                    <select
                      disabled={!canSchedule}
                      value={newStatus}
                      onChange={(e) => setNewStatus(e.target.value as MatchStatus)}
                      className="w-full px-2.5 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A] bg-white"
                    >
                      <option value="upcoming">Upcoming</option>
                      <option value="live">Live</option>
                      <option value="completed">Completed</option>
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <input
                    disabled={!canSchedule}
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    placeholder="Date"
                    className="px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
                  />
                  <input
                    disabled={!canSchedule}
                    value={newTime}
                    onChange={(e) => setNewTime(e.target.value)}
                    placeholder="Time"
                    className="px-3 py-2 text-sm font-mono border border-[#DCE3DE] rounded-md text-[#141E1A]"
                  />
                  <input
                    disabled={!canSchedule}
                    value={newVenue}
                    onChange={(e) => setNewVenue(e.target.value)}
                    placeholder="Ground"
                    className="px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={!canSchedule || busy || teams.length < 2}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Schedule Match
                </button>
              </form>

              <ul className="divide-y divide-[#EDF1EE]">
                {matches.length === 0 ? (
                  <li className="py-3 text-xs text-[#4B5B54]">No matches scheduled yet.</li>
                ) : (
                  matches.map((m) => (
                    <li
                      key={m.id}
                      className="py-3 space-y-3 text-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="font-medium text-[#141E1A]">
                            {m.teamAName} vs {m.teamBName}
                          </p>
                          <p className="text-xs text-[#4B5B54]">
                            {m.format} · {m.overs} ov · {m.date} · {m.status}
                            {m.status === 'live' && m.assignedScorerName
                              ? ` · Scorer: ${m.assignedScorerName}`
                              : ''}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {m.status === 'upcoming' && (isAdmin || canScorer) && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => openTossModal(m)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] cursor-pointer whitespace-nowrap"
                            >
                              <Radio className="w-3 h-3" aria-hidden="true" />
                              Start Live
                            </button>
                          )}
                          {m.status === 'live' && canScorer && (
                            isAdmin ||
                            !(m.assignedScorerEmail ?? '').trim() ||
                            (m.assignedScorerEmail &&
                              m.assignedScorerEmail.toLowerCase() === userEmailLower) ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setSelectedScorerMatchId(m.id);
                                  setTab('scorer');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#9E2A2B] text-white rounded-md hover:opacity-90 cursor-pointer whitespace-nowrap"
                              >
                                <Radio className="w-3 h-3 animate-pulse" aria-hidden="true" />
                                Live Now
                              </button>
                            ) : (
                              <span className="text-[11px] font-medium text-[#5B6B64] px-2 py-1 rounded bg-[#EEF2EF] whitespace-nowrap">
                                Assigned: {m.assignedScorerName || 'Another scorer'}
                              </span>
                            )
                          )}
                          {m.status === 'completed' && (
                            <span className="text-xs font-medium text-[#124E36] px-2 py-1">
                              Completed
                            </span>
                          )}
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  setEditingMatch(editingMatch?.id === m.id ? null : { ...m })
                                }
                                aria-label="Edit fixture"
                                className="p-2 text-[#4B5B54] hover:text-[#124E36] cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={async () => {
                                  setBusy(true);
                                  try {
                                    await removeMatchFixture(m.id);
                                    if (editingMatch?.id === m.id) setEditingMatch(null);
                                    showNotice('ok', 'Fixture deleted.');
                                  } catch (err) {
                                    showNotice(
                                      'err',
                                      err instanceof Error ? err.message : 'Delete failed.'
                                    );
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                                aria-label="Delete fixture"
                                className="p-2 text-[#4B5B54] hover:text-[#9E2A2B] cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {isAdmin && editingMatch?.id === m.id && (
                        <form
                          onSubmit={handleSaveMatchEdit}
                          className="p-3 rounded-md bg-[#F6F8F6] border border-[#DCE3DE] space-y-2.5"
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <select
                              disabled={busy}
                              value={editingMatch.teamAId}
                              onChange={(e) => setEditingMatch({ ...editingMatch, teamAId: e.target.value })}
                              className="px-2.5 py-1.5 text-xs border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                            >
                              {teams.map((t) => (
                                <option key={t.id} value={t.id}>{t.name}</option>
                              ))}
                            </select>
                            <select
                              disabled={busy}
                              value={editingMatch.teamBId}
                              onChange={(e) => setEditingMatch({ ...editingMatch, teamBId: e.target.value })}
                              className="px-2.5 py-1.5 text-xs border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                            >
                              {teams.map((t) => (
                                <option key={t.id} value={t.id}>{t.name}</option>
                              ))}
                            </select>
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <select
                              disabled={busy}
                              value={editingMatch.format}
                              onChange={(e) =>
                                setEditingMatch({ ...editingMatch, format: e.target.value as MatchFormat })
                              }
                              className="px-2 py-1.5 text-xs border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                            >
                              <option value="Overarm">Overarm</option>
                              <option value="Underarm">Underarm</option>
                            </select>
                            <input
                              type="number"
                              min={1}
                              max={90}
                              disabled={busy}
                              value={editingMatch.overs}
                              onChange={(e) =>
                                setEditingMatch({ ...editingMatch, overs: Number(e.target.value) })
                              }
                              placeholder="Overs"
                              className="px-2 py-1.5 text-xs font-mono border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                            />
                            <select
                              disabled={busy}
                              value={editingMatch.status}
                              onChange={(e) =>
                                setEditingMatch({ ...editingMatch, status: e.target.value as MatchStatus })
                              }
                              className="px-2 py-1.5 text-xs border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                            >
                              <option value="upcoming">Upcoming</option>
                              <option value="live">Live</option>
                              <option value="completed">Completed</option>
                            </select>
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <input
                              disabled={busy}
                              value={editingMatch.date}
                              onChange={(e) => setEditingMatch({ ...editingMatch, date: e.target.value })}
                              placeholder="Date"
                              className="px-2 py-1.5 text-xs border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                            />
                            <input
                              disabled={busy}
                              value={editingMatch.time}
                              onChange={(e) => setEditingMatch({ ...editingMatch, time: e.target.value })}
                              placeholder="Time"
                              className="px-2 py-1.5 text-xs font-mono border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                            />
                            <input
                              disabled={busy}
                              value={editingMatch.venue}
                              onChange={(e) => setEditingMatch({ ...editingMatch, venue: e.target.value })}
                              placeholder="Ground"
                              className="px-2 py-1.5 text-xs border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              disabled={busy}
                              value={editingMatch.teamAScore}
                              onChange={(e) => setEditingMatch({ ...editingMatch, teamAScore: e.target.value })}
                              placeholder="Team A score (e.g. 68/3)"
                              className="px-2 py-1.5 text-xs font-mono border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                            />
                            <input
                              disabled={busy}
                              value={editingMatch.teamBScore}
                              onChange={(e) => setEditingMatch({ ...editingMatch, teamBScore: e.target.value })}
                              placeholder="Team B score (e.g. 69/2)"
                              className="px-2 py-1.5 text-xs font-mono border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                            />
                          </div>
                          <input
                            disabled={busy}
                            value={editingMatch.resultSummary}
                            onChange={(e) => setEditingMatch({ ...editingMatch, resultSummary: e.target.value })}
                            placeholder="Result summary (optional)"
                            className="w-full px-2 py-1.5 text-xs border border-[#DCE3DE] rounded-md bg-white text-[#141E1A]"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="submit"
                              disabled={busy}
                              className="px-3 py-1.5 text-xs font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] disabled:opacity-50 cursor-pointer"
                            >
                              Save Match
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setEditingMatch(null)}
                              className="px-3 py-1.5 text-xs font-medium border border-[#DCE3DE] bg-white text-[#4B5B54] rounded-md cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      )}
                    </li>
                  ))
                )}
              </ul>
            </div>
          )}

          {/* 5. LIVE SCORER */}
          {tab === 'scorer' && canScorer && (
            !hasAssignedMatchForStaff ? (
              <div className="p-6 sm:p-8 rounded-lg border border-[#DCE3DE] bg-[#FAFBF9] text-center space-y-2">
                <Radio className="w-6 h-6 text-[#64756D] mx-auto" aria-hidden="true" />
                <p className="font-display text-xl font-bold text-[#141E1A]">
                  No live match assigned to you
                </p>
                <p className="text-xs sm:text-sm text-[#4B5B54] max-w-md mx-auto">
                  Each staff scorer is linked to one live match at a time. Ask the league admin to assign you when starting a match live from the Schedule tab.
                </p>
              </div>
            ) : (
            <div className="space-y-5">
              {/* Multi-match Switcher & Scorer Assignment (Admin only) or Assigned Lock Badge (Staff) */}
              {isAdmin && liveScores.length > 0 && (
                <div className="p-3 rounded-lg border border-[#DCE3DE] bg-[#F6F8F6] space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <Radio className="w-4 h-4 text-[#124E36] shrink-0" aria-hidden="true" />
                      <span className="text-xs font-semibold text-[#141E1A] whitespace-nowrap">
                        Scoring Match ({activeLiveScores.length} live)
                      </span>
                    </div>
                    <select
                      value={live.activeMatchId || live.id}
                      onChange={(e) => {
                        const chosen = e.target.value;
                        setSelectedScorerMatchId(chosen);
                        setConfirmResetLive(false);
                        setConfirmRollback(false);
                      }}
                      className="w-full sm:w-auto sm:min-w-[280px] min-h-[38px] px-2.5 py-1.5 text-sm sm:text-xs bg-white border border-[#DCE3DE] rounded-md text-[#141E1A]"
                    >
                      {liveScores.map((s) => (
                        <option key={s.id} value={s.activeMatchId || s.id}>
                          {s.matchTitle} ({s.status === 'completed' ? 'Completed' : s.status === 'innings-break' ? 'Innings Break' : 'Live'})
                          {s.assignedScorerName ? ` · Scorer: ${s.assignedScorerName}` : ' · Unassigned'}
                        </option>
                      ))}
                    </select>
                  </div>
                  {live.status !== 'completed' && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-[#E4EAE5]">
                      <span className="text-[11px] font-medium text-[#4B5B54]">
                        Assigned Staff Scorer (1 staff = 1 live match):
                      </span>
                      <select
                        disabled={busy}
                        value={(live.assignedScorerEmail ?? '').toLowerCase()}
                        onChange={async (e) => {
                          const nextEmail = e.target.value.trim().toLowerCase();
                          const isSelfAdmin = nextEmail === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
                          const staffObj = eligibleStaffScorers.find(
                            (u) => u.email.toLowerCase() === nextEmail
                          );
                          const nextName = !nextEmail
                            ? ''
                            : isSelfAdmin
                              ? 'Admin'
                              : staffObj?.displayName || nextEmail;
                          const fixture = matches.find(
                            (m) => m.id === live.activeMatchId || m.id === live.id
                          );
                          setBusy(true);
                          setFeedback(null);
                          try {
                            await assignMatchScorer(live, fixture, nextEmail, nextName);
                            showNotice(
                              'ok',
                              nextEmail
                                ? `Locked "${live.matchTitle}" to scorer ${nextName}.`
                                : `Cleared assigned scorer for "${live.matchTitle}".`
                            );
                          } catch (err) {
                            showNotice(
                              'err',
                              err instanceof Error ? err.message : 'Could not update scorer.'
                            );
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="w-full sm:w-auto sm:min-w-[280px] min-h-[36px] px-2.5 py-1.5 text-sm sm:text-xs bg-white border border-[#DCE3DE] rounded-md text-[#141E1A]"
                      >
                        <option value="">Unassigned (any active scorer)</option>
                        {eligibleStaffScorers.map((u) => {
                          const emailKey = u.email.toLowerCase();
                          const busyWith = busyScorerMap.get(emailKey);
                          const busyElsewhere = Boolean(
                            busyWith &&
                              busyWith.id !== live.id &&
                              busyWith.activeMatchId !== live.activeMatchId
                          );
                          return (
                            <option key={emailKey} value={emailKey} disabled={busyElsewhere}>
                              {u.displayName} ({emailKey})
                              {busyElsewhere ? ` — Busy: ${busyWith?.matchTitle}` : ''}
                            </option>
                          );
                        })}
                        <option value={BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()}>
                          Admin (Self-score)
                        </option>
                      </select>
                    </div>
                  )}
                </div>
              )}
              {!isAdmin && staffAssignedLive && (
                <div className="px-3.5 py-2.5 rounded-md border border-[#BDD8C9] bg-[#EEF6F2] text-xs font-medium text-[#124E36] flex items-center gap-2">
                  <Shield className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {(staffAssignedLive.assignedScorerEmail ?? '').trim() ? (
                      <>
                        Assigned match: <strong>{staffAssignedLive.matchTitle}</strong> &middot; Only you can update this live score.
                      </>
                    ) : (
                      <>
                        Scoring live match: <strong>{staffAssignedLive.matchTitle}</strong>
                      </>
                    )}
                  </span>
                </div>
              )}

              {/* Scoreboard Header with Player Photos & Toss */}
              <div className="p-4 sm:p-5 bg-[#0D261C] text-white rounded-md space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-xs text-[#B8CEC1]">
                      {draftLive.battingTeam} · {draftLive.format} (locked from schedule)
                    </p>
                    <p className="font-mono tabular-nums text-3xl font-semibold">
                      {draftLive.runs}/{draftLive.wickets}
                      <span className="text-sm text-[#B8CEC1] ml-2">
                        ({formatOvers(draftLive.legalBalls)}/{draftLive.oversLimit} ov)
                      </span>
                    </p>
                    {draftLive.tossSummary && (
                      <p className="inline-flex items-center gap-1.5 text-[11px] text-[#E4B85E]">
                        <Trophy className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>{draftLive.tossSummary}</span>
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={!canScorer || busy}
                    onClick={async () => {
                      const prevLive = draftLive;
                      const nextStriker = draftLive.nonStrikerName.trim();
                      const nextNonStriker = draftLive.strikerName.trim();
                      const nextBowler = draftLive.bowlerName.trim();
                      const nextCommentary = latestMsgManual
                        ? draftLive.lastCommentary.trim().slice(0, 240)
                        : buildSyncedLatestMessage(
                            draftLive,
                            nextStriker || 'TBD',
                            nextNonStriker || 'TBD',
                            nextBowler || 'TBD',
                            'swap'
                          );
                      const nextLog =
                        draftLive.legalBalls === 0 &&
                        draftLive.recentBalls.length === 0 &&
                        draftLive.commentaryLog.length <= 1 &&
                        nextCommentary
                          ? [nextCommentary]
                          : draftLive.commentaryLog;
                      const swapped: LiveScore = {
                        ...draftLive,
                        strikerName: nextStriker,
                        strikerRuns: draftLive.nonStrikerRuns,
                        strikerBalls: draftLive.nonStrikerBalls,
                        strikerFours: draftLive.nonStrikerFours,
                        strikerSixes: draftLive.nonStrikerSixes,
                        nonStrikerName: nextNonStriker,
                        nonStrikerRuns: draftLive.strikerRuns,
                        nonStrikerBalls: draftLive.strikerBalls,
                        nonStrikerFours: draftLive.strikerFours,
                        nonStrikerSixes: draftLive.strikerSixes,
                        bowlerName: nextBowler,
                        lastCommentary: nextCommentary,
                        commentaryLog: nextLog,
                      };
                      setDraftLive(swapped);
                      setBusy(true);
                      setFeedback(null);
                      try {
                        if (isAdmin) {
                          await saveLiveScore(swapped);
                        } else {
                          await updateLiveScoreScoring(swapped);
                        }
                        setLatestMsgManual(false);
                        showNotice('ok', `Strike swapped: ${swapped.strikerName} is now on strike.`);
                      } catch (err) {
                        setDraftLive(prevLive);
                        showNotice(
                          'err',
                          err instanceof Error ? err.message : 'Could not swap strike.'
                        );
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/15 hover:bg-white/25 rounded-sm disabled:opacity-40 cursor-pointer whitespace-nowrap"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
                    Swap Strike
                  </button>
                </div>

                {/* Active Striker / Non-Striker / Bowler Strip with Photos */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-white/15 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <PlayerAvatar
                      name={draftLive.strikerName}
                      photoUrl={photoFor(draftLive.strikerName)}
                      size="xs"
                      dark
                    />
                    <div className="min-w-0">
                      <p className="text-[#9AB6A6] text-[10px] uppercase">Striker *</p>
                      <p className="font-semibold text-white truncate">
                        {draftLive.strikerName.trim() || (
                          <span className="text-[#F5DF9A]">Select striker</span>
                        )}{' '}
                        <span className="font-mono text-[#E4B85E]">
                          {draftLive.strikerRuns}({draftLive.strikerBalls})
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 min-w-0">
                    <PlayerAvatar
                      name={draftLive.nonStrikerName}
                      photoUrl={photoFor(draftLive.nonStrikerName)}
                      size="xs"
                      dark
                    />
                    <div className="min-w-0">
                      <p className="text-[#9AB6A6] text-[10px] uppercase">Non-Striker</p>
                      <p className="font-medium text-[#E5EDE8] truncate">
                        {draftLive.nonStrikerName.trim() || (
                          <span className="text-[#F5DF9A]">Select non-striker</span>
                        )}{' '}
                        <span className="font-mono text-[#B8CEC1]">
                          {draftLive.nonStrikerRuns}({draftLive.nonStrikerBalls})
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 min-w-0">
                    <PlayerAvatar
                      name={draftLive.bowlerName}
                      photoUrl={photoFor(draftLive.bowlerName)}
                      size="xs"
                      dark
                    />
                    <div className="min-w-0">
                      <p className="text-[#9AB6A6] text-[10px] uppercase">Bowler</p>
                      <p className="font-medium text-white truncate">
                        {draftLive.bowlerName.trim() || (
                          <span className="text-[#F5DF9A]">Select next bowler</span>
                        )}{' '}
                        <span className="font-mono text-[#B8CEC1]">
                          {activeBowlerHeaderStats.wickets}/{activeBowlerHeaderStats.runs} (
                          {formatOvers(activeBowlerHeaderStats.legalBalls)})
                        </span>
                      </p>
                    </div>
                  </div>
                </div>

                {/* Over-wise pipe-separated balls summary (latest over on top) */}
                {scorerOverGroups.length > 0 && (
                  <div className="pt-3 border-t border-white/15 flex flex-col gap-1.5 font-mono text-[11px]">
                    {scorerOverGroups
                      .map((over, idx) => ({ over, number: idx + 1 }))
                      .reverse()
                      .map(({ over, number }) => (
                        <div key={number} className="flex flex-wrap items-center gap-1">
                          <span className="text-[#9AB6A6] w-9 shrink-0 tabular-nums">
                            Ov {number}
                          </span>
                          <span className="text-white/40 pr-1 font-bold">|</span>
                          {over.map((b, bIdx) => (
                            <span
                              key={bIdx}
                              className={`px-1.5 py-0.5 rounded-sm font-semibold ${
                                b.toUpperCase().startsWith('W') && !b.toUpperCase().startsWith('WD')
                                  ? 'bg-[#9E2A2B] text-white'
                                  : b === '6'
                                    ? 'bg-[#D9A441] text-[#141E1A]'
                                    : b === '4'
                                      ? 'bg-[#1D6B4A] text-white'
                                      : 'bg-white/15 text-white'
                              }`}
                            >
                              {b}
                            </span>
                          ))}
                        </div>
                      ))}
                  </div>
                )}
              </div>

              {/* Players on Crease Selector (Both Admin & Scorer) */}
              <div className="p-3.5 bg-[#F6F8F6] border border-[#DCE3DE] rounded-md space-y-3">
                {draftLive.status === 'innings-break' && (
                  (draftLive.inningsNumber || 1) === 1 &&
                  (draftLive.legalBalls >= draftLive.oversLimit * 6 || draftLive.wickets >= 10) ? (
                    <div className="px-3 py-2.5 text-xs font-medium bg-[#FEF6E6] border border-[#E7C680] text-[#7A5200] rounded-md flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <span>
                        1st Innings finished: <strong>{draftLive.battingTeam} {draftLive.runs}/{draftLive.wickets}</strong> ({formatOvers(draftLive.legalBalls)}/{draftLive.oversLimit} ov). Switch innings to swap teams and set target <strong>{draftLive.runs + 1}</strong> for <strong>{draftLive.bowlingTeam}</strong>.
                      </span>
                      <button
                        type="button"
                        disabled={busy || !canScorer}
                        onClick={() => void handleStartSecondInnings()}
                        className="w-full sm:w-auto shrink-0 min-h-[36px] px-3.5 py-1.5 text-xs font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] disabled:opacity-40 cursor-pointer"
                      >
                        Switch to 2nd Innings
                      </button>
                    </div>
                  ) : (
                    <div className="px-3 py-2 text-xs font-medium bg-[#EEF6F2] border border-[#BDD8C9] text-[#124E36] rounded-md">
                      Innings Break! 1st Innings: <strong>{draftLive.firstInningsSummary || `${draftLive.bowlingTeam} innings`}</strong>. Target{' '}
                      <strong>{draftLive.target}</strong> for <strong>{draftLive.battingTeam}</strong>. Select openers and bowler below, then click Save Player Names &amp; Message to start the 2nd innings.
                    </div>
                  )
                )}
                {draftLive.status === 'completed' && (
                  <div className="px-3 py-2 text-xs font-medium bg-[#EEF6F2] border border-[#BDD8C9] text-[#124E36] rounded-md">
                    Match completed: <strong>{draftLive.statusNote}</strong>
                    {isAdmin ? ' · Use "Rollback Last Ball" below if this match was closed by mistake.' : ''}
                  </div>
                )}
                {batterNeedsAttention && draftLive.status !== 'innings-break' && (
                  <div className="px-3 py-2 text-xs font-medium bg-[#FEF6E6] border border-[#E7C680] text-[#7A5200] rounded-md">
                    Wicket! Please select the next batter name below and click Save Player Names &amp; Message before recording the next ball.
                  </div>
                )}
                {bowlerNeedsAttention && draftLive.status !== 'innings-break' && (
                  <div className="px-3 py-2 text-xs font-medium bg-[#FEF6E6] border border-[#E7C680] text-[#7A5200] rounded-md">
                    {bowlerRepeatedFromPrevOver
                      ? `${prevOverBowlerName} bowled over ${Math.floor(draftLive.legalBalls / 6)} and cannot continue the next over. Please select a different bowler for over ${Math.floor(draftLive.legalBalls / 6) + 1}.`
                      : draftLive.legalBalls >= 6 && draftLive.legalBalls % 6 === 0
                        ? `Over ${Math.floor(draftLive.legalBalls / 6)} completed! Please select a different bowler${prevOverBowlerName ? ` (not ${prevOverBowlerName})` : ''} for over ${Math.floor(draftLive.legalBalls / 6) + 1}.`
                        : 'Please select a bowler manually below before recording the next ball.'}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <label className="text-[11px] text-[#4B5B54] space-y-1">
                    <span className={strikerNeedsAttention ? 'font-semibold text-[#8A5A00]' : ''}>
                      Striker Name{strikerNeedsAttention ? ' *' : ''}
                    </span>
                    <PlayerSelectOrInput
                      key={`striker-${draftLive.battingShort}-${draftLive.inningsNumber}-${outBatterNames.length}`}
                      disabled={busy}
                      value={draftLive.strikerName}
                      onChange={(next) => handleCreaseFieldChange('strikerName', next)}
                      options={battingNameOptions}
                      placeholder="Select striker..."
                      disabledOptionNames={[...outBatterNames, draftLive.nonStrikerName]}
                      disabledReason="out / at crease"
                      className={`w-full px-2.5 py-1.5 text-xs bg-white rounded-md text-[#141E1A] border ${
                        strikerNeedsAttention ? 'border-[#D9A441] ring-1 ring-[#D9A441]' : 'border-[#DCE3DE]'
                      }`}
                    />
                  </label>
                  <label className="text-[11px] text-[#4B5B54] space-y-1">
                    <span className={nonStrikerNeedsAttention ? 'font-semibold text-[#8A5A00]' : ''}>
                      Non-Striker Name{nonStrikerNeedsAttention ? ' *' : ''}
                    </span>
                    <PlayerSelectOrInput
                      key={`nonstriker-${draftLive.battingShort}-${draftLive.inningsNumber}-${outBatterNames.length}`}
                      disabled={busy}
                      value={draftLive.nonStrikerName}
                      onChange={(next) => handleCreaseFieldChange('nonStrikerName', next)}
                      options={battingNameOptions}
                      placeholder="Select non-striker..."
                      disabledOptionNames={[...outBatterNames, draftLive.strikerName]}
                      disabledReason="out / at crease"
                      className={`w-full px-2.5 py-1.5 text-xs bg-white rounded-md text-[#141E1A] border ${
                        nonStrikerNeedsAttention ? 'border-[#D9A441] ring-1 ring-[#D9A441]' : 'border-[#DCE3DE]'
                      }`}
                    />
                  </label>
                  <label className="text-[11px] text-[#4B5B54] space-y-1">
                    <span className={bowlerNeedsAttention ? 'font-semibold text-[#8A5A00]' : ''}>
                      Bowler Name{bowlerNeedsAttention ? ' *' : ''}
                    </span>
                    <PlayerSelectOrInput
                      key={`bowler-${draftLive.bowlingShort}-${draftLive.inningsNumber}-${newOverBowlerRequired ? 'new' : 'cur'}`}
                      disabled={busy}
                      value={draftLive.bowlerName}
                      onChange={(next) => handleCreaseFieldChange('bowlerName', next)}
                      options={bowlingNameOptions}
                      placeholder="Select next bowler..."
                      disabledOptionName={newOverBowlerRequired ? prevOverBowlerName : ''}
                      disabledReason="bowled last over"
                      className={`w-full px-2.5 py-1.5 text-xs bg-white rounded-md text-[#141E1A] border ${
                        bowlerNeedsAttention ? 'border-[#D9A441] ring-1 ring-[#D9A441]' : 'border-[#DCE3DE]'
                      }`}
                    />
                  </label>
                </div>
                <label className="block text-[11px] text-[#4B5B54] space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span>Latest Update Message (auto-syncs with names &amp; swap, editable)</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        const s = draftLive.strikerName.trim() || 'Striker';
                        const ns = draftLive.nonStrikerName.trim() || 'Non-Striker';
                        const bw = draftLive.bowlerName.trim() || 'Bowler';
                        setLatestMsgManual(false);
                        setDraftLive((prev) => ({
                          ...prev,
                          lastCommentary: buildSyncedLatestMessage(prev, s, ns, bw, 'players'),
                        }));
                      }}
                      className="text-[11px] font-medium text-[#124E36] hover:underline disabled:opacity-40 cursor-pointer"
                    >
                      Auto-fill
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    maxLength={240}
                    disabled={busy}
                    value={draftLive.lastCommentary}
                    onChange={(e) => {
                      setLatestMsgManual(true);
                      setDraftLive({ ...draftLive, lastCommentary: e.target.value });
                    }}
                    placeholder="Match started / crease update message shown on Live Score page"
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DCE3DE] rounded-md text-[#141E1A]"
                  />
                </label>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSavePlayersOnCrease()}
                    className="px-3 py-1.5 text-xs font-medium bg-[#141E1A] text-white rounded-md hover:bg-[#23322C] disabled:opacity-50 cursor-pointer"
                  >
                    Save Player Names &amp; Message
                  </button>
                  <span className="text-[11px] text-[#4B5B54]">
                    Format: <strong className="text-[#141E1A]">{draftLive.format}</strong> (from scheduled match)
                  </span>
                </div>
              </div>

              <input
                type="text"
                value={commentaryInput}
                onChange={(e) => setCommentaryInput(e.target.value)}
                disabled={!canScorer}
                placeholder="Optional ball commentary note (auto-generated if left blank)"
                className="w-full px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
              />

              {/* Primary Ball Scoring Buttons */}
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {(['0', '1', '2', '3', '4', '6', 'W', 'Wd', 'Nb'] as const).map((ball) => (
                  <button
                    key={ball}
                    type="button"
                    disabled={!canScorer || busy}
                    onClick={() => void applyBall(ball)}
                    className={`min-h-[46px] py-2.5 text-sm font-mono font-semibold rounded-lg border cursor-pointer disabled:opacity-40 active:scale-[0.97] transition-all ${
                      ball === 'W'
                        ? 'bg-[#9E2A2B] border-[#9E2A2B] text-white hover:opacity-90'
                        : ball === '4' || ball === '6'
                          ? 'bg-[#124E36] border-[#124E36] text-white hover:bg-[#0D3C2A]'
                          : 'bg-white border-[#DCE3DE] text-[#141E1A] hover:bg-[#F1F4F2]'
                    }`}
                  >
                    {ball}
                  </button>
                ))}
              </div>

              {/* Addition by Run / Extra Runs Option */}
              <div className="p-3.5 sm:p-4 rounded-lg border border-[#DCE3DE] bg-[#FAFBF9] space-y-2.5">
                <p className="text-xs font-semibold text-[#141E1A]">
                  Addition by Run (Extra / Overthrow / Wd+R / Nb+R)
                </p>
                <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5">
                  <select
                    disabled={busy}
                    value={extraKind}
                    onChange={(e) => setExtraKind(e.target.value as 'run' | 'Wd' | 'Nb')}
                    className="w-full sm:w-auto min-h-[40px] px-2.5 py-2 text-sm sm:text-xs bg-white border border-[#DCE3DE] rounded-md text-[#141E1A]"
                  >
                    <option value="run">Runs (+R)</option>
                    <option value="Wd">Wide + Runs (Wd+R)</option>
                    <option value="Nb">No Ball + Runs (Nb+R)</option>
                  </select>
                  <div className="grid grid-cols-6 sm:flex gap-1.5 w-full sm:w-auto">
                    {[1, 2, 3, 4, 5, 6].map((n) => (
                      <button
                        key={n}
                        type="button"
                        disabled={busy}
                        onClick={() => void handleAddExtraRuns(extraKind, n)}
                        className="min-h-[40px] px-2.5 py-1.5 text-xs font-mono font-semibold bg-white border border-[#CBD5CE] rounded-md text-[#141E1A] hover:border-[#124E36] hover:text-[#124E36] active:scale-[0.97] transition-all cursor-pointer disabled:opacity-40"
                      >
                        +{n}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 w-full sm:w-auto sm:ml-auto">
                    <input
                      type="number"
                      min={0}
                      max={12}
                      disabled={busy}
                      value={extraRunsInput}
                      onChange={(e) => setExtraRunsInput(e.target.value)}
                      className="w-20 sm:w-16 min-h-[40px] px-2.5 py-1.5 text-sm sm:text-xs font-mono bg-white border border-[#DCE3DE] rounded-md text-[#141E1A]"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleAddExtraRuns(extraKind, Number(extraRunsInput) || 0)}
                      className="flex-1 sm:flex-none min-h-[40px] px-3.5 py-2 text-xs font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] active:scale-[0.98] transition-all cursor-pointer disabled:opacity-40"
                    >
                      Add Runs
                    </button>
                  </div>
                </div>
              </div>

              {/* Inline Wicket Details Panel (with auto-commentary sentence) */}
              {wicketOpen && (
                <form
                  onSubmit={handleConfirmWicket}
                  className="p-4 rounded-md border border-[#EFC6C6] bg-[#FDF2F2] space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-[#9E2A2B]">
                      Record Wicket Details (Auto Commentary)
                    </p>
                    <button
                      type="button"
                      onClick={() => setWicketOpen(false)}
                      className="text-xs text-[#9E2A2B] hover:underline cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="text-[11px] text-[#4B5B54] space-y-1">
                      <span>Out Type</span>
                      <select
                        value={wicketType}
                        onChange={(e) => {
                          setWicketType(e.target.value as WicketType);
                          setWicketCommTouched(false);
                        }}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#EFC6C6] rounded-md text-[#141E1A]"
                      >
                        <option value="caught">Caught</option>
                        <option value="bowled">Bowled</option>
                        <option value="stumped">Stumped</option>
                        <option value="run-out">Run Out</option>
                        <option value="lbw">LBW</option>
                      </select>
                    </label>
                    <label className="text-[11px] text-[#4B5B54] space-y-1">
                      <span>Batter Out</span>
                      <select
                        value={wicketDismissedSide}
                        onChange={(e) => {
                          setWicketDismissedSide(e.target.value as 'striker' | 'nonStriker');
                          setWicketCommTouched(false);
                        }}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#EFC6C6] rounded-md text-[#141E1A]"
                      >
                        <option value="striker">Striker: {draftLive.strikerName}</option>
                        <option value="nonStriker">Non-Striker: {draftLive.nonStrikerName}</option>
                      </select>
                    </label>
                    <label className="text-[11px] text-[#4B5B54] space-y-1">
                      <span>Wicket Taken By (Bowler)</span>
                      <PlayerSelectOrInput
                        key={`wicket-bowler-${draftLive.bowlingShort}`}
                        value={wicketBowler}
                        onChange={(next) => {
                          setWicketBowler(next);
                          setWicketCommTouched(false);
                        }}
                        options={bowlingNameOptions}
                        placeholder="Select bowler"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#EFC6C6] rounded-md text-[#141E1A]"
                      />
                    </label>
                    {(wicketType === 'caught' ||
                      wicketType === 'stumped' ||
                      wicketType === 'run-out') && (
                      <label className="text-[11px] text-[#4B5B54] space-y-1">
                        <span>
                          {wicketType === 'caught'
                            ? 'Catch Taken By'
                            : wicketType === 'stumped'
                              ? 'Stumped By (WK)'
                              : 'Run Out By (Fielder)'}
                        </span>
                        <PlayerSelectOrInput
                          key={`wicket-fielder-${draftLive.bowlingShort}`}
                          value={wicketFielder}
                          onChange={(next) => {
                            setWicketFielder(next);
                            setWicketCommTouched(false);
                          }}
                          options={bowlingNameOptions}
                          placeholder="Select fielder"
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#EFC6C6] rounded-md text-[#141E1A]"
                        />
                      </label>
                    )}
                    <label className="text-[11px] text-[#4B5B54] space-y-1">
                      <span>Next Batter Coming In (or leave blank to choose after)</span>
                      <PlayerSelectOrInput
                        key={`wicket-next-${draftLive.battingShort}-${draftLive.inningsNumber}-${outBatterNames.length}`}
                        value={wicketNextBatter}
                        onChange={setWicketNextBatter}
                        options={battingNameOptions}
                        placeholder="Choose next batter..."
                        disabledOptionNames={[
                          ...outBatterNames,
                          draftLive.strikerName,
                          draftLive.nonStrikerName,
                        ]}
                        disabledReason="out / at crease"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#EFC6C6] rounded-md text-[#141E1A]"
                      />
                    </label>
                    {wicketType === 'run-out' && (
                      <label className="text-[11px] text-[#4B5B54] space-y-1">
                        <span>Runs Completed Before Out</span>
                        <input
                          type="number"
                          min={0}
                          max={6}
                          value={wicketRuns}
                          onChange={(e) => {
                            const cleaned = e.target.value.replace(/^0+(?=\d)/, '');
                            setWicketRuns(cleaned);
                            setWicketCommTouched(false);
                          }}
                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#EFC6C6] rounded-md text-[#141E1A]"
                        />
                      </label>
                    )}
                  </div>

                  <label className="block text-[11px] text-[#4B5B54] space-y-1">
                    <span>Auto-Generated Commentary Sentence (editable)</span>
                    <textarea
                      rows={2}
                      value={wicketCommentary}
                      onChange={(e) => {
                        setWicketCommTouched(true);
                        setWicketCommentary(e.target.value);
                      }}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#EFC6C6] rounded-md text-[#141E1A]"
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2 text-xs font-medium bg-[#9E2A2B] text-white rounded-md hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    Confirm &amp; Record Wicket
                  </button>
                </form>
              )}

              {isAdmin && !isActiveStaff && (
                <div className="p-3.5 sm:p-4 rounded-lg border border-[#DCE3DE] bg-[#FAFBF9] space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 border-b border-[#E4EAE5] pb-2.5">
                    <div className="flex items-center gap-2">
                      <Shield className="w-4 h-4 text-[#124E36] shrink-0" aria-hidden="true" />
                      <p className="text-xs font-semibold text-[#141E1A]">
                        Admin Override Controls
                      </p>
                    </div>
                    <p className="text-[11px] text-[#5B6B64]">
                      Admin only &middot; Innings switching, match completion, and stats sync run automatically.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="text-xs text-[#4B5B54] space-y-1">
                      <span>Match Status</span>
                      <select
                        value={draftLive.status}
                        disabled={busy}
                        onChange={(e) =>
                          setDraftLive({ ...draftLive, status: e.target.value as LiveMatchStatus })
                        }
                        className="w-full min-h-[40px] px-2.5 py-2 text-sm sm:text-xs border border-[#DCE3DE] rounded-md text-[#141E1A] bg-white"
                      >
                        <option value="upcoming">Standby</option>
                        <option value="live">Live</option>
                        <option value="innings-break">Innings Break</option>
                        <option value="completed">Completed</option>
                      </select>
                    </label>
                    <label className="text-xs text-[#4B5B54] space-y-1">
                      <span>Format (from scheduled match)</span>
                      <select
                        value={draftLive.format}
                        disabled
                        className="w-full min-h-[40px] px-2.5 py-2 text-sm sm:text-xs border border-[#DCE3DE] rounded-md text-[#64756D] bg-[#EEF2EF] cursor-not-allowed"
                      >
                        <option value="Overarm">Overarm</option>
                        <option value="Underarm">Underarm</option>
                      </select>
                    </label>
                    <label className="text-xs text-[#4B5B54] space-y-1">
                      <span>Runs</span>
                      <input
                        type="number"
                        min={0}
                        disabled={busy}
                        value={draftLive.runs}
                        onChange={(e) =>
                          setDraftLive({ ...draftLive, runs: Math.max(0, Number(e.target.value)) })
                        }
                        className="w-full min-h-[40px] px-2.5 py-2 text-sm sm:text-xs font-mono border border-[#DCE3DE] rounded-md text-[#141E1A] bg-white"
                      />
                    </label>
                    <label className="text-xs text-[#4B5B54] space-y-1">
                      <span>Wickets</span>
                      <input
                        type="number"
                        min={0}
                        max={10}
                        disabled={busy}
                        value={draftLive.wickets}
                        onChange={(e) =>
                          setDraftLive({
                            ...draftLive,
                            wickets: Math.max(0, Math.min(10, Number(e.target.value))),
                          })
                        }
                        className="w-full min-h-[40px] px-2.5 py-2 text-sm sm:text-xs font-mono border border-[#DCE3DE] rounded-md text-[#141E1A] bg-white"
                      />
                    </label>
                    <label className="sm:col-span-2 text-xs text-[#4B5B54] space-y-1">
                      <span>Status Note</span>
                      <input
                        disabled={busy}
                        value={draftLive.statusNote}
                        onChange={(e) =>
                          setDraftLive({ ...draftLive, statusNote: e.target.value })
                        }
                        className="w-full min-h-[40px] px-2.5 py-2 text-sm sm:text-xs border border-[#DCE3DE] rounded-md text-[#141E1A] bg-white"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-1 sm:flex sm:flex-wrap sm:items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await saveLiveScore(draftLive);
                          showNotice('ok', 'Live scoreboard saved.');
                        } catch (err) {
                          showNotice('err', err instanceof Error ? err.message : 'Save failed.');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-xs font-medium bg-[#141E1A] text-white rounded-md hover:bg-[#23322C] disabled:opacity-40 cursor-pointer"
                    >
                      Save Score Details
                    </button>
                    {deliveries.length > 0 && (
                      !confirmRollback ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmRollback(true)}
                          className="w-full sm:w-auto min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#E7C680] bg-[#FEF6E6] text-[#7A5200] rounded-md hover:bg-[#FCEAC4] disabled:opacity-40 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          Rollback Last Ball
                        </button>
                      ) : (
                        <div className="flex items-center gap-2 w-full sm:w-auto">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRollbackLastBall()}
                            className="flex-1 sm:flex-none min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#9C6F19] text-white rounded-md hover:opacity-90 disabled:opacity-40 cursor-pointer"
                          >
                            Confirm Rollback
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmRollback(false)}
                            className="flex-1 sm:flex-none min-h-[40px] px-3 py-2 text-xs font-medium border border-[#DCE3DE] bg-white text-[#4B5B54] rounded-md cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      )
                    )}
                    {draftLive.activeMatchId && draftLive.status !== 'completed' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleCompleteActiveMatch()}
                        className="w-full sm:w-auto min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] disabled:opacity-40 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Complete Match &amp; Sync Stats
                      </button>
                    )}
                    {!confirmResetLive ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmResetLive(true)}
                        className="w-full sm:w-auto min-h-[40px] px-3.5 py-2 text-xs font-medium border border-[#EFC6C6] bg-white text-[#9E2A2B] rounded-md hover:bg-[#FDF2F2] cursor-pointer"
                      >
                        Delete Live Score
                      </button>
                    ) : (
                      <div className="flex items-center gap-2 w-full sm:w-auto">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await removeLiveScore(draftLive.id || 'current');
                              setConfirmResetLive(false);
                              showNotice('ok', 'Live scoreboard deleted.');
                            } catch (err) {
                              showNotice('err', err instanceof Error ? err.message : 'Delete failed.');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="flex-1 sm:flex-none min-h-[40px] px-3 py-2 text-xs font-medium bg-[#9E2A2B] text-white rounded-md cursor-pointer"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmResetLive(false)}
                          className="flex-1 sm:flex-none min-h-[40px] px-3 py-2 text-xs font-medium border border-[#DCE3DE] bg-white text-[#4B5B54] rounded-md cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
            )
          )}

          {/* 6. EXCEL PLAYER IMPORT & ARCHIVE HISTORY (Admin only) */}
          {tab === 'import' && isAdmin && (
            <ExcelImportHistoryTab
              defaultLeagueName={profile.name}
              teams={teams}
              existingPlayers={players}
              existingMatches={matches}
              archives={auctionArchives}
              busy={busy}
              setBusy={setBusy}
              showNotice={showNotice}
            />
          )}

          {/* 7. HOME PAGE SLIDESHOW (Admin only) */}
          {tab === 'home' && isAdmin && (
            <HomePageManagerTab
              profile={profile}
              slides={homeSlides}
              busy={busy}
              setBusy={setBusy}
              showNotice={showNotice}
            />
          )}

          {/* 8. USERS & ACCESS (Admin only) */}
          {tab === 'users' && isAdmin && (
            <UsersAccessTab
              users={appUsers}
              busy={busy}
              setBusy={setBusy}
              showNotice={showNotice}
            />
          )}
            </div>
          </div>
        </>
      )}

      {/* Toss Modal when starting a scheduled match live */}
      {tossFixture && (
        <div
          className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center p-4"
          onClick={() => setTossFixture(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Match Toss"
        >
          <form
            onSubmit={handleConfirmStartLive}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-xl border border-[#DCE3DE] p-5 sm:p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#DCE3DE] pb-3">
              <div>
                <p className="text-xs font-medium text-[#124E36] flex items-center gap-1">
                  <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
                  Pre-Match Toss
                </p>
                <h3 className="font-display text-xl font-bold text-[#141E1A]">
                  {tossFixture.teamAName} vs {tossFixture.teamBName}
                </h3>
                <p className="text-xs text-[#4B5B54]">
                  {tossFixture.format} · {tossFixture.overs} overs · {tossFixture.venue}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTossFixture(null)}
                aria-label="Close toss popup"
                className="p-1.5 text-[#4B5B54] hover:text-[#141E1A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs text-[#4B5B54] space-y-1">
                <span>Who won the toss?</span>
                <select
                  value={tossWinnerId}
                  onChange={(e) => {
                    const nextWinner = e.target.value;
                    setTossWinnerId(nextWinner);
                    syncTossPlayers(tossFixture, nextWinner, tossDecision);
                  }}
                  className="w-full px-2.5 py-2 text-sm bg-white border border-[#DCE3DE] rounded-md text-[#141E1A]"
                >
                  <option value={tossFixture.teamAId}>{tossFixture.teamAName}</option>
                  <option value={tossFixture.teamBId}>{tossFixture.teamBName}</option>
                </select>
              </label>

              <label className="text-xs text-[#4B5B54] space-y-1">
                <span>Decided to</span>
                <select
                  value={tossDecision}
                  onChange={(e) => {
                    const nextDecision = e.target.value as 'bat' | 'bowl';
                    setTossDecision(nextDecision);
                    syncTossPlayers(tossFixture, tossWinnerId, nextDecision);
                  }}
                  className="w-full px-2.5 py-2 text-sm bg-white border border-[#DCE3DE] rounded-md text-[#141E1A]"
                >
                  <option value="bat">Bat First</option>
                  <option value="bowl">Bowl First</option>
                </select>
              </label>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-[#EDF1EE]">
              <p className="text-xs font-medium text-[#141E1A]">
                Opening Players ({tossBatTeamName} batting first · {tossBatOptions.length}{' '}
                {tossBatOptions.length === 1 ? 'player' : 'players'})
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="text-[11px] text-[#4B5B54] space-y-1">
                  <span>Striker ({tossBatTeamName})</span>
                  <PlayerSelectOrInput
                    key={`toss-striker-${tossBatTeamId}-${tossBatTeamName}`}
                    value={tossStriker}
                    onChange={setTossStriker}
                    options={tossBatOptions}
                    placeholder="Select opening striker"
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DCE3DE] rounded-md text-[#141E1A]"
                  />
                </label>
                <label className="text-[11px] text-[#4B5B54] space-y-1">
                  <span>Non-Striker ({tossBatTeamName})</span>
                  <PlayerSelectOrInput
                    key={`toss-nonstriker-${tossBatTeamId}-${tossBatTeamName}`}
                    value={tossNonStriker}
                    onChange={setTossNonStriker}
                    options={tossBatOptions}
                    placeholder="Select opening non-striker"
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DCE3DE] rounded-md text-[#141E1A]"
                  />
                </label>
              </div>
              <label className="block text-[11px] text-[#4B5B54] space-y-1">
                <span>
                  Opening Bowler ({tossBowlTeamName} · {tossBowlOptions.length}{' '}
                  {tossBowlOptions.length === 1 ? 'player' : 'players'})
                </span>
                <PlayerSelectOrInput
                  key={`toss-bowler-${tossBowlTeamId}-${tossBowlTeamName}`}
                  value={tossBowler}
                  onChange={setTossBowler}
                  options={tossBowlOptions}
                  placeholder="Select opening bowler"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DCE3DE] rounded-md text-[#141E1A]"
                />
              </label>
              {tossBatRoster.length === 0 || tossBowlRoster.length === 0 ? (
                <p className="text-[11px] text-[#8A611C]">
                  Note: If a team has no auction-sold players yet, all registered players are listed as fallback.
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5 pt-2 border-t border-[#EDF1EE]">
              {isAdmin ? (
                <label className="block text-xs font-medium text-[#141E1A] space-y-1">
                  <span>Assign Staff Scorer (1 staff = 1 live match)</span>
                  <select
                    value={tossScorerEmail}
                    onChange={(e) => setTossScorerEmail(e.target.value)}
                    className="w-full min-h-[40px] px-2.5 py-2 text-sm bg-white border border-[#DCE3DE] rounded-md text-[#141E1A]"
                  >
                    {eligibleStaffScorers.map((u) => {
                      const emailKey = u.email.toLowerCase();
                      const busyWith = busyScorerMap.get(emailKey);
                      return (
                        <option key={emailKey} value={emailKey} disabled={Boolean(busyWith)}>
                          {u.displayName} ({emailKey})
                          {busyWith ? ` — Busy: ${busyWith.matchTitle}` : ''}
                        </option>
                      );
                    })}
                    <option value={BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()}>
                      Admin (Self-score: {BOOTSTRAPPED_ADMIN_EMAIL})
                    </option>
                  </select>
                </label>
              ) : (
                <div className="text-xs space-y-1">
                  <p className="font-medium text-[#141E1A]">Assigned Scorer (1 staff = 1 live match)</p>
                  <p className="px-2.5 py-2 rounded-md border border-[#DCE3DE] bg-[#F5F7F5] text-[#141E1A]">
                    {appUser?.displayName || user?.displayName || userEmailLower} ({userEmailLower})
                  </p>
                  {busyScorerMap.has(userEmailLower) && (
                    <p className="text-[11px] text-[#9E2A2B]">
                      You are already scoring &ldquo;{busyScorerMap.get(userEmailLower)?.matchTitle}&rdquo;. Complete that match before starting another one.
                    </p>
                  )}
                </div>
              )}
              <p className="text-[11px] text-[#5B6B64]">
                The assigned scorer will be tightly locked to this match until it is completed.
              </p>
            </div>

            {tossError && (
              <div
                role="alert"
                className="p-2.5 rounded-md border border-[#E5B8B8] bg-[#FDF2F2] text-[#9E2A2B] text-xs break-all max-h-28 overflow-y-auto"
              >
                {tossError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setTossError(null);
                  setTossFixture(null);
                }}
                className="px-3.5 py-2 text-xs font-medium border border-[#DCE3DE] rounded-md text-[#4B5B54] hover:text-[#141E1A] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || (!isAdmin && busyScorerMap.has(userEmailLower))}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] disabled:opacity-50 cursor-pointer"
              >
                <Radio className="w-3.5 h-3.5" aria-hidden="true" />
                Start Live Match
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
