import { useState } from 'react';
import { Activity, Clock, MapPin } from 'lucide-react';
import {
  calcEconomy,
  calcRequiredRunRate,
  calcRunRate,
  calcStrikeRate,
  formatOvers,
} from '../lib/cricketService';
import type { LiveScore } from '../types/cricket';

interface LiveMatchCenterProps {
  live: LiveScore;
  isLiveSynced: boolean;
  onOpenSchedule: () => void;
  canSchedule?: boolean;
}

type ScoreTab = 'scorecard' | 'commentary' | 'info';

export function LiveMatchCenter({
  live,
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
  const bowlerOvers = formatOvers(live.bowlerLegalBalls);

  const ballBadgeClass = (ball: string) => {
    const clean = ball.toUpperCase();
    if (clean === 'W') return 'bg-[#9E2A2B] text-white border-[#B93A3B]';
    if (clean === '6') return 'bg-[#D9A441] text-[#141E1A] border-[#E4B85E]';
    if (clean === '4') return 'bg-[#1D6B4A] text-white border-[#27825B]';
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
                  { id: 'commentary', label: 'Ball-by-Ball' },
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
                Once a fixture is created under Schedule, click <strong className="text-white">Start Live</strong> to broadcast real-time ball-by-ball updates to every viewer.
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
                <div className="lg:col-span-7 overflow-x-auto">
                  <h3 className="font-display text-lg font-bold tracking-wide text-white mb-4">
                    At the Crease
                  </h3>
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-white/15 text-xs text-[#9AB6A6]">
                        <th className="py-2.5 pr-4 font-medium">Batter</th>
                        <th className="py-2.5 px-3 font-medium text-right">R</th>
                        <th className="py-2.5 px-3 font-medium text-right">B</th>
                        <th className="py-2.5 px-3 font-medium text-right">4s</th>
                        <th className="py-2.5 px-3 font-medium text-right">6s</th>
                        <th className="py-2.5 pl-3 font-medium text-right">SR</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10 text-sm">
                      <tr>
                        <td className="py-3 pr-4 font-medium text-white">
                          {live.strikerName} <span className="text-[#E4B85E]">*</span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-white">
                          {live.strikerRuns}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#C9DAD0]">
                          {live.strikerBalls}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#C9DAD0]">
                          {live.strikerFours}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#C9DAD0]">
                          {live.strikerSixes}
                        </td>
                        <td className="py-3 pl-3 text-right font-mono tabular-nums text-[#C9DAD0]">
                          {calcStrikeRate(live.strikerRuns, live.strikerBalls)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-3 pr-4 font-medium text-[#E5EDE8]">
                          {live.nonStrikerName}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-white">
                          {live.nonStrikerRuns}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#C9DAD0]">
                          {live.nonStrikerBalls}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#C9DAD0]">
                          {live.nonStrikerFours}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#C9DAD0]">
                          {live.nonStrikerSixes}
                        </td>
                        <td className="py-3 pl-3 text-right font-mono tabular-nums text-[#C9DAD0]">
                          {calcStrikeRate(live.nonStrikerRuns, live.nonStrikerBalls)}
                        </td>
                      </tr>
                    </tbody>
                  </table>

                  <h3 className="font-display text-lg font-bold tracking-wide text-white mt-8 mb-4">
                    Current Bowler
                  </h3>
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-white/15 text-xs text-[#9AB6A6]">
                        <th className="py-2.5 pr-4 font-medium">Bowler</th>
                        <th className="py-2.5 px-3 font-medium text-right">O</th>
                        <th className="py-2.5 px-3 font-medium text-right">M</th>
                        <th className="py-2.5 px-3 font-medium text-right">R</th>
                        <th className="py-2.5 px-3 font-medium text-right">W</th>
                        <th className="py-2.5 pl-3 font-medium text-right">Econ</th>
                      </tr>
                    </thead>
                    <tbody className="text-sm">
                      <tr>
                        <td className="py-3 pr-4 font-medium text-white">{live.bowlerName}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#C9DAD0]">
                          {bowlerOvers}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#C9DAD0]">
                          {live.bowlerMaidens}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#C9DAD0]">
                          {live.bowlerRuns}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-white">
                          {live.bowlerWickets}
                        </td>
                        <td className="py-3 pl-3 text-right font-mono tabular-nums text-[#C9DAD0]">
                          {calcEconomy(live.bowlerRuns, live.bowlerLegalBalls)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="lg:col-span-5 flex flex-col justify-between gap-6">
                  <div>
                    <h3 className="font-display text-lg font-bold tracking-wide text-white mb-4">
                      Recent Deliveries
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {live.recentBalls.length === 0 ? (
                        <p className="text-sm text-[#9AB6A6]">No deliveries recorded yet.</p>
                      ) : (
                        live.recentBalls.map((ball, idx) => (
                          <span
                            key={`${ball}-${idx}`}
                            className={`inline-flex items-center justify-center w-9 h-9 rounded-sm border font-mono text-xs font-semibold tabular-nums ${ballBadgeClass(ball)}`}
                          >
                            {ball}
                          </span>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="pt-6 border-t border-white/12 space-y-2">
                    <p className="text-xs font-medium text-[#9AB6A6]">Latest Update</p>
                    <p className="text-sm text-[#E5EDE8] leading-relaxed">{live.lastCommentary}</p>
                  </div>
                </div>
              </div>
            )}

            {tab === 'commentary' && (
              <div className="pt-8 space-y-3 max-w-3xl">
                <h3 className="font-display text-lg font-bold tracking-wide text-white mb-4">
                  Recent Ball-by-Ball Log
                </h3>
                {live.commentaryLog.length === 0 ? (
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
              <div className="pt-8 grid grid-cols-1 sm:grid-cols-3 gap-8">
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
