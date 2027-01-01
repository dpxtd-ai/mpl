import { useEffect, useState } from 'react';
import { signInWithPopup, type User } from 'firebase/auth';
import {
  ArrowLeftRight,
  Gavel,
  Pencil,
  Plus,
  Radio,
  Trash2,
  Upload,
  User as UserIcon,
  X,
} from 'lucide-react';
import {
  activateMatchLive,
  assignPlayerToTeam,
  compressPlayerPhoto,
  formatOvers,
  releasePlayerToPool,
  removeLiveScore,
  removeMatchFixture,
  removePlayer,
  removeTeam,
  sanitizeId,
  saveLiveScore,
  saveMatchFixture,
  savePlayer,
  saveTeam,
  updateLiveScoreScoring,
} from '../lib/cricketService';
import { auth, BOOTSTRAPPED_ADMIN_EMAIL, googleProvider } from '../lib/firebase';
import { ExcelImportHistoryTab } from './ExcelImportHistoryTab';
import { HomePageManagerTab } from './HomePageManagerTab';
import { UsersAccessTab } from './UsersAccessTab';
import type {
  AppUser,
  AuctionArchive,
  HomeSlide,
  LiveMatchStatus,
  LiveScore,
  MatchFixture,
  MatchFormat,
  MatchStatus,
  Player,
  PlayerRole,
  Team,
  TeamProfile,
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
  live: LiveScore;
  players: Player[];
  matches: MatchFixture[];
  isLiveSynced: boolean;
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
  live,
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
  const [newVenue, setNewVenue] = useState('Greenfield Oval');
  const [newStatus, setNewStatus] = useState<MatchStatus>('upcoming');

  // Scorer state
  const [commentaryInput, setCommentaryInput] = useState('');
  const [draftLive, setDraftLive] = useState<LiveScore>(live);
  const [confirmResetLive, setConfirmResetLive] = useState(false);

  // Admin inline edit state
  const [editingTeam, setEditingTeam] = useState<Team | null>(null);
  const [editingPlayer, setEditingPlayer] = useState<Player | null>(null);
  const [editingMatch, setEditingMatch] = useState<MatchFixture | null>(null);
  const [editingSaleId, setEditingSaleId] = useState<string | null>(null);
  const [editingSaleTeamId, setEditingSaleTeamId] = useState('');
  const [editingSalePoints, setEditingSalePoints] = useState('');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, open]);

  useEffect(() => {
    setDraftLive(live);
  }, [live]);

  useEffect(() => {
    if (!auctionPlayerId && players.length > 0) {
      const firstUnsold = players.find((p) => p.auctionStatus === 'unsold') ?? players[0];
      setAuctionPlayerId(firstUnsold.id);
      setAuctionBuyPoints(String(firstUnsold.basePoints || 500));
    }
  }, [players, auctionPlayerId]);

  useEffect(() => {
    if (!auctionTeamId && teams.length > 0) {
      setAuctionTeamId(teams[0].id);
    }
    if (!teamAId && teams.length > 0) {
      setTeamAId(teams[0].id);
    }
    if (!teamBId && teams.length > 1) {
      setTeamBId(teams[1].id);
    }
  }, [teams, auctionTeamId, teamAId, teamBId]);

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

  const isAdmin =
    Boolean(user) &&
    user?.email === BOOTSTRAPPED_ADMIN_EMAIL &&
    user?.emailVerified === true;

  const isActiveStaff = Boolean(user) && !isAdmin && Boolean(appUser?.active);
  const canTeams = isAdmin || (isActiveStaff && Boolean(appUser?.canTeams));
  const canRegister = isAdmin || (isActiveStaff && Boolean(appUser?.canRegister));
  const canAuction = isAdmin || (isActiveStaff && Boolean(appUser?.canAuction));
  const canSchedule = isAdmin || (isActiveStaff && Boolean(appUser?.canSchedule));
  const canScorer = isAdmin || (isActiveStaff && Boolean(appUser?.canScorer));
  const hasAnyStaffPerm = canTeams || canRegister || canAuction || canSchedule || canScorer;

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
      const pts = Math.max(0, Math.round(Number(newTeamPoints) || 10000));
      const code = (newTeamCode.trim() || newTeamName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4))
        .toUpperCase()
        .slice(0, 6);
      const team: Team = {
        id: teamId,
        name: newTeamName.trim(),
        shortCode: code,
        ownerName: newTeamOwner.trim() || 'Team Owner',
        totalPoints: pts,
        remainingPoints: pts,
        playersCount: 0,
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
      await saveTeam({
        ...editingTeam,
        name: editingTeam.name.trim(),
        shortCode: editingTeam.shortCode.trim().toUpperCase().slice(0, 6) || 'TM',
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
        venue: editingMatch.venue.trim() || 'Greenfield Oval',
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
        photoUrl: newPlayerPhoto.trim(),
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
        const nextUnsold = players.find((p) => p.id !== player.id && p.auctionStatus === 'unsold');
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
        venue: newVenue.trim() || 'Greenfield Oval',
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

  const applyBall = async (ball: '0' | '1' | '2' | '3' | '4' | '6' | 'W' | 'Wd' | 'Nb') => {
    if (!canScorer) return;
    setBusy(true);
    setFeedback(null);
    try {
      const next: LiveScore = { ...draftLive, status: 'live' };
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

      next.runs += runsAdded;
      next.bowlerRuns += runsAdded;

      if (!isExtra) {
        next.legalBalls += 1;
        next.bowlerLegalBalls += 1;
        next.strikerBalls += 1;
      }

      if (ball === 'W') {
        next.wickets = Math.min(10, next.wickets + 1);
        next.bowlerWickets = Math.min(10, next.bowlerWickets + 1);
      } else if (!isExtra) {
        next.strikerRuns += runsAdded;
        if (ball === '4') next.strikerFours += 1;
        if (ball === '6') next.strikerSixes += 1;
      }

      if (next.target > 0) {
        const needed = next.target - next.runs;
        const left = Math.max(0, next.oversLimit * 6 - next.legalBalls);
        if (needed <= 0) {
          next.status = 'completed';
          next.statusNote = `${next.battingTeam} won by ${Math.max(0, 10 - next.wickets)} wickets`;
        } else if (next.wickets >= 10 || left === 0) {
          next.status = 'completed';
          next.statusNote = `${next.bowlingTeam} won by ${Math.max(0, needed - 1)} runs`;
        } else {
          next.statusNote = `${next.battingTeam} need ${needed} runs in ${left} balls`;
        }
      } else {
        next.statusNote = `${next.battingTeam} ${next.runs}/${next.wickets} (${formatOvers(next.legalBalls)}/${next.oversLimit} ov)`;
      }

      const overLabel = formatOvers(next.legalBalls);
      const textNote =
        commentaryInput.trim() ||
        `${overLabel} — ${next.bowlerName} to ${next.strikerName}, ${
          ball === 'W'
            ? 'WICKET!'
            : ball === 'Wd'
              ? 'wide, 1 extra.'
              : ball === 'Nb'
                ? 'no ball, 1 extra.'
                : ball === '0'
                  ? 'no run.'
                  : `${runsAdded} run${runsAdded === 1 ? '' : 's'}.`
        }`;

      next.recentBalls = [...next.recentBalls, ball].slice(-12);
      next.lastCommentary = textNote;
      next.commentaryLog = [textNote, ...next.commentaryLog].slice(0, 12);

      const shouldSwapForRuns = !isExtra && (ball === '1' || ball === '3');
      const shouldSwapForOver = !isExtra && next.legalBalls % 6 === 0;
      if (shouldSwapForRuns !== shouldSwapForOver) {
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

      if (isAdmin) {
        await saveLiveScore(next);
      } else {
        await updateLiveScoreScoring(next);
      }
      setDraftLive(next);
      setCommentaryInput('');
      showNotice(
        'ok',
        `Recorded ${ball} · ${next.battingShort} ${next.runs}/${next.wickets} (${overLabel})`
      );
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Unable to save ball.');
    } finally {
      setBusy(false);
    }
  };

  const selectedAuctionTeam = teams.find((t) => t.id === auctionTeamId);
  const selectedAuctionPlayer = players.find((p) => p.id === auctionPlayerId);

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
            <div className="max-w-[1100px] w-full mx-auto px-4 sm:px-6 pt-1 flex items-center gap-1 overflow-x-auto overflow-y-hidden">
              {visibleTabs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setFeedback(null);
                    setTab(item.id);
                  }}
                  className={`px-3 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
                {teams.map((t) => (
                  <li key={t.id} className="py-3 space-y-3 text-sm">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="font-medium text-[#141E1A]">
                          {t.name} <span className="font-mono text-xs text-[#64756D]">({t.shortCode})</span>
                        </p>
                        <p className="text-xs text-[#4B5B54] font-mono tabular-nums">
                          Owner: {t.ownerName} · Credit: {t.remainingPoints.toLocaleString()} / {t.totalPoints.toLocaleString()} pts · {t.playersCount} players
                        </p>
                      </div>
                      {isAdmin && (
                        <div className="flex items-center gap-1 shrink-0">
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
                ))}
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
                  {newPlayerPhoto ? (
                    <img
                      src={newPlayerPhoto}
                      alt="Player preview"
                      className="w-16 h-16 rounded-md object-cover border border-[#DCE3DE] shrink-0"
                    />
                  ) : (
                    <span className="w-16 h-16 rounded-md bg-[#EEF2EF] border border-[#DCE3DE] inline-flex items-center justify-center text-[#4B5B54] shrink-0">
                      <UserIcon className="w-6 h-6" aria-hidden="true" />
                    </span>
                  )}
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
                      placeholder="Or paste HTTPS image URL"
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
                          {p.photoUrl ? (
                            <img
                              src={p.photoUrl}
                              alt={p.name}
                              className="w-8 h-8 rounded-sm object-cover shrink-0"
                            />
                          ) : (
                            <span className="w-8 h-8 rounded-sm bg-[#EEF2EF] inline-flex items-center justify-center text-[#4B5B54] shrink-0">
                              <UserIcon className="w-4 h-4" aria-hidden="true" />
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="font-medium text-[#141E1A] truncate">{p.name}</p>
                            <p className="text-xs text-[#4B5B54] font-mono tabular-nums">
                              #{p.jerseyNumber} · Base {p.basePoints.toLocaleString()} pts ·{' '}
                              {p.auctionStatus === 'sold'
                                ? `Sold to ${p.teamName} (${p.soldPoints.toLocaleString()} pts)`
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
                      .filter((p) => isAdmin || p.auctionStatus === 'unsold')
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.auctionStatus === 'sold' ? `Sold · ${p.teamName}` : `Unsold · Base ${p.basePoints}`})
                        </option>
                      ))}
                  </select>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block text-xs text-[#4B5B54] space-y-1">
                    <span>Winning Team</span>
                    <select
                      disabled={!canAuction}
                      value={auctionTeamId}
                      onChange={(e) => setAuctionTeamId(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A] bg-white"
                    >
                      <option value="">Select team…</option>
                      {teams.map((t) => (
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
                            <div>
                              <p className="font-medium text-[#141E1A]">{p.name}</p>
                              <p className="text-xs text-[#4B5B54] font-mono tabular-nums">
                                {p.teamName} · {p.soldPoints.toLocaleString()} pts
                              </p>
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
                                {teams.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.name} ({t.remainingPoints.toLocaleString()} left)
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
                          </p>
                        </div>
                        {isAdmin && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await activateMatchLive(m);
                                  setTab('scorer');
                                  showNotice(
                                    'ok',
                                    `${m.teamAName} vs ${m.teamBName} is now LIVE!`
                                  );
                                } catch (err) {
                                  showNotice(
                                    'err',
                                    err instanceof Error ? err.message : 'Failed to start match.'
                                  );
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] cursor-pointer whitespace-nowrap"
                            >
                              <Radio className="w-3 h-3" aria-hidden="true" />
                              Start Live
                            </button>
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
                          </div>
                        )}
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
            <div className="space-y-6">
              <div className="p-4 bg-[#0D261C] text-white rounded-md flex items-baseline justify-between gap-4">
                <div>
                  <p className="text-xs text-[#B8CEC1]">
                    {draftLive.battingTeam} · {draftLive.format}
                  </p>
                  <p className="font-mono tabular-nums text-3xl font-semibold">
                    {draftLive.runs}/{draftLive.wickets}
                    <span className="text-sm text-[#B8CEC1] ml-2">
                      ({formatOvers(draftLive.legalBalls)}/{draftLive.oversLimit} ov)
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!canScorer || busy}
                  onClick={async () => {
                    const swapped: LiveScore = {
                      ...draftLive,
                      strikerName: draftLive.nonStrikerName,
                      strikerRuns: draftLive.nonStrikerRuns,
                      strikerBalls: draftLive.nonStrikerBalls,
                      strikerFours: draftLive.nonStrikerFours,
                      strikerSixes: draftLive.nonStrikerSixes,
                      nonStrikerName: draftLive.strikerName,
                      nonStrikerRuns: draftLive.strikerRuns,
                      nonStrikerBalls: draftLive.strikerBalls,
                      nonStrikerFours: draftLive.strikerFours,
                      nonStrikerSixes: draftLive.strikerSixes,
                    };
                    setDraftLive(swapped);
                    if (canScorer) {
                      setBusy(true);
                      try {
                        if (isAdmin) {
                          await saveLiveScore(swapped);
                        } else {
                          await updateLiveScoreScoring(swapped);
                        }
                        showNotice('ok', 'Strike swapped.');
                      } catch (err) {
                        showNotice('err', err instanceof Error ? err.message : 'Could not swap strike.');
                      } finally {
                        setBusy(false);
                      }
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/10 hover:bg-white/20 rounded-sm disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
                  Swap Strike
                </button>
              </div>

              <input
                type="text"
                value={commentaryInput}
                onChange={(e) => setCommentaryInput(e.target.value)}
                disabled={!canScorer}
                placeholder="Optional ball commentary note"
                className="w-full px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
              />

              <div className="grid grid-cols-5 gap-2">
                {(['0', '1', '2', '3', '4', '6', 'W', 'Wd', 'Nb'] as const).map((ball) => (
                  <button
                    key={ball}
                    type="button"
                    disabled={!canScorer || busy}
                    onClick={() => applyBall(ball)}
                    className={`py-2.5 text-sm font-mono font-semibold rounded-md border cursor-pointer disabled:opacity-40 ${
                      ball === 'W'
                        ? 'bg-[#9E2A2B] border-[#9E2A2B] text-white'
                        : ball === '4' || ball === '6'
                          ? 'bg-[#124E36] border-[#124E36] text-white'
                          : 'bg-white border-[#DCE3DE] text-[#141E1A] hover:bg-[#F1F4F2]'
                    }`}
                  >
                    {ball}
                  </button>
                ))}
              </div>

              {isAdmin && (
                <>
                  <div className="pt-4 border-t border-[#DCE3DE] grid grid-cols-2 gap-3">
                    <label className="text-xs text-[#4B5B54] space-y-1">
                      <span>Match Status</span>
                      <select
                        value={draftLive.status}
                        disabled={busy}
                        onChange={(e) =>
                          setDraftLive({ ...draftLive, status: e.target.value as LiveMatchStatus })
                        }
                        className="w-full px-2.5 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A] bg-white"
                      >
                        <option value="upcoming">Standby</option>
                        <option value="live">Live</option>
                        <option value="innings-break">Innings Break</option>
                        <option value="completed">Completed</option>
                      </select>
                    </label>
                    <label className="text-xs text-[#4B5B54] space-y-1">
                      <span>Format</span>
                      <select
                        value={draftLive.format}
                        disabled={busy}
                        onChange={(e) =>
                          setDraftLive({ ...draftLive, format: e.target.value as MatchFormat })
                        }
                        className="w-full px-2.5 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A] bg-white"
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
                        className="w-full px-2.5 py-2 text-sm font-mono border border-[#DCE3DE] rounded-md text-[#141E1A]"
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
                        className="w-full px-2.5 py-2 text-sm font-mono border border-[#DCE3DE] rounded-md text-[#141E1A]"
                      />
                    </label>
                    <label className="text-xs text-[#4B5B54] space-y-1">
                      <span>Striker</span>
                      <input
                        disabled={busy}
                        value={draftLive.strikerName}
                        onChange={(e) =>
                          setDraftLive({ ...draftLive, strikerName: e.target.value })
                        }
                        className="w-full px-2.5 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
                      />
                    </label>
                    <label className="text-xs text-[#4B5B54] space-y-1">
                      <span>Bowler</span>
                      <input
                        disabled={busy}
                        value={draftLive.bowlerName}
                        onChange={(e) =>
                          setDraftLive({ ...draftLive, bowlerName: e.target.value })
                        }
                        className="w-full px-2.5 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
                      />
                    </label>
                    <label className="col-span-2 text-xs text-[#4B5B54] space-y-1">
                      <span>Status Note</span>
                      <input
                        disabled={busy}
                        value={draftLive.statusNote}
                        onChange={(e) =>
                          setDraftLive({ ...draftLive, statusNote: e.target.value })
                        }
                        className="w-full px-2.5 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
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
                      className="px-4 py-2 text-xs font-medium bg-[#141E1A] text-white rounded-md hover:bg-[#23322C] disabled:opacity-40 cursor-pointer"
                    >
                      Save Score Details
                    </button>
                    {!confirmResetLive ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmResetLive(true)}
                        className="px-3.5 py-2 text-xs font-medium border border-[#EFC6C6] bg-white text-[#9E2A2B] rounded-md hover:bg-[#FDF2F2] cursor-pointer"
                      >
                        Delete Live Score
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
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
                          className="px-3 py-2 text-xs font-medium bg-[#9E2A2B] text-white rounded-md cursor-pointer"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmResetLive(false)}
                          className="px-3 py-2 text-xs font-medium border border-[#DCE3DE] bg-white text-[#4B5B54] rounded-md cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {/* 6. EXCEL PLAYER IMPORT & ARCHIVE HISTORY (Admin only) */}
          {tab === 'import' && isAdmin && (
            <ExcelImportHistoryTab
              defaultLeagueName={profile.name}
              teams={teams}
              existingPlayers={players}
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

          {/* 7. USERS & ACCESS (Admin only) */}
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
    </div>
  );
}
