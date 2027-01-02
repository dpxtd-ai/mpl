import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { TeamWiseLeagueStats } from './MatchScorecardStats';
import { PlayerAvatar } from './PlayerAvatar';
import type { Player, Team } from '../types/cricket';

interface TeamsSectionProps {
  teams: Team[];
  players: Player[];
  onSelectPlayer: (player: Player) => void;
  onOpenTeamManager: () => void;
  canManage?: boolean;
}

export function TeamsSection({
  teams,
  players,
  onSelectPlayer,
  onOpenTeamManager,
  canManage = false,
}: TeamsSectionProps) {
  const [expandedTeamId, setExpandedTeamId] = useState<string | null>(null);
  const [viewTab, setViewTab] = useState<'overview' | 'stats'>('overview');

  return (
    <section id="teams" className="bg-white border-b border-[#DCE3DE]">
      <div className="max-w-[1200px] mx-auto px-6 py-16 lg:py-20 space-y-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-medium text-[#4B5B54]">Franchise Rosters & Auction Purse</p>
            <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#141E1A]">
              Teams & Points Credit
            </h2>
            <p className="text-sm sm:text-base text-[#4B5B54]">
              Every team bids from its remaining auction points credit. When a player is sold, their winning bid deducts automatically from the buying team’s balance.
            </p>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={onOpenTeamManager}
              className="self-start md:self-auto px-4 py-2 text-xs font-medium border border-[#CBD5CE] text-[#141E1A] rounded-md hover:border-[#124E36] hover:text-[#124E36] transition-colors whitespace-nowrap cursor-pointer"
            >
              Manage Teams
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#EEF2EF] rounded-md w-fit">
          {(
            [
              { id: 'overview', label: 'Teams Overview' },
              { id: 'stats', label: 'Team-wise Stats' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setViewTab(item.id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
                viewTab === item.id
                  ? 'bg-white text-[#141E1A] shadow-sm'
                  : 'text-[#4B5B54] hover:text-[#141E1A]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {viewTab === 'stats' ? (
          <TeamWiseLeagueStats
            teams={teams}
            players={players}
            onSelectPlayer={onSelectPlayer}
          />
        ) : teams.length === 0 ? (
          <div className="border border-[#DCE3DE] rounded-lg p-10 text-center text-sm text-[#4B5B54]">
            No teams created yet. Open <strong className="text-[#141E1A]">Manage League</strong> to create teams and assign points budgets.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {teams.map((team) => {
              const spent = Math.max(0, team.totalPoints - team.remainingPoints);
              const pctRemaining =
                team.totalPoints > 0
                  ? Math.round((team.remainingPoints / team.totalPoints) * 100)
                  : 0;
              const roster = players.filter((p) => p.teamId === team.id && p.auctionStatus === 'sold');
              const isExpanded = expandedTeamId === team.id;

              return (
                <article
                  key={team.id}
                  className="border border-[#DCE3DE] rounded-lg bg-[#FAFBF9] flex flex-col overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedTeamId(isExpanded ? null : team.id)}
                    aria-expanded={isExpanded}
                    className="p-6 text-left hover:bg-[#F3F6F4] transition-colors cursor-pointer space-y-5"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="text-xs font-mono uppercase text-[#4B5B54] mb-1">
                          {team.shortCode} · {roster.length} {roster.length === 1 ? 'player' : 'players'} bought
                          {team.active === false ? ' · Inactive' : ''}
                        </p>
                        <h3 className="font-display text-3xl font-bold tracking-tight text-[#141E1A]">
                          {team.name}
                        </h3>
                      </div>
                      <ChevronDown
                        className={`w-4 h-4 text-[#4B5B54] mt-2 transition-transform duration-200 shrink-0 ${
                          isExpanded ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-4 border-t border-[#E3E9E5] pt-4">
                      <div>
                        <p className="text-xs text-[#4B5B54]">Remaining</p>
                        <p className="font-mono tabular-nums text-lg font-semibold text-[#124E36]">
                          {team.remainingPoints.toLocaleString()}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-[#4B5B54]">Spent</p>
                        <p className="font-mono tabular-nums text-lg font-semibold text-[#141E1A]">
                          {spent.toLocaleString()}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-[#4B5B54]">Total Purse</p>
                        <p className="font-mono tabular-nums text-lg font-semibold text-[#4B5B54]">
                          {team.totalPoints.toLocaleString()}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="h-1.5 w-full bg-[#E2E8E4] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#124E36] transition-all duration-300"
                          style={{ width: `${Math.min(100, Math.max(0, pctRemaining))}%` }}
                        />
                      </div>
                      <p className="text-xs text-[#4B5B54] font-mono tabular-nums">
                        {pctRemaining}% credit available
                      </p>
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="border-t border-[#DCE3DE] bg-white px-6 py-4">
                      {roster.length === 0 ? (
                        <p className="text-xs text-[#4B5B54] py-2">
                          No players mapped to {team.name} yet. Assign players via the Auction tab inside Manage League.
                        </p>
                      ) : (
                        <ul className="divide-y divide-[#EDF1EE]">
                          {roster.map((player) => (
                            <li key={player.id}>
                              <button
                                type="button"
                                onClick={() => onSelectPlayer(player)}
                                className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:text-[#124E36] transition-colors cursor-pointer"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <PlayerAvatar name={player.name} photoUrl={player.photoUrl} size="sm" />
                                  <div className="min-w-0">
                                    <p className="text-sm font-medium text-[#141E1A] truncate">
                                      {player.name}
                                    </p>
                                    <p className="text-xs text-[#4B5B54] capitalize">
                                      {player.role} · #{player.jerseyNumber} ·{' '}
                                      <span className="font-mono text-[#124E36]">
                                        Rank {(player.rank ?? 0) > 0 ? `#${player.rank}` : '0'}
                                      </span>
                                    </p>
                                  </div>
                                </div>
                                <span className="font-mono tabular-nums text-xs font-semibold text-[#124E36] whitespace-nowrap">
                                  {player.soldPoints.toLocaleString()} pts
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
