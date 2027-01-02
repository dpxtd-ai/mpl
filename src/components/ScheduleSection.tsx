import { useMemo, useState } from 'react';
import { Calendar, CheckCircle2, ChevronDown, Clock, ListOrdered, MapPin, Radio, Trophy } from 'lucide-react';
import { fetchMatchDeliveries, groupOutcomesByOver } from '../lib/cricketService';
import { MatchScorecardStats } from './MatchScorecardStats';
import { PlayerAvatar } from './PlayerAvatar';
import type { MatchDelivery, MatchFixture, MatchFormat, MatchStatus, Player } from '../types/cricket';

interface ScheduleSectionProps {
  matches: MatchFixture[];
  players?: Player[];
  onOpenScheduleManager: () => void;
  canSchedule?: boolean;
}

type StatusFilter = 'all' | MatchStatus;
type FormatFilter = 'all' | MatchFormat;

export function ScheduleSection({
  matches,
  players = [],
  onOpenScheduleManager,
  canSchedule = false,
}: ScheduleSectionProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [formatFilter, setFormatFilter] = useState<FormatFilter>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deliveryCache, setDeliveryCache] = useState<Record<string, MatchDelivery[]>>({});
  const [openBallLogId, setOpenBallLogId] = useState<string | null>(null);
  const [loadingBallsId, setLoadingBallsId] = useState<string | null>(null);

  const photoMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of players) {
      if (p.photoUrl) map.set(p.name.trim().toLowerCase(), p.photoUrl);
    }
    return map;
  }, [players]);

  const photoFor = (name: string) => photoMap.get(name.trim().toLowerCase()) ?? '';

  const filtered = useMemo(() => {
    return matches.filter((m) => {
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (formatFilter !== 'all' && m.format !== formatFilter) return false;
      return true;
    });
  }, [matches, statusFilter, formatFilter]);

  const toggleBallLog = async (matchId: string) => {
    if (openBallLogId === matchId) {
      setOpenBallLogId(null);
      return;
    }
    setOpenBallLogId(matchId);
    if (deliveryCache[matchId]) return;
    setLoadingBallsId(matchId);
    try {
      const list = await fetchMatchDeliveries(matchId);
      setDeliveryCache((prev) => ({ ...prev, [matchId]: list }));
    } catch {
      setDeliveryCache((prev) => ({ ...prev, [matchId]: [] }));
    } finally {
      setLoadingBallsId(null);
    }
  };

  const statusMeta = (status: MatchStatus) => {
    if (status === 'live') {
      return {
        label: 'Live',
        cls: 'text-[#9E2A2B] font-semibold',
        icon: <Radio className="w-3.5 h-3.5 text-[#9E2A2B]" aria-hidden="true" />,
      };
    }
    if (status === 'completed') {
      return {
        label: 'Completed',
        cls: 'text-[#124E36] font-medium',
        icon: <CheckCircle2 className="w-3.5 h-3.5 text-[#124E36]" aria-hidden="true" />,
      };
    }
    return {
      label: 'Upcoming',
      cls: 'text-[#4B5B54] font-medium',
      icon: <Clock className="w-3.5 h-3.5 text-[#4B5B54]" aria-hidden="true" />,
    };
  };

  return (
    <section id="schedule" className="bg-white border-b border-[#DCE3DE]">
      <div className="max-w-[1200px] mx-auto px-6 py-16 lg:py-20 space-y-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-medium text-[#4B5B54]">Fixtures, Toss &amp; Results</p>
            <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#141E1A]">
              Match Schedule
            </h2>
            <p className="text-sm sm:text-base text-[#4B5B54]">
              Click any live or completed fixture to inspect toss decisions and full over-wise ball-by-ball tally.
            </p>
          </div>
          <div className="flex items-center gap-4">
            <p className="text-xs font-mono tabular-nums text-[#4B5B54] whitespace-nowrap">
              {filtered.length} of {matches.length} fixtures shown
            </p>
            {canSchedule && (
              <button
                type="button"
                onClick={onOpenScheduleManager}
                className="px-4 py-2 text-xs font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] transition-colors whitespace-nowrap cursor-pointer"
              >
                Schedule Match
              </button>
            )}
          </div>
        </div>

        {/* Filter Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EEF2EF] rounded-md self-start">
            {(
              [
                { id: 'all', label: 'All Matches' },
                { id: 'live', label: 'Live' },
                { id: 'upcoming', label: 'Upcoming' },
                { id: 'completed', label: 'Completed' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setStatusFilter(item.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === item.id
                    ? 'bg-white text-[#141E1A] shadow-sm'
                    : 'text-[#4B5B54] hover:text-[#141E1A]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#EEF2EF] rounded-md self-start sm:self-auto">
            {(['all', 'Overarm', 'Underarm'] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => setFormatFilter(fmt)}
                className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  formatFilter === fmt
                    ? 'bg-white text-[#141E1A] shadow-sm'
                    : 'text-[#4B5B54] hover:text-[#141E1A]'
                }`}
              >
                {fmt === 'all' ? 'All Formats' : fmt}
              </button>
            ))}
          </div>
        </div>

        {/* Fixture Ledger */}
        <div className="border-t border-b border-[#DCE3DE] divide-y divide-[#DCE3DE]">
          {matches.length === 0 ? (
            <div className="py-14 text-center space-y-2">
              <p className="font-display text-2xl font-bold text-[#141E1A]">
                No matches scheduled yet
              </p>
              <p className="text-sm text-[#4B5B54]">
                Use Schedule Match to pair any two teams (such as Challengers11 vs Gaodevi11) in Overarm or Underarm format.
              </p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#4B5B54]">
              No fixtures match the selected status and format filters.
            </div>
          ) : (
            filtered.map((m) => {
              const meta = statusMeta(m.status);
              const isExpanded = expandedId === m.id;
              const isBallLogOpen = openBallLogId === m.id;
              const matchDeliveries = deliveryCache[m.id] ?? [];
              const overGroups = groupOutcomesByOver(
                matchDeliveries.map((d) => ({ outcome: d.outcome, isLegal: d.isLegal }))
              );
              return (
                <article key={m.id} className="transition-colors">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : m.id)}
                    aria-expanded={isExpanded}
                    className="w-full py-5 px-2 grid grid-cols-1 md:grid-cols-12 gap-4 items-center text-left hover:bg-[#F9FAF9] transition-colors cursor-pointer"
                  >
                    <div className="md:col-span-3 space-y-1">
                      <div className="flex items-center gap-2 text-xs text-[#4B5B54]">
                        <span className={`inline-flex items-center gap-1.5 ${meta.cls}`}>
                          {meta.icon}
                          {meta.label}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{m.format}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{m.overs} ov</span>
                      </div>
                      <p className="inline-flex items-center gap-1.5 text-sm font-mono tabular-nums text-[#141E1A]">
                        <Calendar className="w-3.5 h-3.5 text-[#64756D]" aria-hidden="true" />
                        <span>{m.date}</span>
                      </p>
                    </div>

                    <div className="md:col-span-4 space-y-1">
                      <h3 className="font-display text-2xl font-bold tracking-tight text-[#141E1A]">
                        {m.teamAName} vs {m.teamBName}
                      </h3>
                      <p className="text-xs text-[#4B5B54]">
                        {m.series} · {m.time}
                      </p>
                    </div>

                    <div className="md:col-span-4 space-y-1">
                      {m.teamAScore || m.teamBScore ? (
                        <p className="font-mono tabular-nums text-sm font-medium text-[#141E1A]">
                          {m.teamAShort} {m.teamAScore || '—'} · {m.teamBShort} {m.teamBScore || '—'}
                        </p>
                      ) : (
                        <p className="inline-flex items-center gap-1.5 text-sm text-[#4B5B54]">
                          <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{m.venue}</span>
                        </p>
                      )}
                      {m.resultSummary && (
                        <p className="text-xs font-medium text-[#124E36]">{m.resultSummary}</p>
                      )}
                    </div>

                    <div className="md:col-span-1 flex md:justify-end">
                      <ChevronDown
                        className={`w-4 h-4 text-[#4B5B54] transition-transform duration-200 ${
                          isExpanded ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="pb-6 px-2 md:pl-[25%] space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-[#4B5B54]">
                        <div>
                          <span className="block font-medium text-[#141E1A] mb-0.5">Ground</span>
                          <span>{m.venue}</span>
                        </div>
                        <div>
                          <span className="inline-flex items-center gap-1 font-medium text-[#141E1A] mb-0.5">
                            <Trophy className="w-3 h-3 text-[#9C6F19]" aria-hidden="true" />
                            <span>Toss Decision</span>
                          </span>
                          <span className="block text-[#141E1A] font-medium">
                            {m.tossSummary || 'To be announced'}
                          </span>
                        </div>
                        <div>
                          <span className="block font-medium text-[#141E1A] mb-0.5">
                            Player of the Match
                          </span>
                          <span>{m.playerOfMatch || 'Pending completion'}</span>
                        </div>
                      </div>

                      {m.status !== 'upcoming' && (
                        <div className="space-y-3">
                          <button
                            type="button"
                            onClick={() => void toggleBallLog(m.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#CBD5CE] bg-[#F6F8F6] text-[#141E1A] rounded-md hover:border-[#124E36] hover:text-[#124E36] cursor-pointer"
                          >
                            <ListOrdered className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>
                              {isBallLogOpen
                                ? 'Hide Scorecard & Deliveries'
                                : 'View Scorecard & Ball-by-Ball Tally'}
                            </span>
                          </button>

                          {isBallLogOpen && (
                            <div className="border border-[#DCE3DE] rounded-md bg-[#FAFBF9] p-4 space-y-4">
                              {loadingBallsId === m.id ? (
                                <p className="text-xs text-[#4B5B54]">Loading deliveries…</p>
                              ) : matchDeliveries.length === 0 ? (
                                <p className="text-xs text-[#4B5B54]">
                                  No ball-by-ball deliveries recorded for this match yet.
                                </p>
                              ) : (
                                <>
                                  <MatchScorecardStats
                                    deliveries={matchDeliveries}
                                    players={players}
                                    fixture={m}
                                    variant="light"
                                  />

                                  <div className="space-y-1.5 pt-2 border-t border-[#E3E9E5]">
                                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#4B5B54]">
                                      Over-wise Summary ({matchDeliveries.length} balls)
                                    </p>
                                    <div className="flex flex-wrap items-center gap-y-2 gap-x-1 font-mono text-xs">
                                      {overGroups.map((over, ovIdx) => (
                                        <span key={ovIdx} className="inline-flex items-center gap-1">
                                          {ovIdx > 0 && (
                                            <span className="text-[#94A39B] px-1 font-bold">|</span>
                                          )}
                                          {over.map((b, bIdx) => (
                                            <span
                                              key={bIdx}
                                              className={`inline-flex items-center justify-center min-w-[1.6rem] h-6 px-1 rounded-sm border text-[11px] font-semibold ${
                                                b.toUpperCase().startsWith('W') &&
                                                !b.toUpperCase().startsWith('WD')
                                                  ? 'bg-[#9E2A2B] border-[#9E2A2B] text-white'
                                                  : b === '6'
                                                    ? 'bg-[#D9A441] border-[#D9A441] text-[#141E1A]'
                                                    : b === '4'
                                                      ? 'bg-[#124E36] border-[#124E36] text-white'
                                                      : 'bg-white border-[#DCE3DE] text-[#141E1A]'
                                              }`}
                                            >
                                              {b}
                                            </span>
                                          ))}
                                        </span>
                                      ))}
                                    </div>
                                  </div>

                                  <div className="overflow-x-auto max-h-72 overflow-y-auto border border-[#E3E9E5] rounded-md bg-white">
                                    <table className="w-full text-left border-collapse text-xs">
                                      <thead className="bg-[#FAFBF9] border-b border-[#DCE3DE] text-[#4B5B54] sticky top-0">
                                        <tr>
                                          <th className="py-2 px-3">Ov</th>
                                          <th className="py-2 px-2">Ball</th>
                                          <th className="py-2 px-3">Bowler → Batter</th>
                                          <th className="py-2 px-3">Commentary</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-[#EDF1EE]">
                                        {matchDeliveries.map((d) => (
                                          <tr key={d.id}>
                                            <td className="py-2 px-3 font-mono text-[#4B5B54] whitespace-nowrap">
                                              {d.overLabel}
                                            </td>
                                            <td className="py-2 px-2 font-mono font-semibold text-[#141E1A] whitespace-nowrap">
                                              {d.outcome}
                                            </td>
                                            <td className="py-2 px-3 whitespace-nowrap">
                                              <span className="inline-flex items-center gap-1.5">
                                                <PlayerAvatar
                                                  name={d.bowlerName}
                                                  photoUrl={photoFor(d.bowlerName)}
                                                  size="xs"
                                                />
                                                <span className="text-[#141E1A]">{d.bowlerName}</span>
                                                <span className="text-[#64756D]">→</span>
                                                <PlayerAvatar
                                                  name={d.strikerName}
                                                  photoUrl={photoFor(d.strikerName)}
                                                  size="xs"
                                                />
                                                <span className="text-[#141E1A]">{d.strikerName}</span>
                                              </span>
                                            </td>
                                            <td className="py-2 px-3 text-[#4B5B54]">{d.commentary}</td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
}
