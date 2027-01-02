import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, CheckCircle2, ChevronDown, Clock, ListOrdered, MapPin, Radio, Trophy } from 'lucide-react';
import { buildFallbackLiveScoreFromFixture, subscribeMatchDeliveries } from '../lib/cricketService';
import { LiveMatchCenter } from './LiveMatchCenter';
import type { LiveScore, MatchDelivery, MatchFixture, MatchFormat, MatchStatus, Player } from '../types/cricket';

interface ScheduleSectionProps {
  matches: MatchFixture[];
  liveScores: LiveScore[];
  players?: Player[];
  isLiveSynced?: boolean;
  onOpenScheduleManager: () => void;
  canSchedule?: boolean;
}

type StatusFilter = 'all' | MatchStatus;
type FormatFilter = 'all' | MatchFormat;

export function ScheduleSection({
  matches,
  liveScores,
  players = [],
  isLiveSynced = false,
  onOpenScheduleManager,
  canSchedule = false,
}: ScheduleSectionProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [formatFilter, setFormatFilter] = useState<FormatFilter>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [selectedDeliveries, setSelectedDeliveries] = useState<MatchDelivery[]>([]);
  const savedScrollRef = useRef<number>(0);

  const filtered = useMemo(() => {
    return matches.filter((m) => {
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (formatFilter !== 'all' && m.format !== formatFilter) return false;
      return true;
    });
  }, [matches, statusFilter, formatFilter]);

  const selectedMatch = useMemo(
    () => (selectedMatchId ? matches.find((m) => m.id === selectedMatchId) ?? null : null),
    [matches, selectedMatchId]
  );

  // Real-time deliveries subscription scoped specifically to the opened match (supports multiple live matches)
  useEffect(() => {
    if (!selectedMatchId) {
      setSelectedDeliveries([]);
      return;
    }
    const unsub = subscribeMatchDeliveries(selectedMatchId, setSelectedDeliveries);
    return () => unsub();
  }, [selectedMatchId]);

  const selectedLiveScore = useMemo(() => {
    if (!selectedMatch) return null;
    const matched = liveScores.find(
      (s) => s.activeMatchId === selectedMatch.id || s.id === selectedMatch.id
    );
    if (matched) return matched;
    return buildFallbackLiveScoreFromFixture(selectedMatch, selectedDeliveries);
  }, [selectedMatch, liveScores, selectedDeliveries]);

  const openMatchDetails = (matchId: string) => {
    savedScrollRef.current = window.scrollY;
    setSelectedMatchId(matchId);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const closeMatchDetails = () => {
    setSelectedMatchId(null);
    const prevY = savedScrollRef.current;
    requestAnimationFrame(() => {
      window.scrollTo({ top: prevY, behavior: 'auto' });
    });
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
    <>
      {selectedMatch && selectedLiveScore && (
        <LiveMatchCenter
          live={selectedLiveScore}
          players={players}
          deliveries={selectedDeliveries}
          matches={matches}
          isLiveSynced={isLiveSynced}
          onOpenSchedule={onOpenScheduleManager}
          canSchedule={canSchedule}
          onBack={closeMatchDetails}
          backLabel="Back to Schedule"
        />
      )}

      <section
        id="schedule"
        className={`bg-white border-b border-[#DCE3DE] ${selectedMatch && selectedLiveScore ? 'hidden' : ''}`}
      >
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-10 sm:py-16 lg:py-20 space-y-8 sm:space-y-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-medium text-[#4B5B54]">Fixtures, Toss &amp; Results</p>
              <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#141E1A]">
                Match Schedule
              </h2>
              <p className="text-sm sm:text-base text-[#4B5B54]">
                Select any live or completed fixture to open its full scorecard, team-wise stats, and ball-by-ball tally.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 sm:gap-4">
              <p className="text-xs font-mono tabular-nums text-[#4B5B54] whitespace-nowrap">
                {filtered.length} of {matches.length} fixtures shown
              </p>
              {canSchedule && (
                <button
                  type="button"
                  onClick={onOpenScheduleManager}
                  className="px-4 py-2 text-xs font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] transition-colors whitespace-nowrap cursor-pointer min-h-[38px]"
                >
                  Schedule Match
                </button>
              )}
            </div>
          </div>

          {/* Filter Controls */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
            <div className="flex items-center gap-1 p-1 bg-[#EEF2EF] rounded-md w-full sm:w-auto overflow-x-auto no-scrollbar">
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
                  className={`flex-1 sm:flex-none px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[34px] ${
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
                  className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[34px] ${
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
                const matchedLive = liveScores.find(
                  (s) => s.activeMatchId === m.id || s.id === m.id
                );
                const displayScoreLine =
                  m.status === 'live' && matchedLive
                    ? matchedLive.inningsNumber >= 2 && matchedLive.firstInningsSummary
                      ? `${matchedLive.firstInningsSummary} · ${matchedLive.battingShort} ${matchedLive.runs}/${matchedLive.wickets}`
                      : `${matchedLive.battingShort} ${matchedLive.runs}/${matchedLive.wickets}`
                    : m.teamAScore || m.teamBScore
                      ? `${m.teamAShort} ${m.teamAScore || '—'} · ${m.teamBShort} ${m.teamBScore || '—'}`
                      : '';
                return (
                  <article key={m.id} className="transition-colors">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : m.id)}
                      aria-expanded={isExpanded}
                      className="w-full py-5 px-2 grid grid-cols-1 md:grid-cols-12 gap-3 sm:gap-4 items-center text-left hover:bg-[#F9FAF9] transition-colors cursor-pointer"
                    >
                      <div className="md:col-span-3 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B5B54]">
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
                        <h3 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#141E1A]">
                          {m.teamAName} vs {m.teamBName}
                        </h3>
                        <p className="text-xs text-[#4B5B54]">
                          {m.series} · {m.time}
                        </p>
                      </div>

                      <div className="md:col-span-4 space-y-1">
                        {displayScoreLine ? (
                          <p className="font-mono tabular-nums text-sm font-medium text-[#141E1A]">
                            {displayScoreLine}
                          </p>
                        ) : (
                          <p className="inline-flex items-center gap-1.5 text-sm text-[#4B5B54]">
                            <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>{m.venue}</span>
                          </p>
                        )}
                        {m.status === 'live' && matchedLive?.statusNote ? (
                          <p className="text-xs font-medium text-[#124E36]">{matchedLive.statusNote}</p>
                        ) : (
                          m.resultSummary && (
                            <p className="text-xs font-medium text-[#124E36]">{m.resultSummary}</p>
                          )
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
                          <button
                            type="button"
                            onClick={() => openMatchDetails(m.id)}
                            className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] transition-colors cursor-pointer"
                          >
                            <ListOrdered className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>View Scorecard &amp; Ball-by-Ball Detail</span>
                          </button>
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
    </>
  );
}
