import { useEffect } from 'react';
import { User, X } from 'lucide-react';
import type { Player } from '../types/cricket';

interface PlayerDrawerProps {
  player: Player | null;
  onClose: () => void;
}

const ROLE_LABELS: Record<Player['role'], string> = {
  batter: 'Batter',
  bowler: 'Bowler',
  'all-rounder': 'All-Rounder',
  wicketkeeper: 'Wicketkeeper',
};

export function PlayerDrawer({ player, onClose }: PlayerDrawerProps) {
  useEffect(() => {
    if (!player) return;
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
  }, [player, onClose]);

  if (!player) return null;

  const scores = player.recentScores.length > 0 ? player.recentScores : [0];
  const maxScore = Math.max(30, ...scores);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${player.name} profile`}
    >
      <div
        className="w-full max-w-lg bg-white h-dvh overflow-y-auto scroll-pane border-l border-[#DCE3DE] p-6 sm:p-8 pb-12 flex flex-col gap-7"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-5 border-b border-[#DCE3DE]">
          <div className="flex items-center gap-4 min-w-0">
            {player.photoUrl ? (
              <img
                src={player.photoUrl}
                alt={player.name}
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-md object-cover shrink-0 border border-[#DCE3DE] bg-[#E9EEEA]"
              />
            ) : (
              <span className="w-16 h-16 rounded-md bg-[#EEF2EF] border border-[#DCE3DE] inline-flex items-center justify-center text-[#4B5B54] shrink-0">
                <User className="w-7 h-7" aria-hidden="true" />
              </span>
            )}
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#4B5B54] mb-1">
                #{player.jerseyNumber} · {ROLE_LABELS[player.role]}
                {player.isCaptain ? ' · Captain' : ''}
              </p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-[#141E1A] truncate">
                {player.name}
              </h2>
              <p className="text-xs text-[#4B5B54] mt-1">
                {player.battingStyle}
                {player.bowlingStyle && player.bowlingStyle !== 'None'
                  ? ` · ${player.bowlingStyle}`
                  : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close player profile"
            className="w-10 h-10 inline-flex items-center justify-center rounded-md text-[#4B5B54] hover:text-[#141E1A] hover:bg-[#F1F4F2] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Auction summary */}
        <div className="grid grid-cols-3 gap-4 bg-[#F6F8F6] border border-[#DCE3DE] rounded-md p-4">
          <div>
            <p className="text-xs text-[#4B5B54]">Status</p>
            <p
              className={`text-sm font-semibold mt-0.5 ${
                player.auctionStatus === 'sold' ? 'text-[#124E36]' : 'text-[#141E1A]'
              }`}
            >
              {player.auctionStatus === 'sold' ? 'Sold' : 'Unsold'}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#4B5B54]">Team</p>
            <p className="text-sm font-medium text-[#141E1A] mt-0.5 truncate">
              {player.teamName || 'Auction Pool'}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#4B5B54]">
              {player.auctionStatus === 'sold' ? 'Sold Points' : 'Base Points'}
            </p>
            <p className="font-mono tabular-nums text-sm font-semibold text-[#141E1A] mt-0.5">
              {(player.auctionStatus === 'sold'
                ? player.soldPoints
                : player.basePoints
              ).toLocaleString()}
            </p>
          </div>
        </div>

        {player.bio && (
          <p className="text-sm text-[#4B5B54] leading-relaxed">{player.bio}</p>
        )}

        <div>
          <h3 className="font-display text-lg font-bold tracking-wide text-[#141E1A] mb-3">
            Batting & Fielding
          </h3>
          <div className="grid grid-cols-3 gap-x-6 gap-y-5 border-t border-b border-[#DCE3DE] py-4">
            <div>
              <p className="text-xs text-[#4B5B54]">Matches</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-[#141E1A]">
                {player.matches}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#4B5B54]">Runs</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-[#141E1A]">
                {player.runs.toLocaleString()}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#4B5B54]">High Score</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-[#141E1A]">
                {player.highScore}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#4B5B54]">Average</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-[#141E1A]">
                {player.battingAvg.toFixed(1)}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#4B5B54]">Strike Rate</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-[#141E1A]">
                {player.strikeRate.toFixed(1)}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#4B5B54]">50s / 100s</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-[#141E1A]">
                {player.fifties} / {player.hundreds}
              </p>
            </div>
          </div>
        </div>

        <div>
          <h3 className="font-display text-lg font-bold tracking-wide text-[#141E1A] mb-3">
            Bowling & Catches
          </h3>
          <div className="grid grid-cols-4 gap-4 border-t border-b border-[#DCE3DE] py-4">
            <div>
              <p className="text-xs text-[#4B5B54]">Wkts</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-[#141E1A]">
                {player.wickets}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#4B5B54]">Avg</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-[#141E1A]">
                {player.bowlingAvg > 0 ? player.bowlingAvg.toFixed(1) : '—'}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#4B5B54]">Econ</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-[#141E1A]">
                {player.economy > 0 ? player.economy.toFixed(2) : '—'}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#4B5B54]">Catches</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-[#141E1A]">
                {player.catches}
              </p>
            </div>
          </div>
        </div>

        {player.recentScores.length > 0 && (
          <div>
            <div className="flex items-baseline justify-between mb-3">
              <h3 className="font-display text-lg font-bold tracking-wide text-[#141E1A]">
                Recent Innings Form
              </h3>
              <span className="text-xs text-[#4B5B54] font-mono tabular-nums">
                Last {scores.length} knocks
              </span>
            </div>
            <div className="bg-[#F6F8F6] border border-[#DCE3DE] rounded-md p-4">
              <svg
                viewBox="0 0 360 120"
                className="w-full h-32"
                role="img"
                aria-label={`Bar chart of recent innings scores for ${player.name}`}
              >
                <line x1="8" y1="96" x2="352" y2="96" stroke="#CBD5CE" strokeWidth="1" />
                {scores.map((val, idx) => {
                  const slotW = 344 / scores.length;
                  const barW = Math.min(28, slotW * 0.62);
                  const x = 8 + idx * slotW + (slotW - barW) / 2;
                  const h = Math.max(4, Math.round((val / maxScore) * 76));
                  const y = 96 - h;
                  return (
                    <g key={idx}>
                      <rect
                        x={x}
                        y={y}
                        width={barW}
                        height={h}
                        rx="2"
                        fill={val >= 50 ? '#124E36' : '#5E7C6D'}
                      />
                      <text
                        x={x + barW / 2}
                        y={y - 5}
                        textAnchor="middle"
                        fontSize="10"
                        fontFamily="IBM Plex Mono, monospace"
                        fill="#141E1A"
                      >
                        {val}
                      </text>
                      <text
                        x={x + barW / 2}
                        y="112"
                        textAnchor="middle"
                        fontSize="9"
                        fontFamily="IBM Plex Mono, monospace"
                        fill="#64756D"
                      >
                        I{idx + 1}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
