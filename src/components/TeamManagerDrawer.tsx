import { useEffect, useState } from 'react';
import { signInWithPopup, signOut, type User } from 'firebase/auth';
import { ArrowLeftRight, Database, LogOut, Plus, Trash2, X } from 'lucide-react';
import {
  formatOvers,
  removeMatchFixture,
  removePlayer,
  sanitizeId,
  saveLiveScore,
  saveMatchFixture,
  savePlayer,
  seedInitialClubData,
} from '../lib/cricketService';
import { auth, BOOTSTRAPPED_ADMIN_EMAIL, googleProvider } from '../lib/firebase';
import type {
  LiveMatchStatus,
  LiveScore,
  MatchFixture,
  MatchFormat,
  MatchStatus,
  Player,
  PlayerRole,
} from '../types/cricket';

export type ManagerTab = 'scorer' | 'squad' | 'schedule' | 'deploy';

interface TeamManagerDrawerProps {
  open: boolean;
  initialTab: ManagerTab;
  onClose: () => void;
  user: User | null;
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
  live,
  players,
  matches,
  isLiveSynced,
}: TeamManagerDrawerProps) {
  const [tab, setTab] = useState<ManagerTab>(initialTab);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [commentaryInput, setCommentaryInput] = useState('');
  const [draftLive, setDraftLive] = useState<LiveScore>(live);

  // Add player form state
  const [newPlayerName, setNewPlayerName] = useState('');
  const [newPlayerNum, setNewPlayerNum] = useState('12');
  const [newPlayerRole, setNewPlayerRole] = useState<PlayerRole>('batter');
  const [newPlayerRuns, setNewPlayerRuns] = useState('0');
  const [newPlayerWkts, setNewPlayerWkts] = useState('0');
  const [newPlayerAvg, setNewPlayerAvg] = useState('0');
  const [newPlayerSR, setNewPlayerSR] = useState('0');

  // Add match form state
  const [newOpponent, setNewOpponent] = useState('');
  const [newOppShort, setNewOppShort] = useState('');
  const [newFormat, setNewFormat] = useState<MatchFormat>('T20');
  const [newDate, setNewDate] = useState('Sat, 30 Jan 2027');
  const [newTime, setNewTime] = useState('14:00 GMT');
  const [newVenue, setNewVenue] = useState('Greenfield Oval, Bristol');
  const [newStatus, setNewStatus] = useState<MatchStatus>('upcoming');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, open]);

  useEffect(() => {
    setDraftLive(live);
  }, [live]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const isAdmin =
    Boolean(user) &&
    user?.email === BOOTSTRAPPED_ADMIN_EMAIL &&
    user?.emailVerified === true;

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
  };

  const handleSignIn = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      await signInWithPopup(auth, googleProvider);
      showNotice('ok', 'Signed in successfully.');
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Sign-in was canceled.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    try {
      await signOut(auth);
      showNotice('ok', 'Signed out.');
    } finally {
      setBusy(false);
    }
  };

  const handleSeed = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      await seedInitialClubData();
      showNotice('ok', 'Club roster, fixtures, and live scoreboard saved to Firebase.');
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to seed database.');
    } finally {
      setBusy(false);
    }
  };

  const applyBall = async (ball: '0' | '1' | '2' | '3' | '4' | '6' | 'W' | 'Wd' | 'Nb') => {
    if (!isAdmin) return;
    setBusy(true);
    setFeedback(null);
    try {
      const next: LiveScore = { ...draftLive };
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

      // Compute status note automatically if chasing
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

      // Rotate strike on odd runs or end of legal over
      const shouldSwapForRuns = !isExtra && (ball === '1' || ball === '3');
      const shouldSwapForOver = !isExtra && next.legalBalls % 6 === 0;
      if (shouldSwapForRuns !== shouldSwapForOver) {
        const tmpName = next.strikerName;
        const tmpRuns = next.strikerRuns;
        const tmpBalls = next.strikerBalls;
        const tmpFours = next.strikerFours;
        const tmpSixes = next.strikerSixes;
        next.strikerName = next.nonStrikerName;
        next.strikerRuns = next.nonStrikerRuns;
        next.strikerBalls = next.nonStrikerBalls;
        next.strikerFours = next.nonStrikerFours;
        next.strikerSixes = next.nonStrikerSixes;
        next.nonStrikerName = tmpName;
        next.nonStrikerRuns = tmpRuns;
        next.nonStrikerBalls = tmpBalls;
        next.nonStrikerFours = tmpFours;
        next.nonStrikerSixes = tmpSixes;
      }

      await saveLiveScore(next);
      setDraftLive(next);
      setCommentaryInput('');
      showNotice('ok', `Recorded ${ball} · ${next.battingShort} ${next.runs}/${next.wickets} (${overLabel})`);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Unable to save ball.');
    } finally {
      setBusy(false);
    }
  };

  const handleSwapStrike = async () => {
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
    if (isAdmin) {
      setBusy(true);
      try {
        await saveLiveScore(swapped);
        showNotice('ok', 'Strike swapped and synced.');
      } catch (err) {
        showNotice('err', err instanceof Error ? err.message : 'Failed to swap strike.');
      } finally {
        setBusy(false);
      }
    }
  };

  const handleSaveScoreDetails = async () => {
    if (!isAdmin) return;
    setBusy(true);
    setFeedback(null);
    try {
      await saveLiveScore(draftLive);
      showNotice('ok', 'Match details saved to Firebase.');
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to update match details.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddPlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || newPlayerName.trim().length < 2) return;
    setBusy(true);
    setFeedback(null);
    try {
      const player: Player = {
        id: sanitizeId(`p-${newPlayerName}-${Date.now().toString().slice(-4)}`),
        name: newPlayerName.trim(),
        jerseyNumber: Number(newPlayerNum) || 0,
        role: newPlayerRole,
        battingStyle: 'Right-hand bat',
        bowlingStyle: newPlayerRole === 'bowler' ? 'Right-arm medium' : 'None',
        matches: 1,
        innings: 1,
        runs: Number(newPlayerRuns) || 0,
        highScore: String(Number(newPlayerRuns) || 0),
        battingAvg: Number(newPlayerAvg) || 0,
        strikeRate: Number(newPlayerSR) || 0,
        fifties: 0,
        hundreds: 0,
        wickets: Number(newPlayerWkts) || 0,
        bowlingAvg: 0,
        economy: 0,
        bestBowling: '-',
        catches: 0,
        isCaptain: false,
        featuredSlot: 'none',
        recentScores: [Number(newPlayerRuns) || 0],
        bio: 'First-XI squad member registered for the current season.',
        isPublic: true,
      };
      await savePlayer(player);
      setNewPlayerName('');
      setNewPlayerRuns('0');
      setNewPlayerWkts('0');
      setNewPlayerAvg('0');
      setNewPlayerSR('0');
      showNotice('ok', `Added ${player.name} to the squad.`);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to add player.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || newOpponent.trim().length < 2) return;
    setBusy(true);
    setFeedback(null);
    try {
      const fixture: MatchFixture = {
        id: sanitizeId(`m-${newOpponent}-${Date.now().toString().slice(-4)}`),
        opponent: newOpponent.trim(),
        opponentShort: (newOppShort.trim() || newOpponent.slice(0, 3)).toUpperCase().slice(0, 4),
        format: newFormat,
        date: newDate.trim() || 'TBD',
        time: newTime.trim() || '14:00 GMT',
        venue: newVenue.trim() || 'Greenfield Oval, Bristol',
        isHome: newVenue.toLowerCase().includes('greenfield'),
        status: newStatus,
        series: `${newFormat} League Fixture`,
        homeScore: '',
        opponentScore: '',
        resultSummary: '',
        tossSummary: 'Toss 30 mins before start',
        playerOfMatch: '',
        sortOrder: matches.length + 1,
        isPublic: true,
      };
      await saveMatchFixture(fixture);
      setNewOpponent('');
      setNewOppShort('');
      showNotice('ok', `Scheduled fixture vs ${fixture.opponent}.`);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to add match.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Manage Crestview XI"
    >
      <div
        className="w-full max-w-xl bg-white h-full overflow-y-auto border-l border-[#DCE3DE] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-5 border-b border-[#DCE3DE] flex items-center justify-between gap-4 sticky top-0 bg-white z-10">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-[#141E1A]">
              Manage Team & Scorer
            </h2>
            <p className="text-xs text-[#4B5B54]">
              {isLiveSynced ? 'Connected to live Firebase database' : 'Preview mode — seed database to sync live'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close manager drawer"
            className="w-10 h-10 inline-flex items-center justify-center rounded-md text-[#4B5B54] hover:text-[#141E1A] hover:bg-[#F1F4F2] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Auth bar */}
        <div className="px-6 py-4 bg-[#F6F8F6] border-b border-[#DCE3DE] flex flex-wrap items-center justify-between gap-3">
          {user ? (
            <>
              <div className="text-xs">
                <p className="font-medium text-[#141E1A]">{user.displayName || user.email}</p>
                <p className="text-[#4B5B54]">
                  {isAdmin ? 'Authorized club scorer' : 'Signed in (read-only visitor)'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {isAdmin && !isLiveSynced && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleSeed}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <Database className="w-3.5 h-3.5" aria-hidden="true" />
                    Seed Club Data
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#CBD5CE] bg-white text-[#141E1A] rounded-md hover:bg-[#F1F4F2] cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  Sign Out
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-xs text-[#4B5B54] max-w-xs">
                Sign in with the club admin Google account to update live scores, players, and match schedules.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={handleSignIn}
                className="px-4 py-2 text-xs font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                Sign in with Google
              </button>
            </>
          )}
        </div>

        {/* Navigation tabs */}
        <div className="px-6 pt-4 border-b border-[#DCE3DE] flex items-center gap-1 overflow-x-auto">
          {(
            [
              { id: 'scorer', label: 'Live Scorer' },
              { id: 'squad', label: 'Squad' },
              { id: 'schedule', label: 'Schedule' },
              { id: 'deploy', label: 'GitHub Pages' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === item.id
                  ? 'border-[#124E36] text-[#141E1A]'
                  : 'border-transparent text-[#4B5B54] hover:text-[#141E1A]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {feedback && (
          <div
            className={`mx-6 mt-4 px-3.5 py-2.5 text-xs rounded-md border ${
              feedback.type === 'ok'
                ? 'bg-[#EEF6F2] border-[#BDD8C9] text-[#124E36]'
                : 'bg-[#FDF2F2] border-[#EFC6C6] text-[#9E2A2B]'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div className="p-6 flex-1 space-y-6">
          {tab === 'scorer' && (
            <div className="space-y-6">
              <div className="p-4 bg-[#0D261C] text-white rounded-md flex items-baseline justify-between gap-4">
                <div>
                  <p className="text-xs text-[#B8CEC1]">{draftLive.battingTeam}</p>
                  <p className="font-mono tabular-nums text-3xl font-semibold">
                    {draftLive.runs}/{draftLive.wickets}
                    <span className="text-sm text-[#B8CEC1] ml-2">
                      ({formatOvers(draftLive.legalBalls)} ov)
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!isAdmin || busy}
                  onClick={handleSwapStrike}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/10 hover:bg-white/20 rounded-sm disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
                  Swap Strike
                </button>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-[#141E1A]" htmlFor="ball-comment">
                  Optional ball commentary
                </label>
                <input
                  id="ball-comment"
                  type="text"
                  value={commentaryInput}
                  onChange={(e) => setCommentaryInput(e.target.value)}
                  disabled={!isAdmin}
                  placeholder="e.g. Flicked off the pads past deep square leg"
                  className="w-full px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A] disabled:bg-[#F6F8F6] focus:outline-none focus:border-[#124E36]"
                />
              </div>

              <div>
                <p className="text-xs font-medium text-[#141E1A] mb-2">Record next delivery</p>
                <div className="grid grid-cols-5 gap-2">
                  {(['0', '1', '2', '3', '4', '6', 'W', 'Wd', 'Nb'] as const).map((ball) => (
                    <button
                      key={ball}
                      type="button"
                      disabled={!isAdmin || busy}
                      onClick={() => applyBall(ball)}
                      className={`py-2.5 text-sm font-mono font-semibold rounded-md border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        ball === 'W'
                          ? 'bg-[#9E2A2B] border-[#9E2A2B] text-white hover:bg-[#822122]'
                          : ball === '4' || ball === '6'
                            ? 'bg-[#124E36] border-[#124E36] text-white hover:bg-[#0D3C2A]'
                            : 'bg-white border-[#DCE3DE] text-[#141E1A] hover:bg-[#F1F4F2]'
                      }`}
                    >
                      {ball}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-5 border-t border-[#DCE3DE] space-y-4">
                <p className="text-xs font-medium text-[#141E1A]">Active match details</p>
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs text-[#4B5B54] space-y-1">
                    <span>Status</span>
                    <select
                      value={draftLive.status}
                      disabled={!isAdmin}
                      onChange={(e) =>
                        setDraftLive({ ...draftLive, status: e.target.value as LiveMatchStatus })
                      }
                      className="w-full px-2.5 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A] bg-white"
                    >
                      <option value="live">Live</option>
                      <option value="innings-break">Innings Break</option>
                      <option value="stumps">Stumps</option>
                      <option value="completed">Completed</option>
                    </select>
                  </label>
                  <label className="text-xs text-[#4B5B54] space-y-1">
                    <span>Target</span>
                    <input
                      type="number"
                      min={0}
                      max={1000}
                      disabled={!isAdmin}
                      value={draftLive.target}
                      onChange={(e) =>
                        setDraftLive({ ...draftLive, target: Number(e.target.value) || 0 })
                      }
                      className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-[#DCE3DE] rounded-md text-[#141E1A]"
                    />
                  </label>
                  <label className="text-xs text-[#4B5B54] space-y-1">
                    <span>Striker</span>
                    <input
                      type="text"
                      disabled={!isAdmin}
                      value={draftLive.strikerName}
                      onChange={(e) =>
                        setDraftLive({ ...draftLive, strikerName: e.target.value })
                      }
                      className="w-full px-2.5 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
                    />
                  </label>
                  <label className="text-xs text-[#4B5B54] space-y-1">
                    <span>Current Bowler</span>
                    <input
                      type="text"
                      disabled={!isAdmin}
                      value={draftLive.bowlerName}
                      onChange={(e) =>
                        setDraftLive({ ...draftLive, bowlerName: e.target.value })
                      }
                      className="w-full px-2.5 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
                    />
                  </label>
                </div>
                <button
                  type="button"
                  disabled={!isAdmin || busy}
                  onClick={handleSaveScoreDetails}
                  className="px-4 py-2 text-xs font-medium bg-[#141E1A] text-white rounded-md hover:bg-[#23322C] disabled:opacity-40 cursor-pointer"
                >
                  Save Match Details
                </button>
              </div>
            </div>
          )}

          {tab === 'squad' && (
            <div className="space-y-6">
              <form onSubmit={handleAddPlayer} className="space-y-3 pb-6 border-b border-[#DCE3DE]">
                <p className="text-xs font-medium text-[#141E1A]">Add squad player</p>
                <div className="grid grid-cols-3 gap-2.5">
                  <input
                    required
                    disabled={!isAdmin}
                    value={newPlayerName}
                    onChange={(e) => setNewPlayerName(e.target.value)}
                    placeholder="Full name"
                    className="col-span-2 px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
                  />
                  <input
                    type="number"
                    min={0}
                    max={99}
                    disabled={!isAdmin}
                    value={newPlayerNum}
                    onChange={(e) => setNewPlayerNum(e.target.value)}
                    placeholder="#"
                    className="px-3 py-2 text-sm font-mono border border-[#DCE3DE] rounded-md text-[#141E1A]"
                  />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <select
                    disabled={!isAdmin}
                    value={newPlayerRole}
                    onChange={(e) => setNewPlayerRole(e.target.value as PlayerRole)}
                    className="px-2.5 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A] bg-white"
                  >
                    <option value="batter">Batter</option>
                    <option value="bowler">Bowler</option>
                    <option value="all-rounder">All-Rounder</option>
                    <option value="wicketkeeper">Keeper</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    disabled={!isAdmin}
                    value={newPlayerRuns}
                    onChange={(e) => setNewPlayerRuns(e.target.value)}
                    placeholder="Runs"
                    className="px-2.5 py-2 text-sm font-mono border border-[#DCE3DE] rounded-md text-[#141E1A]"
                  />
                  <input
                    type="number"
                    min={0}
                    step="0.1"
                    disabled={!isAdmin}
                    value={newPlayerAvg}
                    onChange={(e) => setNewPlayerAvg(e.target.value)}
                    placeholder="Avg"
                    className="px-2.5 py-2 text-sm font-mono border border-[#DCE3DE] rounded-md text-[#141E1A]"
                  />
                  <input
                    type="number"
                    min={0}
                    disabled={!isAdmin}
                    value={newPlayerWkts}
                    onChange={(e) => setNewPlayerWkts(e.target.value)}
                    placeholder="Wkts"
                    className="px-2.5 py-2 text-sm font-mono border border-[#DCE3DE] rounded-md text-[#141E1A]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!isAdmin || busy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Add Player
                </button>
              </form>

              <ul className="divide-y divide-[#EDF1EE]">
                {players.map((p) => (
                  <li key={p.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                    <div>
                      <p className="font-medium text-[#141E1A]">
                        #{p.jerseyNumber} {p.name}
                      </p>
                      <p className="text-xs text-[#4B5B54] font-mono tabular-nums">
                        {p.role} · {p.runs} runs · {p.wickets} wkts
                      </p>
                    </div>
                    {isAdmin && isLiveSynced && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await removePlayer(p.id);
                            showNotice('ok', `Removed ${p.name}.`);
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
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {tab === 'schedule' && (
            <div className="space-y-6">
              <form onSubmit={handleAddMatch} className="space-y-3 pb-6 border-b border-[#DCE3DE]">
                <p className="text-xs font-medium text-[#141E1A]">Schedule new match</p>
                <div className="grid grid-cols-3 gap-2.5">
                  <input
                    required
                    disabled={!isAdmin}
                    value={newOpponent}
                    onChange={(e) => setNewOpponent(e.target.value)}
                    placeholder="Opponent team"
                    className="col-span-2 px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
                  />
                  <input
                    disabled={!isAdmin}
                    value={newOppShort}
                    onChange={(e) => setNewOppShort(e.target.value)}
                    placeholder="Code (e.g. KWA)"
                    maxLength={4}
                    className="px-3 py-2 text-sm font-mono uppercase border border-[#DCE3DE] rounded-md text-[#141E1A]"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <select
                    disabled={!isAdmin}
                    value={newFormat}
                    onChange={(e) => setNewFormat(e.target.value as MatchFormat)}
                    className="px-2.5 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A] bg-white"
                  >
                    <option value="T20">T20</option>
                    <option value="ODI">ODI</option>
                    <option value="Test">Test</option>
                  </select>
                  <select
                    disabled={!isAdmin}
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value as MatchStatus)}
                    className="px-2.5 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A] bg-white"
                  >
                    <option value="upcoming">Upcoming</option>
                    <option value="live">Live</option>
                    <option value="completed">Completed</option>
                  </select>
                  <input
                    disabled={!isAdmin}
                    value={newTime}
                    onChange={(e) => setNewTime(e.target.value)}
                    placeholder="14:00 GMT"
                    className="px-2.5 py-2 text-sm font-mono border border-[#DCE3DE] rounded-md text-[#141E1A]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    disabled={!isAdmin}
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    placeholder="Date"
                    className="px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
                  />
                  <input
                    disabled={!isAdmin}
                    value={newVenue}
                    onChange={(e) => setNewVenue(e.target.value)}
                    placeholder="Venue"
                    className="px-3 py-2 text-sm border border-[#DCE3DE] rounded-md text-[#141E1A]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!isAdmin || busy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Add Fixture
                </button>
              </form>

              <ul className="divide-y divide-[#EDF1EE]">
                {matches.map((m) => (
                  <li key={m.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                    <div>
                      <p className="font-medium text-[#141E1A]">
                        vs {m.opponent} ({m.format})
                      </p>
                      <p className="text-xs text-[#4B5B54]">
                        {m.status} · {m.date} · {m.venue}
                      </p>
                    </div>
                    {isAdmin && isLiveSynced && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await removeMatchFixture(m.id);
                            showNotice('ok', `Deleted fixture vs ${m.opponent}.`);
                          } catch (err) {
                            showNotice('err', err instanceof Error ? err.message : 'Delete failed.');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        aria-label={`Remove fixture vs ${m.opponent}`}
                        className="p-2 text-[#4B5B54] hover:text-[#9E2A2B] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {tab === 'deploy' && (
            <div className="space-y-5 text-sm text-[#4B5B54] leading-relaxed">
              <div className="space-y-2">
                <h3 className="font-display text-xl font-bold text-[#141E1A]">
                  Deploy to GitHub Pages
                </h3>
                <p>
                  This project is pre-configured for static hosting on GitHub Pages with relative asset paths in <code className="font-mono text-xs bg-[#F1F4F2] px-1.5 py-0.5 rounded">vite.config.ts</code> and an automatic workflow in <code className="font-mono text-xs bg-[#F1F4F2] px-1.5 py-0.5 rounded">.github/workflows/deploy.yml</code>.
                </p>
              </div>

              <ol className="space-y-3 list-decimal list-inside text-[#141E1A]">
                <li>Push this repository to GitHub on the <code className="font-mono text-xs bg-[#F1F4F2] px-1.5 py-0.5 rounded">main</code> branch.</li>
                <li>Open <strong>Settings → Pages</strong> and set Source to <strong>GitHub Actions</strong>.</li>
                <li>The workflow runs <code className="font-mono text-xs bg-[#F1F4F2] px-1.5 py-0.5 rounded">npm run build</code> and publishes <code className="font-mono text-xs bg-[#F1F4F2] px-1.5 py-0.5 rounded">./dist</code>.</li>
                <li>In Firebase Console → Authentication → Settings → Authorized domains, add your <code className="font-mono text-xs bg-[#F1F4F2] px-1.5 py-0.5 rounded">&lt;username&gt;.github.io</code> domain so Google Sign-In works from the live site.</li>
              </ol>

              <p className="text-xs border-t border-[#DCE3DE] pt-4">
                Database note: AI Studio provisions Cloud Firestore (free Spark tier with real-time <code className="font-mono">onSnapshot</code> listeners) to power live score updates. If you later want to connect a separate Firebase Realtime Database URL, you can swap the service layer in <code className="font-mono">src/lib/cricketService.ts</code>.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
