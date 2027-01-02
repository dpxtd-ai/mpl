import { useMemo, useState } from 'react';
import { Activity, Clock, MapPin, Trophy } from 'lucide-react';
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
}: LiveMatchCenterProps) {
  const [tab, setTab] = useState<ScoreTab>('scorecard');

  const isStandby = live.status === 'upcoming';
  const overs = formatOvers(live.legalBalls);
  const crr = calcRunRate(live.runs, live.legalBalls);
  const rrr = calcRequiredRunRate(live.target, live.runs, live.legalBalls, live.oversLimit);
  const ballsLeft = Math.max(0, live.oversLimit * 6 - live.legalBalls);
  const runsNeeded = Math.max(0, live.target - live.runs);

  const activeFixture = useMemo(
    () => matches.find((m) => m.id === live.activeMatchId),
    [matches, live.activeMatchId]
  );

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

  const currentInningsDeliveries = useMemo(() => {
    const cur = live.inningsNumber || 1;
    const filtered = deliveries.filter((d) => (d.inningsNumber || 1) === cur);
    return filtered.length > 0 ? filtered : deliveries;
  }, [deliveries, live.inningsNumber]);

  const overGroups = useMemo(() => {
    if (currentInningsDeliveries.length > 0) {
      return groupOutcomesByOver(
        currentInningsDeliveries.map((d) => ({ outcome: d.outcome, isLegal: d.isLegal }))
      );
    }
    return groupOutcomesByOver(live.recentBalls.map((b) => ({ outcome: b })));
  }, [currentInningsDeliveries, live.recentBalls]);

  const orderedDeliveries = useMemo(
    () => [...deliveries].sort((a, b) => b.seq - a.seq),
    [deliveries]
  );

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
      <div className="max-w-[1200px] mx-auto px-6 py-14 lg:py-16">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-white/12">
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
              className="flex items-center gap-1 p-1 bg-[#091B14] rounded-md self-start md:self-auto"
              role="tablist"
              aria-label="Live match views"
            >
              {(
                [
                  { id: 'scorecard', label: 'Scorecard' },
                  { id: 'commentary', label: `Ball-by-Ball (${deliveries.length || live.commentaryLog.length})` },
                  { id: 'info', label: 'Match Info' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  role="tab"
                  type="button"
                  aria-selected={tab === item.id}
                  onClick={() => setTab(item.id)}
                  className={`px-3.5 py-2 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
            <div className="py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center border-b border-white/12">
              <div className="lg:col-span-6 space-y-2">
                <div className="flex items-baseline gap-4 flex-wrap">
                  <span className="font-display text-5xl sm:text-6xl font-bold tracking-tight text-white">
                    {live.battingShort}
                  </span>
                  <span className="font-mono tabular-nums text-5xl sm:text-6xl font-semibold text-white">
                    {live.runs}/{live.wickets}
                  </span>
                  <span className="font-mono tabular-nums text-lg text-[#B8CEC1]">
                    ({overs} / {live.oversLimit} ov)
                  </span>
                </div>
                <p className="text-sm text-[#D6E4DC]">
                  {live.statusNote}
                  {live.firstInningsSummary ? ` · 1st Inns: ${live.firstInningsSummary}` : ''}
                </p>
                {playerOfMatch && (
                  <p className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm bg-[#D9A441]/15 border border-[#D9A441]/40 text-xs font-medium text-[#F5DF9A]">
                    <Trophy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Man of the Match: {playerOfMatch}</span>
                  </p>
                )}
              </div>

              <div className="lg:col-span-6 grid grid-cols-2 sm:grid-cols-4 gap-6 lg:justify-items-end">
                <div className="lg:text-right">
                  <p className="text-xs text-[#9AB6A6]">Current RR</p>
                  <p className="font-mono tabular-nums text-xl font-semibold text-white mt-0.5">
                    {crr}
                  </p>
                </div>
                <div className="lg:text-right">
                  <p className="text-xs text-[#9AB6A6]">Required RR</p>
                  <p className="font-mono tabular-nums text-xl font-semibold text-white mt-0.5">
                    {live.target > 0 ? rrr : '—'}
                  </p>
                </div>
                <div className="lg:text-right">
                  <p className="text-xs text-[#9AB6A6]">Target</p>
                  <p className="font-mono tabular-nums text-xl font-semibold text-white mt-0.5">
                    {live.target > 0 ? live.target : '—'}
                  </p>
                </div>
                <div className="lg:text-right">
                  <p className="text-xs text-[#9AB6A6]">Equation</p>
                  <p className="font-mono tabular-nums text-xl font-semibold text-white mt-0.5">
                    {live.target > 0 ? `${runsNeeded} off ${ballsLeft}` : '1st Inns'}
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
                  />
                </div>

                <div className="lg:col-span-5 flex flex-col justify-between gap-6">
                  <div>
                    <h3 className="font-display text-lg font-bold tracking-wide text-white mb-4">
                      Deliveries Over-wise
                    </h3>
                    {overGroups.length === 0 ? (
                      <p className="text-sm text-[#9AB6A6]">No deliveries recorded yet.</p>
                    ) : (
                      <div className="flex flex-col gap-2.5">
                        {overGroups
                          .map((over, idx) => ({ over, number: idx + 1 }))
                          .reverse()
                          .map(({ over, number }) => (
                            <div
                              key={`ov-${number}`}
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
                                  key={`ov-${number}-${ballIdx}`}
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
                    <p className="text-sm text-[#E5EDE8] leading-relaxed">{live.lastCommentary}</p>
                  </div>
                </div>
              </div>
            )}

            {tab === 'commentary' && (
              <div className="pt-8 space-y-4 max-w-4xl">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="font-display text-lg font-bold tracking-wide text-white">
                    Full Ball-by-Ball Tally
                  </h3>
                  <span className="text-xs font-mono text-[#9AB6A6]">
                    {orderedDeliveries.length > 0
                      ? `${orderedDeliveries.length} deliveries recorded`
                      : `${live.commentaryLog.length} log entries`}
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
                ) : live.commentaryLog.length === 0 ? (
                  <p className="text-sm text-[#9AB6A6]">No commentary entries yet.</p>
                ) : (
                  <ul className="divide-y divide-white/10">
                    {live.commentaryLog.map((entry, idx) => (
                      <li key={idx} className="py-3.5 text-sm text-[#E5EDE8] leading-relaxed">
                        {entry}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {tab === 'info' && (
              <div className="pt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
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
                    <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                    Format
                  </p>
                  <p className="text-base font-medium text-white">
                    {live.series} · {live.format}
                  </p>
                </div>
                <div className="space-y-1.5">
                  <p className="inline-flex items-center gap-1.5 text-xs text-[#9AB6A6]">
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    Innings
                  </p>
                  <p className="text-base font-medium text-white font-mono tabular-nums">
                    Innings {live.inningsNumber} · {live.oversLimit} overs/side
                  </p>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
