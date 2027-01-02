import { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowLeft, Clock, MapPin, Shield, Trophy } from 'lucide-react';
import {
  calcRequiredRunRate,
  calcRunRate,
  computeManOfTheMatch,
  formatOvers,
  groupOutcomesByOver,
} from '../lib/cricketService';
import { MatchScorecardStats } from './MatchScorecardStats';
import { PlayerAvatar } from './PlayerAvatar';
import type { LiveScore, MatchDelivery, MatchFixture, Player } from '../types/cricket';

interface LiveMatchCenterProps {
  live: LiveScore;
  players: Player[];
  deliveries: MatchDelivery[];
  matches?: MatchFixture[];
  isLiveSynced: boolean;
  onOpenSchedule: () => void;
  canSchedule?: boolean;
  onBack?: () => void;
  backLabel?: string;
}

type ScoreTab = 'scorecard' | 'commentary' | 'info';

export function LiveMatchCenter({
  live,
  players,
  deliveries,
  matches = [],
  isLiveSynced,
  onOpenSchedule,
  canSchedule = false,
  onBack,
  backLabel = 'Back to Schedule',
}: LiveMatchCenterProps) {
  const [tab, setTab] = useState<ScoreTab>('scorecard');

  const isStandby = live.status === 'upcoming';
  const currentInnings = live.inningsNumber >= 2 ? 2 : 1;
  const hasInn2Deliveries = useMemo(
    () => deliveries.some((d) => (d.inningsNumber || 1) === 2),
    [deliveries]
  );

  // Default to Team 1 during 1st innings or innings break (before 2nd innings starts); Team 2 once chasing starts
  const [selectedInnings, setSelectedInnings] = useState<1 | 2>(() =>
    currentInnings === 2 && (hasInn2Deliveries || live.status === 'completed') ? 2 : 1
  );

  useEffect(() => {
    if (currentInnings === 2 && hasInn2Deliveries) {
      setSelectedInnings(2);
    } else if (live.status === 'innings-break' && !hasInn2Deliveries) {
      setSelectedInnings(1);
    } else if (currentInnings === 1) {
      setSelectedInnings(1);
    }
  }, [live.activeMatchId, currentInnings, live.status, hasInn2Deliveries]);

  const activeFixture = useMemo(
    () => matches.find((m) => m.id === live.activeMatchId),
    [matches, live.activeMatchId]
  );

  // Team 1 is always the team that batted 1st; Team 2 is the chasing team
  const team1Name = currentInnings === 2 ? live.bowlingTeam : live.battingTeam;
  const team1Short = currentInnings === 2 ? live.bowlingShort : live.battingShort;
  const team2Name = currentInnings === 2 ? live.battingTeam : live.bowlingTeam;
  const team2Short = currentInnings === 2 ? live.battingShort : live.bowlingShort;

  const inn1Deliveries = useMemo(
    () => deliveries.filter((d) => (d.inningsNumber || 1) === 1),
    [deliveries]
  );
  const inn2Deliveries = useMemo(
    () => deliveries.filter((d) => (d.inningsNumber || 1) === 2),
    [deliveries]
  );

  const selectedDeliveries = selectedInnings === 2 ? inn2Deliveries : inn1Deliveries;
  const selectedTeamName = selectedInnings === 2 ? team2Name : team1Name;
  const selectedBowlingName = selectedInnings === 2 ? team1Name : team2Name;

  const summarizeInnings = (list: MatchDelivery[], isLiveCurrentInn: boolean) => {
    if (list.length > 0) {
      const runs = list.reduce((sum, d) => sum + Math.max(0, Number(d.runsAdded) || 0), 0);
      const wickets = Math.min(10, list.filter((d) => d.wicketType !== 'none').length);
      const legalBalls = list.filter((d) => d.isLegal).length;
      return { runs, wickets, legalBalls };
    }
    if (isLiveCurrentInn) {
      return {
        runs: live.runs,
        wickets: live.wickets,
        legalBalls: live.legalBalls,
      };
    }
    return { runs: 0, wickets: 0, legalBalls: 0 };
  };

  const inn1Stats = useMemo(
    () => summarizeInnings(inn1Deliveries, currentInnings === 1),
    [inn1Deliveries, currentInnings, live.runs, live.wickets, live.legalBalls]
  );
  const inn2Stats = useMemo(
    () => summarizeInnings(inn2Deliveries, currentInnings === 2),
    [inn2Deliveries, currentInnings, live.runs, live.wickets, live.legalBalls]
  );

  const selectedStats = selectedInnings === 2 ? inn2Stats : inn1Stats;
  const selectedOvers = formatOvers(selectedStats.legalBalls);
  const selectedCrr = calcRunRate(selectedStats.runs, selectedStats.legalBalls);

  const chaseTarget =
    live.target > 0
      ? live.target
      : currentInnings === 2 || live.status === 'innings-break'
        ? inn1Stats.runs + 1
        : 0;

  const showChaseMetrics = selectedInnings === 2 && chaseTarget > 0;
  const selectedRrr = showChaseMetrics
    ? calcRequiredRunRate(chaseTarget, selectedStats.runs, selectedStats.legalBalls, live.oversLimit)
    : '—';
  const ballsLeft = Math.max(0, live.oversLimit * 6 - selectedStats.legalBalls);
  const runsNeeded = Math.max(0, chaseTarget - selectedStats.runs);

  const equationLabel = useMemo(() => {
    if (selectedInnings === 1) return '1st Inns';
    if (!showChaseMetrics) return '2nd Inns';
    if (live.status === 'completed') {
      if (selectedStats.runs >= chaseTarget) return 'Target Chased';
      if (selectedStats.runs === chaseTarget - 1) return 'Match Tied';
      return `Short by ${Math.max(0, chaseTarget - 1 - selectedStats.runs)}`;
    }
    return `${runsNeeded} off ${ballsLeft}`;
  }, [selectedInnings, showChaseMetrics, live.status, selectedStats.runs, chaseTarget, runsNeeded, ballsLeft]);

  const playerOfMatch = useMemo(() => {
    if (live.status !== 'completed') return '';
    return activeFixture?.playerOfMatch || computeManOfTheMatch(deliveries);
  }, [live.status, activeFixture?.playerOfMatch, deliveries]);

  const playerPhotoMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of players) {
      const key = p.name.trim().toLowerCase();
      if (key && p.photoUrl) {
        map.set(key, p.photoUrl);
      }
    }
    return map;
  }, [players]);

  const photoFor = (name: string) => playerPhotoMap.get(name.trim().toLowerCase()) ?? '';

  const overGroups = useMemo(() => {
    if (selectedDeliveries.length > 0) {
      return groupOutcomesByOver(
        selectedDeliveries.map((d) => ({ outcome: d.outcome, isLegal: d.isLegal }))
      );
    }
    if (selectedInnings === currentInnings && live.recentBalls.length > 0) {
      return groupOutcomesByOver(live.recentBalls.map((b) => ({ outcome: b })));
    }
    return [];
  }, [selectedDeliveries, selectedInnings, currentInnings, live.recentBalls]);

  const orderedDeliveries = useMemo(
    () => [...selectedDeliveries].sort((a, b) => b.seq - a.seq),
    [selectedDeliveries]
  );

  const selectedLatestUpdate = useMemo(() => {
    if (orderedDeliveries.length > 0) return orderedDeliveries[0].commentary;
    if (selectedInnings === 2 && live.status === 'innings-break') {
      return `Target ${chaseTarget} for ${team2Name}. Waiting for 2nd innings to begin.`;
    }
    if (selectedInnings === currentInnings) return live.lastCommentary;
    return `No deliveries recorded for ${selectedTeamName} yet.`;
  }, [orderedDeliveries, selectedInnings, currentInnings, live.status, live.lastCommentary, chaseTarget, team2Name, selectedTeamName]);

  const ballBadgeClass = (ball: string) => {
    const clean = ball.toUpperCase();
    if (clean === 'W' || clean.startsWith('W+')) return 'bg-[#9E2A2B] text-white border-[#B93A3B]';
    if (clean === '6') return 'bg-[#D9A441] text-[#141E1A] border-[#E4B85E]';
    if (clean === '4') return 'bg-[#1D6B4A] text-white border-[#27825B]';
    if (clean.startsWith('WD') || clean.startsWith('NB'))
      return 'bg-[#3B4E44] text-[#F5DF9A] border-[#597164]';
    return 'bg-white/10 text-[#E5EDE8] border-white/15';
  };

  return (
    <section id="live" className="bg-[#0D261C] text-[#F4F7F5] border-b border-[#193B2C]">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 sm:py-12 lg:py-14">
        {onBack && (
          <div className="mb-5">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-2 min-h-[38px] px-3.5 py-2 text-xs font-medium text-[#E5EDE8] bg-[#091B14] border border-white/20 rounded-md hover:bg-[#124E36] hover:border-[#124E36] hover:text-white transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{backLabel}</span>
            </button>
          </div>
        )}
        {/* Header Row: Match Title, Toss, Team-wise Tabs (left) & View Tabs (right) */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 pb-6 border-b border-white/12">
          <div className="space-y-3 min-w-0">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-[#B8CEC1]">
                {live.status === 'live' ? (
                  <span className="inline-flex items-center gap-1.5 text-white font-mono uppercase">
                    <span
                      className="w-2 h-2 rounded-full bg-[#E05252] animate-pulse"
                      aria-hidden="true"
                    />
                    Live
                  </span>
                ) : (
                  <span className="font-mono uppercase text-white">
                    {live.status === 'upcoming' ? 'Standby' : live.status.replace('-', ' ')}
                  </span>
                )}
                <span aria-hidden="true">·</span>
                <span>{live.series}</span>
                <span aria-hidden="true">·</span>
                <span>{live.format}</span>
                <span aria-hidden="true">·</span>
                <span>{isLiveSynced ? 'Cloud synced' : 'Local preview'}</span>
              </div>

              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
                {live.matchTitle}
              </h2>

              {!isStandby && live.tossSummary && (
                <p className="inline-flex items-center gap-1.5 text-xs text-[#E4B85E] font-medium">
                  <Trophy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{live.tossSummary}</span>
                </p>
              )}
            </div>

            {!isStandby && (
              <div
                className="flex sm:inline-flex items-stretch w-full sm:w-auto border border-white/25 rounded-md overflow-hidden bg-[#091B14]"
                role="tablist"
                aria-label="Select team innings"
              >
                {(
                  [
                    { innings: 1 as const, label: team1Name, short: team1Short },
                    { innings: 2 as const, label: team2Name, short: team2Short },
                  ]
                ).map((item, idx) => {
                  const isActive = selectedInnings === item.innings;
                  return (
                    <button
                      key={`team-tab-${item.innings}`}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setSelectedInnings(item.innings)}
                      className={`flex-1 sm:flex-none min-h-[40px] px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap truncate cursor-pointer ${
                        idx > 0 ? 'border-l border-white/20' : ''
                      } ${
                        isActive
                          ? 'bg-[#124E36] text-white'
                          : 'text-[#B8CEC1] hover:text-white hover:bg-white/5'
                      }`}
                    >
                      {item.label || item.short || `Innings ${item.innings}`}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {!isStandby && (
            <div
              className="flex items-center gap-1 p-1 bg-[#091B14] rounded-md w-full md:w-auto overflow-x-auto no-scrollbar"
              role="tablist"
              aria-label="Live match views"
            >
              {(
                [
                  { id: 'scorecard', label: 'Scorecard' },
                  { id: 'commentary', label: `Ball-by-Ball (${selectedDeliveries.length})` },
                  { id: 'info', label: 'Match Info' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  role="tab"
                  type="button"
                  aria-selected={tab === item.id}
                  onClick={() => setTab(item.id)}
                  className={`flex-1 md:flex-none min-h-[38px] px-3 sm:px-3.5 py-2 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    tab === item.id
                      ? 'bg-[#124E36] text-white'
                      : 'text-[#B8CEC1] hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {isStandby ? (
          <div className="py-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="space-y-2 max-w-xl">
              <p className="text-base text-[#E5EDE8]">{live.statusNote}</p>
              <p className="text-xs text-[#9AB6A6]">
                Once a fixture is created under Schedule, click <strong className="text-white">Start Live</strong> to record the toss and broadcast real-time ball-by-ball updates to every viewer.
              </p>
            </div>
            {canSchedule && (
              <button
                type="button"
                onClick={onOpenSchedule}
                className="px-5 py-2.5 text-sm font-medium bg-white text-[#0D261C] rounded-md hover:bg-[#E7EFEA] transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
              >
                Schedule a Match
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Single Clean Score Summary Bar Driven by Selected Team Tab */}
            <div className="py-6 sm:py-7 grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-center border-b border-white/12">
              <div className="lg:col-span-6 space-y-2">
                <div className="flex items-baseline gap-2.5 sm:gap-3 flex-wrap">
                  <span className="text-sm font-medium text-[#B8CEC1]">score :</span>
                  <span className="font-mono tabular-nums text-4xl sm:text-5xl font-semibold text-white">
                    {selectedStats.runs}/{selectedStats.wickets}
                  </span>
                  <span className="font-mono tabular-nums text-base sm:text-lg text-[#B8CEC1]">
                    ({selectedOvers}/{live.oversLimit} ov)
                  </span>
                </div>
                {live.status === 'completed' && (
                  <p className="text-sm text-[#D6E4DC]">{live.statusNote}</p>
                )}
                {live.status !== 'completed' && selectedInnings === 2 && showChaseMetrics && !hasInn2Deliveries && (
                  <p className="text-xs text-[#B8CEC1]">
                    Innings Break · {team2Name} need {chaseTarget} runs to win
                  </p>
                )}
                {playerOfMatch && (
                  <p className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm bg-[#D9A441]/15 border border-[#D9A441]/40 text-xs font-medium text-[#F5DF9A]">
                    <Trophy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Man of the Match: {playerOfMatch}</span>
                  </p>
                )}
              </div>

              <div className="lg:col-span-6 grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-6 pt-4 lg:pt-0 border-t border-white/10 lg:border-t-0 lg:justify-items-end">
                <div className="lg:text-right">
                  <p className="text-[11px] sm:text-xs text-[#9AB6A6]">Current RR</p>
                  <p className="font-mono tabular-nums text-lg sm:text-xl font-semibold text-white mt-0.5">
                    {selectedCrr}
                  </p>
                </div>
                <div className="lg:text-right">
                  <p className="text-[11px] sm:text-xs text-[#9AB6A6]">Required RR</p>
                  <p className="font-mono tabular-nums text-lg sm:text-xl font-semibold text-white mt-0.5">
                    {selectedRrr}
                  </p>
                </div>
                <div className="lg:text-right">
                  <p className="text-[11px] sm:text-xs text-[#9AB6A6]">Target</p>
                  <p className="font-mono tabular-nums text-lg sm:text-xl font-semibold text-white mt-0.5">
                    {showChaseMetrics ? chaseTarget : '—'}
                  </p>
                </div>
                <div className="lg:text-right">
                  <p className="text-[11px] sm:text-xs text-[#9AB6A6]">Equation</p>
                  <p className="font-mono tabular-nums text-lg sm:text-xl font-semibold text-white mt-0.5">
                    {equationLabel}
                  </p>
                </div>
              </div>
            </div>

            {tab === 'scorecard' && (
              <div className="pt-8 grid grid-cols-1 lg:grid-cols-12 gap-10">
                <div className="lg:col-span-7">
                  <MatchScorecardStats
                    deliveries={deliveries}
                    players={players}
                    live={live}
                    fixture={activeFixture}
                    variant="dark"
                    selectedInnings={selectedInnings}
                    hideTeamTabs
                  />
                </div>

                <div className="lg:col-span-5 flex flex-col justify-between gap-6">
                  <div>
                    <h3 className="font-display text-lg font-bold tracking-wide text-white mb-4">
                      Deliveries Over-wise
                    </h3>
                    {overGroups.length === 0 ? (
                      <p className="text-sm text-[#9AB6A6]">
                        No deliveries recorded for {selectedTeamName} yet.
                      </p>
                    ) : (
                      <div className="flex flex-col gap-2.5">
                        {overGroups
                          .map((over, idx) => ({ over, number: idx + 1 }))
                          .reverse()
                          .map(({ over, number }) => (
                            <div
                              key={`ov-${selectedInnings}-${number}`}
                              className="flex flex-wrap items-center gap-1.5"
                            >
                              <span className="font-mono text-[11px] font-semibold text-[#9AB6A6] w-10 shrink-0 tabular-nums">
                                Ov {number}
                              </span>
                              <span
                                className="text-white/35 font-mono text-sm pr-1 select-none"
                                aria-hidden="true"
                              >
                                |
                              </span>
                              {over.map((ball, ballIdx) => (
                                <span
                                  key={`ov-${selectedInnings}-${number}-${ballIdx}`}
                                  className={`inline-flex items-center justify-center min-w-[2.1rem] h-8 px-1.5 rounded-sm border font-mono text-[11px] font-semibold tabular-nums ${ballBadgeClass(ball)}`}
                                >
                                  {ball}
                                </span>
                              ))}
                            </div>
                          ))}
                      </div>
                    )}
                  </div>

                  <div className="pt-6 border-t border-white/12 space-y-2">
                    <p className="text-xs font-medium text-[#9AB6A6]">Latest Update</p>
                    <p className="text-sm text-[#E5EDE8] leading-relaxed">{selectedLatestUpdate}</p>
                  </div>
                </div>
              </div>
            )}

            {tab === 'commentary' && (
              <div className="pt-8 space-y-4 max-w-4xl">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="font-display text-lg font-bold tracking-wide text-white">
                    {selectedTeamName} · Ball-by-Ball Tally
                  </h3>
                  <span className="text-xs font-mono text-[#9AB6A6]">
                    {orderedDeliveries.length} {orderedDeliveries.length === 1 ? 'delivery' : 'deliveries'}
                  </span>
                </div>

                {orderedDeliveries.length > 0 ? (
                  <ul className="divide-y divide-white/10">
                    {orderedDeliveries.map((d) => (
                      <li
                        key={d.id}
                        className="py-3.5 flex items-start gap-3 text-sm text-[#E5EDE8]"
                      >
                        <span className="font-mono text-xs text-[#9AB6A6] w-10 pt-1 shrink-0 tabular-nums">
                          {d.overLabel}
                        </span>
                        <span
                          className={`inline-flex items-center justify-center min-w-[2.25rem] h-7 px-1.5 rounded-sm border font-mono text-[11px] font-semibold tabular-nums shrink-0 ${ballBadgeClass(d.outcome)}`}
                        >
                          {d.outcome}
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#B8CEC1]">
                            <span className="inline-flex items-center gap-1.5">
                              <PlayerAvatar
                                name={d.bowlerName}
                                photoUrl={photoFor(d.bowlerName)}
                                size="xs"
                                dark
                              />
                              <span className="text-white font-medium">{d.bowlerName}</span>
                            </span>
                            <span>to</span>
                            <span className="inline-flex items-center gap-1.5">
                              <PlayerAvatar
                                name={d.strikerName}
                                photoUrl={photoFor(d.strikerName)}
                                size="xs"
                                dark
                              />
                              <span className="text-white font-medium">{d.strikerName}</span>
                            </span>
                          </div>
                          <p className="text-sm text-[#E5EDE8] leading-relaxed">{d.commentary}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-[#9AB6A6]">
                    No ball-by-ball deliveries recorded for {selectedTeamName} yet.
                  </p>
                )}
              </div>
            )}

            {tab === 'info' && (
              <div className="pt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
                <div className="space-y-1.5">
                  <p className="inline-flex items-center gap-1.5 text-xs text-[#9AB6A6]">
                    <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                    Batting / Bowling
                  </p>
                  <p className="text-base font-medium text-white">
                    {selectedTeamName} vs {selectedBowlingName}
                  </p>
                  <p className="text-xs text-[#B8CEC1] font-mono tabular-nums">
                    {selectedStats.runs}/{selectedStats.wickets} ({selectedOvers} ov · RR {selectedCrr})
                  </p>
                </div>
                <div className="space-y-1.5">
                  <p className="inline-flex items-center gap-1.5 text-xs text-[#9AB6A6]">
                    <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
                    Toss
                  </p>
                  <p className="text-base font-medium text-white">
                    {live.tossSummary || 'Not recorded'}
                  </p>
                </div>
                <div className="space-y-1.5">
                  <p className="inline-flex items-center gap-1.5 text-xs text-[#9AB6A6]">
                    <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                    Venue
                  </p>
                  <p className="text-base font-medium text-white">{live.venue}</p>
                </div>
                <div className="space-y-1.5">
                  <p className="inline-flex items-center gap-1.5 text-xs text-[#9AB6A6]">
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    Innings
                  </p>
                  <p className="text-base font-medium text-white font-mono tabular-nums">
                    Innings {selectedInnings} · {live.oversLimit} overs/side
                  </p>
                  <p className="text-xs text-[#B8CEC1]">{live.series} · {live.format}</p>
                </div>
                {showChaseMetrics && (
                  <div className="space-y-1.5">
                    <p className="inline-flex items-center gap-1.5 text-xs text-[#9AB6A6]">
                      <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                      Target &amp; Status
                    </p>
                    <p className="text-base font-medium text-white font-mono tabular-nums">
                      Target {chaseTarget} ({equationLabel})
                    </p>
                  </div>
                )}
                {playerOfMatch && (
                  <div className="space-y-1.5">
                    <p className="inline-flex items-center gap-1.5 text-xs text-[#9AB6A6]">
                      <Trophy className="w-3.5 h-3.5 text-[#E4B85E]" aria-hidden="true" />
                      Man of the Match
                    </p>
                    <p className="text-base font-medium text-[#F5DF9A]">{playerOfMatch}</p>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
