import { ArrowRight } from 'lucide-react';
import { calcRequiredRunRate, calcRunRate, formatOvers } from '../lib/cricketService';
import type { LiveScore, MatchFixture } from '../types/cricket';

interface LiveTickerProps {
  live: LiveScore;
  matches: MatchFixture[];
}

export function LiveTicker({ live, matches }: LiveTickerProps) {
  const isLive = live.status === 'live';
  const overs = formatOvers(live.legalBalls);
  const crr = calcRunRate(live.runs, live.legalBalls);
  const rrr = calcRequiredRunRate(live.target, live.runs, live.legalBalls, live.oversLimit);
  const nextFixture = matches.find((m) => m.status === 'upcoming');
  const lastCompleted = matches.find((m) => m.status === 'completed');

  const statusLabel =
    live.status === 'live'
      ? 'Live'
      : live.status === 'innings-break'
        ? 'Innings Break'
        : live.status === 'stumps'
          ? 'Stumps'
          : 'Final';

  const items = [
    `${statusLabel} · ${live.series} (${live.format})`,
    `${live.battingShort} ${live.runs}/${live.wickets} (${overs} ov)`,
    live.firstInningsSummary ? live.firstInningsSummary : '',
    `CRR ${crr}${live.target > 0 ? ` · RRR ${rrr} · Target ${live.target}` : ''}`,
    `${live.strikerName} ${live.strikerRuns}* (${live.strikerBalls}) & ${live.nonStrikerName} ${live.nonStrikerRuns}* (${live.nonStrikerBalls})`,
    live.statusNote,
    lastCompleted ? `Last Result: ${lastCompleted.resultSummary} vs ${lastCompleted.opponentShort}` : '',
    nextFixture ? `Next Fixture: vs ${nextFixture.opponent} · ${nextFixture.date}` : '',
  ].filter(Boolean);

  return (
    <div className="bg-[#0D261C] text-[#F1F5F2] border-b border-[#1D4031]">
      <div className="max-w-[1200px] mx-auto px-6 h-10 flex items-center gap-4">
        <a
          href="#live"
          className="flex items-center gap-2 shrink-0 pr-4 border-r border-white/15 text-xs font-medium tracking-wide whitespace-nowrap hover:text-white transition-colors"
        >
          {isLive && (
            <span
              className="w-2 h-2 rounded-full bg-[#E05252] animate-pulse shrink-0"
              aria-hidden="true"
            />
          )}
          <span className="font-mono uppercase">{statusLabel}</span>
        </a>

        <div className="flex-1 overflow-hidden relative" aria-live="polite">
          <div className="ticker-track text-xs font-mono tabular-nums text-[#D9E4DD]">
            {[0, 1].map((dupIdx) => (
              <div key={dupIdx} className="flex items-center shrink-0" aria-hidden={dupIdx === 1}>
                {items.map((text, idx) => (
                  <span key={`${dupIdx}-${idx}`} className="inline-flex items-center whitespace-nowrap">
                    <span>{text}</span>
                    <span className="mx-5 text-white/30" aria-hidden="true">
                      /
                    </span>
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>

        <a
          href="#live"
          className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-[#D9E4DD] hover:text-white whitespace-nowrap shrink-0 transition-colors"
        >
          <span>Scorecard</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}
