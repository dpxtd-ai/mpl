import { useEffect, useMemo, useState } from 'react';
import {
  calcEconomy,
  calcStrikeRate,
  computeBatterStats,
  computeBowlerStats,
  formatOvers,
} from '../lib/cricketService';
import { PlayerAvatar } from './PlayerAvatar';
import type { LiveScore, MatchDelivery, MatchFixture, Player, Team } from '../types/cricket';

interface MatchScorecardStatsProps {
  deliveries: MatchDelivery[];
  players: Player[];
  live?: LiveScore;
  fixture?: MatchFixture;
  variant?: 'dark' | 'light';
  selectedInnings?: 1 | 2;
  hideTeamTabs?: boolean;
}

const DEFAULT_VISIBLE_LIMIT = 4;

export function MatchScorecardStats({
  deliveries,
  players,
  live,
  fixture,
  variant = 'dark',
  selectedInnings,
  hideTeamTabs = false,
}: MatchScorecardStatsProps) {
  const isDark = variant === 'dark';

  const hasInn1 = deliveries.some((d) => (d.inningsNumber || 1) === 1);
  const hasInn2 = deliveries.some((d) => (d.inningsNumber || 1) === 2);
  const currentInnings = live?.inningsNumber || (hasInn2 ? 2 : 1);

  const [selectedTeamTab, setSelectedTeamTab] = useState<'inn1' | 'inn2'>(
    currentInnings >= 2 ? 'inn2' : 'inn1'
  );
  const [showAllBatters, setShowAllBatters] = useState(false);
  const [showAllBowlers, setShowAllBowlers] = useState(false);

  const activeTab: 'inn1' | 'inn2' =
    selectedInnings !== undefined
      ? selectedInnings === 2
        ? 'inn2'
        : 'inn1'
      : selectedTeamTab === 'inn2' && !hasInn2 && currentInnings < 2
        ? 'inn1'
        : selectedTeamTab;
  const activeInningsNum = activeTab === 'inn2' ? 2 : 1;

  useEffect(() => {
    setShowAllBatters(false);
    setShowAllBowlers(false);
  }, [activeInningsNum]);

  const teamLabels = useMemo(() => {
    if (live) {
      const inn1Bat =
        (live.inningsNumber || 1) >= 2 ? live.bowlingTeam || 'Team 1' : live.battingTeam || 'Team 1';
      const inn1Bowl =
        (live.inningsNumber || 1) >= 2 ? live.battingTeam || 'Team 2' : live.bowlingTeam || 'Team 2';
      return {
        inn1Bat,
        inn1Bowl,
        inn2Bat: inn1Bowl,
        inn2Bowl: inn1Bat,
      };
    }
    if (fixture) {
      return {
        inn1Bat: fixture.teamAName || 'Innings 1',
        inn1Bowl: fixture.teamBName || 'Innings 2',
        inn2Bat: fixture.teamBName || 'Innings 2',
        inn2Bowl: fixture.teamAName || 'Innings 1',
      };
    }
    return {
      inn1Bat: '1st Innings',
      inn1Bowl: '2nd Innings',
      inn2Bat: '2nd Innings',
      inn2Bowl: '1st Innings',
    };
  }, [live, fixture]);

  const photoMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of players) {
      const key = p.name.trim().toLowerCase();
      if (key && p.photoUrl) map.set(key, p.photoUrl);
    }
    return map;
  }, [players]);

  const photoFor = (name: string) => photoMap.get(name.trim().toLowerCase()) ?? '';

  const isCurrentLiveInnings = Boolean(live && (live.inningsNumber || 1) === activeInningsNum);
  const activeStrikerKey = isCurrentLiveInnings ? (live?.strikerName ?? '').trim().toLowerCase() : '';
  const activeNonStrikerKey = isCurrentLiveInnings
    ? (live?.nonStrikerName ?? '').trim().toLowerCase()
    : '';
  const activeBowlerKey = isCurrentLiveInnings ? (live?.bowlerName ?? '').trim().toLowerCase() : '';

  const allBatterRows = useMemo(() => {
    const computed = computeBatterStats(deliveries, activeInningsNum, true).map((row) => {
      const key = row.name.trim().toLowerCase();
      const isStriker = Boolean(activeStrikerKey && key === activeStrikerKey);
      const isNonStriker = Boolean(activeNonStrikerKey && key === activeNonStrikerKey);
      return { ...row, isStriker, isNonStriker, isAtCrease: isStriker || isNonStriker };
    });

    if (isCurrentLiveInnings && live) {
      const addIfMissing = (
        name: string,
        runs: number,
        balls: number,
        fours: number,
        sixes: number,
        isStriker: boolean
      ) => {
        const clean = name.trim();
        if (!clean) return;
        const key = clean.toLowerCase();
        if (computed.some((r) => r.name.trim().toLowerCase() === key)) return;
        computed.push({
          name: clean,
          runs,
          balls,
          fours,
          sixes,
          isOut: false,
          dismissalText: 'not out',
          isStriker,
          isNonStriker: !isStriker,
          isAtCrease: true,
        });
      };

      addIfMissing(
        live.strikerName,
        live.strikerRuns,
        live.strikerBalls,
        live.strikerFours,
        live.strikerSixes,
        true
      );
      addIfMissing(
        live.nonStrikerName,
        live.nonStrikerRuns,
        live.nonStrikerBalls,
        live.nonStrikerFours,
        live.nonStrikerSixes,
        false
      );
    }

    return computed;
  }, [deliveries, activeInningsNum, isCurrentLiveInnings, live, activeStrikerKey, activeNonStrikerKey]);

  // Prioritize active crease batters first when showing the compact 4-player view
  const visibleBatterRows = useMemo(() => {
    if (showAllBatters || allBatterRows.length <= DEFAULT_VISIBLE_LIMIT) return allBatterRows;
    const crease = allBatterRows.filter((b) => b.isAtCrease);
    const others = allBatterRows.filter((b) => !b.isAtCrease);
    const ordered = [...crease, ...others];
    return ordered.slice(0, DEFAULT_VISIBLE_LIMIT);
  }, [allBatterRows, showAllBatters]);

  const allBowlerRows = useMemo(() => {
    const computed = computeBowlerStats(deliveries, activeInningsNum, true).map((row) => ({
      ...row,
      isActive: Boolean(activeBowlerKey && row.name.trim().toLowerCase() === activeBowlerKey),
    }));

    // Only include current bowler if no deliveries exist yet in this innings (or actively selected)
    if (
      isCurrentLiveInnings &&
      live?.bowlerName.trim() &&
      !computed.some((r) => r.name.trim().toLowerCase() === activeBowlerKey)
    ) {
      computed.push({
        name: live.bowlerName.trim(),
        legalBalls: live.bowlerLegalBalls,
        maidens: live.bowlerMaidens,
        runs: live.bowlerRuns,
        wickets: live.bowlerWickets,
        isActive: true,
      });
    }

    return computed;
  }, [deliveries, activeInningsNum, isCurrentLiveInnings, live, activeBowlerKey]);

  const visibleBowlerRows = useMemo(() => {
    if (showAllBowlers || allBowlerRows.length <= DEFAULT_VISIBLE_LIMIT) return allBowlerRows;
    const active = allBowlerRows.filter((b) => b.isActive);
    const others = allBowlerRows.filter((b) => !b.isActive);
    return [...active, ...others].slice(0, DEFAULT_VISIBLE_LIMIT);
  }, [allBowlerRows, showAllBowlers]);

  const showTeamTabs = hasInn1 || hasInn2 || currentInnings >= 2;
  const headingClass = isDark
    ? 'font-display text-lg font-bold tracking-wide text-white'
    : 'font-display text-base font-bold tracking-wide text-[#141E1A]';
  const thRowClass = isDark
    ? 'border-b border-white/15 text-xs text-[#9AB6A6]'
    : 'border-b border-[#DCE3DE] text-xs text-[#4B5B54]';
  const dividerClass = isDark ? 'divide-y divide-white/10 text-sm' : 'divide-y divide-[#EDF1EE] text-xs';
  const nameTextClass = isDark ? 'font-medium text-white' : 'font-medium text-[#141E1A]';
  const subTextClass = isDark ? 'text-[#9AB6A6]' : 'text-[#64756D]';
  const numClass = isDark ? 'text-[#C9DAD0]' : 'text-[#4B5B54]';
  const strongNumClass = isDark ? 'font-semibold text-white' : 'font-semibold text-[#141E1A]';
  const toggleBtnClass = isDark
    ? 'text-xs font-medium text-[#E4B85E] hover:text-white transition-colors cursor-pointer'
    : 'text-xs font-medium text-[#124E36] hover:underline transition-colors cursor-pointer';

  const currentBattingLabel = activeInningsNum === 2 ? teamLabels.inn2Bat : teamLabels.inn1Bat;
  const currentBowlingLabel = activeInningsNum === 2 ? teamLabels.inn2Bowl : teamLabels.inn1Bowl;

  return (
    <div className="space-y-6">
      {showTeamTabs && !hideTeamTabs && (
        <div className="flex flex-wrap items-center gap-2">
          <div
            className={`inline-flex items-center gap-1 p-1 rounded-md ${
              isDark ? 'bg-[#091B14]' : 'bg-[#EEF2EF]'
            }`}
            role="tablist"
            aria-label="Team-wise innings statistics"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'inn1'}
              onClick={() => {
                setSelectedTeamTab('inn1');
                setShowAllBatters(false);
                setShowAllBowlers(false);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'inn1'
                  ? isDark
                    ? 'bg-[#124E36] text-white'
                    : 'bg-white text-[#141E1A] shadow-sm'
                  : isDark
                    ? 'text-[#B8CEC1] hover:text-white'
                    : 'text-[#4B5B54] hover:text-[#141E1A]'
              }`}
            >
              1st Inns · {teamLabels.inn1Bat}
            </button>
            {(hasInn2 || currentInnings >= 2) && (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'inn2'}
                onClick={() => {
                  setSelectedTeamTab('inn2');
                  setShowAllBatters(false);
                  setShowAllBowlers(false);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === 'inn2'
                    ? isDark
                      ? 'bg-[#124E36] text-white'
                      : 'bg-white text-[#141E1A] shadow-sm'
                    : isDark
                      ? 'text-[#B8CEC1] hover:text-white'
                      : 'text-[#4B5B54] hover:text-[#141E1A]'
                }`}
              >
                2nd Inns · {teamLabels.inn2Bat}
              </button>
            )}
          </div>
          <span className={`text-[11px] ${subTextClass}`}>
            Batting: {currentBattingLabel} · Bowling: {currentBowlingLabel}
          </span>
        </div>
      )}

      {/* Batting Statistics */}
      <div className="overflow-x-auto scroll-pane -mx-1 px-1">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className={headingClass}>
            Batting Figures
            {allBatterRows.length > 0 && (
              <span className={`ml-2 text-xs font-mono font-normal ${subTextClass}`}>
                ({visibleBatterRows.length}/{allBatterRows.length})
              </span>
            )}
          </h3>
          {allBatterRows.length > DEFAULT_VISIBLE_LIMIT && (
            <button
              type="button"
              onClick={() => setShowAllBatters((prev) => !prev)}
              className={toggleBtnClass}
            >
              {showAllBatters
                ? 'Hide (Show 4 Active)'
                : `Show All Batters (${allBatterRows.length})`}
            </button>
          )}
        </div>

        <table className="w-full min-w-[420px] text-left border-collapse">
          <thead>
            <tr className={thRowClass}>
              <th className="py-2 pr-4 font-medium">Batter</th>
              <th className="py-2 px-2.5 font-medium text-right">R</th>
              <th className="py-2 px-2.5 font-medium text-right">B</th>
              <th className="py-2 px-2.5 font-medium text-right">4s</th>
              <th className="py-2 px-2.5 font-medium text-right">6s</th>
              <th className="py-2 pl-2.5 font-medium text-right">SR</th>
            </tr>
          </thead>
          <tbody className={dividerClass}>
            {visibleBatterRows.length === 0 ? (
              <tr>
                <td colSpan={6} className={`py-4 text-xs ${subTextClass}`}>
                  Waiting for batter selection in this innings.
                </td>
              </tr>
            ) : (
              visibleBatterRows.map((batter, idx) => (
                <tr key={`${batter.name}-${idx}`}>
                  <td className={`py-2.5 pr-4 ${nameTextClass}`}>
                    <div className="flex items-center gap-2.5">
                      <PlayerAvatar
                        name={batter.name}
                        photoUrl={photoFor(batter.name)}
                        size="sm"
                        dark={isDark}
                      />
                      <div className="min-w-0">
                        <span className="block truncate">
                          {batter.name}
                          {batter.isStriker && (
                            <span className={isDark ? 'text-[#E4B85E] ml-1' : 'text-[#124E36] ml-1'}>
                              *
                            </span>
                          )}
                        </span>
                        <span className={`block text-[11px] font-normal truncate ${subTextClass}`}>
                          {batter.isOut
                            ? batter.dismissalText
                            : batter.isAtCrease
                              ? 'batting'
                              : 'not out'}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className={`py-2.5 px-2.5 text-right font-mono tabular-nums ${strongNumClass}`}>
                    {batter.runs}
                  </td>
                  <td className={`py-2.5 px-2.5 text-right font-mono tabular-nums ${numClass}`}>
                    {batter.balls}
                  </td>
                  <td className={`py-2.5 px-2.5 text-right font-mono tabular-nums ${numClass}`}>
                    {batter.fours}
                  </td>
                  <td className={`py-2.5 px-2.5 text-right font-mono tabular-nums ${numClass}`}>
                    {batter.sixes}
                  </td>
                  <td className={`py-2.5 pl-2.5 text-right font-mono tabular-nums ${numClass}`}>
                    {calcStrikeRate(batter.runs, batter.balls)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Bowling Figures (only bowlers who actually bowled) */}
      <div className="overflow-x-auto scroll-pane -mx-1 px-1">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className={headingClass}>
            Bowling Figures
            {allBowlerRows.length > 0 && (
              <span className={`ml-2 text-xs font-mono font-normal ${subTextClass}`}>
                ({visibleBowlerRows.length}/{allBowlerRows.length})
              </span>
            )}
          </h3>
          {allBowlerRows.length > DEFAULT_VISIBLE_LIMIT && (
            <button
              type="button"
              onClick={() => setShowAllBowlers((prev) => !prev)}
              className={toggleBtnClass}
            >
              {showAllBowlers
                ? 'Hide (Show 4 Active)'
                : `Show All Bowlers (${allBowlerRows.length})`}
            </button>
          )}
        </div>

        <table className="w-full min-w-[420px] text-left border-collapse">
          <thead>
            <tr className={thRowClass}>
              <th className="py-2 pr-4 font-medium">Bowler</th>
              <th className="py-2 px-2.5 font-medium text-right">O</th>
              <th className="py-2 px-2.5 font-medium text-right">M</th>
              <th className="py-2 px-2.5 font-medium text-right">R</th>
              <th className="py-2 px-2.5 font-medium text-right">W</th>
              <th className="py-2 pl-2.5 font-medium text-right">Econ</th>
            </tr>
          </thead>
          <tbody className={dividerClass}>
            {visibleBowlerRows.length === 0 ? (
              <tr>
                <td colSpan={6} className={`py-4 text-xs ${subTextClass}`}>
                  No bowlers have bowled in this innings yet.
                </td>
              </tr>
            ) : (
              visibleBowlerRows.map((bowler, idx) => (
                <tr key={`${bowler.name}-${idx}`}>
                  <td className={`py-2.5 pr-4 ${nameTextClass}`}>
                    <div className="flex items-center gap-2.5">
                      <PlayerAvatar
                        name={bowler.name}
                        photoUrl={photoFor(bowler.name)}
                        size="sm"
                        dark={isDark}
                      />
                      <span className="truncate">
                        {bowler.name}
                        {bowler.isActive && (
                          <span className={isDark ? 'text-[#E4B85E] ml-1' : 'text-[#124E36] ml-1'}>
                            *
                          </span>
                        )}
                      </span>
                    </div>
                  </td>
                  <td className={`py-2.5 px-2.5 text-right font-mono tabular-nums ${numClass}`}>
                    {formatOvers(bowler.legalBalls)}
                  </td>
                  <td className={`py-2.5 px-2.5 text-right font-mono tabular-nums ${numClass}`}>
                    {bowler.maidens}
                  </td>
                  <td className={`py-2.5 px-2.5 text-right font-mono tabular-nums ${numClass}`}>
                    {bowler.runs}
                  </td>
                  <td className={`py-2.5 px-2.5 text-right font-mono tabular-nums ${strongNumClass}`}>
                    {bowler.wickets}
                  </td>
                  <td className={`py-2.5 pl-2.5 text-right font-mono tabular-nums ${numClass}`}>
                    {calcEconomy(bowler.runs, bowler.legalBalls)}
                  </td>
                </tr>
              ))
            )}
            {isCurrentLiveInnings &&
              live &&
              deliveries.length > 0 &&
              !live.bowlerName.trim() &&
              live.status !== 'completed' &&
              live.status !== 'innings-break' && (
                <tr>
                  <td
                    className={`py-3 pr-4 text-xs ${isDark ? 'text-[#F5DF9A]' : 'text-[#8A5A00]'}`}
                    colSpan={6}
                  >
                    Over completed — waiting for next bowler selection.
                  </td>
                </tr>
              )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface TeamWiseLeagueStatsProps {
  teams: Team[];
  players: Player[];
  onSelectPlayer?: (player: Player) => void;
}

/**
 * Reusable team-wise batting & bowling leaderboard used across Teams & Players pages.
 * Defaults to top 4 active batters & top 4 active bowlers with Hide/Show All toggle.
 */
export function TeamWiseLeagueStats({
  teams,
  players,
  onSelectPlayer,
}: TeamWiseLeagueStatsProps) {
  const [selectedTeamId, setSelectedTeamId] = useState<string>('all');
  const [showAllBatters, setShowAllBatters] = useState(false);
  const [showAllBowlers, setShowAllBowlers] = useState(false);

  const scopedPlayers = useMemo(() => {
    if (selectedTeamId === 'all') return players;
    return players.filter((p) => p.teamId === selectedTeamId);
  }, [players, selectedTeamId]);

  const batters = useMemo(() => {
    return scopedPlayers
      .filter((p) => p.matches > 0 || p.innings > 0 || p.runs > 0)
      .sort((a, b) => b.runs - a.runs || b.strikeRate - a.strikeRate);
  }, [scopedPlayers]);

  // Only players who actually bowled (wickets > 0 or economy > 0)
  const bowlers = useMemo(() => {
    return scopedPlayers
      .filter((p) => p.wickets > 0 || p.economy > 0)
      .sort((a, b) => b.wickets - a.wickets || (a.economy || 99) - (b.economy || 99));
  }, [scopedPlayers]);

  const visibleBatters = showAllBatters ? batters : batters.slice(0, DEFAULT_VISIBLE_LIMIT);
  const visibleBowlers = showAllBowlers ? bowlers : bowlers.slice(0, DEFAULT_VISIBLE_LIMIT);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-1 p-1 bg-[#EEF2EF] rounded-md w-full sm:w-fit max-w-full overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => {
            setSelectedTeamId('all');
            setShowAllBatters(false);
            setShowAllBowlers(false);
          }}
          className={`px-3 py-1.5 text-xs font-medium rounded-sm whitespace-nowrap cursor-pointer ${
            selectedTeamId === 'all'
              ? 'bg-white text-[#141E1A] shadow-sm'
              : 'text-[#4B5B54] hover:text-[#141E1A]'
          }`}
        >
          All Teams
        </button>
        {teams.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setSelectedTeamId(t.id);
              setShowAllBatters(false);
              setShowAllBowlers(false);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-sm whitespace-nowrap cursor-pointer ${
              selectedTeamId === t.id
                ? 'bg-white text-[#141E1A] shadow-sm'
                : 'text-[#4B5B54] hover:text-[#141E1A]'
            }`}
          >
            {t.name}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Team-wise Batting */}
        <div className="bg-white border border-[#DCE3DE] rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-[#DCE3DE] bg-[#FAFBF9] flex items-center justify-between gap-2">
            <h3 className="font-display text-lg font-bold text-[#141E1A]">
              Batting Statistics{' '}
              <span className="text-xs font-mono font-normal text-[#64756D]">
                ({visibleBatters.length}/{batters.length})
              </span>
            </h3>
            {batters.length > DEFAULT_VISIBLE_LIMIT && (
              <button
                type="button"
                onClick={() => setShowAllBatters((prev) => !prev)}
                className="text-xs font-medium text-[#124E36] hover:underline cursor-pointer whitespace-nowrap"
              >
                {showAllBatters ? 'Hide (Show 4)' : `Show All (${batters.length})`}
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#EDF1EE] text-[#4B5B54]">
                  <th className="py-2.5 pl-4 pr-2 font-medium">Batter</th>
                  <th className="py-2.5 px-2 font-medium text-right">M</th>
                  <th className="py-2.5 px-2 font-medium text-right">Runs</th>
                  <th className="py-2.5 px-2 font-medium text-right">Avg</th>
                  <th className="py-2.5 pl-2 pr-4 font-medium text-right">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF1EE]">
                {visibleBatters.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-[#64756D]">
                      No batting statistics recorded for this team yet.
                    </td>
                  </tr>
                ) : (
                  visibleBatters.map((p) => (
                    <tr
                      key={p.id}
                      onClick={() => onSelectPlayer?.(p)}
                      className={onSelectPlayer ? 'hover:bg-[#F3F6F4] cursor-pointer' : ''}
                    >
                      <td className="py-2.5 pl-4 pr-2">
                        <div className="flex items-center gap-2.5">
                          <PlayerAvatar name={p.name} photoUrl={p.photoUrl} size="sm" />
                          <div className="min-w-0">
                            <span className="block font-medium text-[#141E1A] truncate">
                              {p.name}
                            </span>
                            <span className="block text-[11px] text-[#64756D] truncate">
                              {p.teamName || 'Unassigned'}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#4B5B54]">
                        {p.matches}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-[#141E1A]">
                        {p.runs}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#4B5B54]">
                        {p.battingAvg.toFixed(1)}
                      </td>
                      <td className="py-2.5 pl-2 pr-4 text-right font-mono tabular-nums text-[#4B5B54]">
                        {p.strikeRate.toFixed(1)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Team-wise Bowling (who bowled only) */}
        <div className="bg-white border border-[#DCE3DE] rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-[#DCE3DE] bg-[#FAFBF9] flex items-center justify-between gap-2">
            <h3 className="font-display text-lg font-bold text-[#141E1A]">
              Bowling Figures{' '}
              <span className="text-xs font-mono font-normal text-[#64756D]">
                ({visibleBowlers.length}/{bowlers.length})
              </span>
            </h3>
            {bowlers.length > DEFAULT_VISIBLE_LIMIT && (
              <button
                type="button"
                onClick={() => setShowAllBowlers((prev) => !prev)}
                className="text-xs font-medium text-[#124E36] hover:underline cursor-pointer whitespace-nowrap"
              >
                {showAllBowlers ? 'Hide (Show 4)' : `Show All (${bowlers.length})`}
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#EDF1EE] text-[#4B5B54]">
                  <th className="py-2.5 pl-4 pr-2 font-medium">Bowler</th>
                  <th className="py-2.5 px-2 font-medium text-right">M</th>
                  <th className="py-2.5 px-2 font-medium text-right">Wkts</th>
                  <th className="py-2.5 pl-2 pr-4 font-medium text-right">Econ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF1EE]">
                {visibleBowlers.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-[#64756D]">
                      No bowling figures recorded for this team yet.
                    </td>
                  </tr>
                ) : (
                  visibleBowlers.map((p) => (
                    <tr
                      key={p.id}
                      onClick={() => onSelectPlayer?.(p)}
                      className={onSelectPlayer ? 'hover:bg-[#F3F6F4] cursor-pointer' : ''}
                    >
                      <td className="py-2.5 pl-4 pr-2">
                        <div className="flex items-center gap-2.5">
                          <PlayerAvatar name={p.name} photoUrl={p.photoUrl} size="sm" />
                          <div className="min-w-0">
                            <span className="block font-medium text-[#141E1A] truncate">
                              {p.name}
                            </span>
                            <span className="block text-[11px] text-[#64756D] truncate">
                              {p.teamName || 'Unassigned'}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#4B5B54]">
                        {p.matches}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-[#141E1A]">
                        {p.wickets}
                      </td>
                      <td className="py-2.5 pl-2 pr-4 text-right font-mono tabular-nums text-[#4B5B54]">
                        {p.economy.toFixed(2)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
