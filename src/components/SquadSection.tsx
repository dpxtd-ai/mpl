import { useMemo, useState } from 'react';
import { ArrowUpDown, Search } from 'lucide-react';
import { TeamWiseLeagueStats } from './MatchScorecardStats';
import { PlayerAvatar } from './PlayerAvatar';
import type { AuctionStatus, Player, PlayerRole, Team } from '../types/cricket';

interface SquadSectionProps {
  players: Player[];
  teams: Team[];
  onSelectPlayer: (player: Player) => void;
  onOpenRegister: () => void;
  canRegister?: boolean;
}

type RoleFilter = 'all' | PlayerRole;
type StatusFilter = 'all' | AuctionStatus;
type PoolFilter = 'all' | 'current';
type SortField = 'rank' | 'runs' | 'battingAvg' | 'wickets' | 'soldPoints' | 'basePoints';

const ROLE_LABELS: Record<PlayerRole, string> = {
  batter: 'Batter',
  bowler: 'Bowler',
  'all-rounder': 'All-Rounder',
  wicketkeeper: 'Wicketkeeper',
};

export function SquadSection({
  players,
  teams,
  onSelectPlayer,
  onOpenRegister,
  canRegister = false,
}: SquadSectionProps) {
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [poolFilter, setPoolFilter] = useState<PoolFilter>('all');
  const [teamFilter, setTeamFilter] = useState<string>('all');
  const [queryText, setQueryText] = useState('');
  const [sortBy, setSortBy] = useState<SortField>('rank');
  const [sortDesc, setSortDesc] = useState(false);
  const [sectionTab, setSectionTab] = useState<'pool' | 'stats'>('pool');

  const filteredPlayers = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return players
      .filter((p) => {
        if (poolFilter === 'current' && p.inCurrentAuction === false) return false;
        if (roleFilter !== 'all' && p.role !== roleFilter) return false;
        if (statusFilter !== 'all' && p.auctionStatus !== statusFilter) return false;
        if (teamFilter !== 'all' && p.teamId !== teamFilter) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.teamName.toLowerCase().includes(q) ||
          p.battingStyle.toLowerCase().includes(q) ||
          String(p.jerseyNumber).includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'rank') {
          const ra = a.rank ?? 0;
          const rb = b.rank ?? 0;
          // Push rank 0 (new/unranked) below ranked performers when ascending (#1 first)
          if (!sortDesc) {
            if (ra === 0 && rb === 0) return a.name.localeCompare(b.name);
            if (ra === 0) return 1;
            if (rb === 0) return -1;
            return ra - rb;
          }
          return rb - ra;
        }
        const diff = a[sortBy] - b[sortBy];
        return sortDesc ? -diff : diff;
      });
  }, [players, poolFilter, roleFilter, statusFilter, teamFilter, queryText, sortBy, sortDesc]);

  const handleSort = (field: SortField) => {
    if (sortBy === field) {
      setSortDesc((prev) => !prev);
    } else {
      setSortBy(field);
      setSortDesc(field !== 'rank');
    }
  };

  return (
    <section id="squad" className="bg-[#F6F8F6] border-b border-[#DCE3DE]">
      <div className="max-w-[1200px] mx-auto px-6 py-16 lg:py-20 space-y-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-medium text-[#4B5B54]">Auction Pool, Rankings &amp; Statistics</p>
            <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#141E1A]">
              Registered Players
            </h2>
            <p className="text-sm sm:text-base text-[#4B5B54]">
              Click any player for overall match averages and league-wise history. Top performers start at Rank #1; newly uploaded players start at Rank 0.
            </p>
          </div>
          <div className="flex items-center gap-4">
            <p className="text-xs font-mono tabular-nums text-[#4B5B54] whitespace-nowrap">
              {filteredPlayers.length} of {players.length} players
            </p>
            {canRegister && (
              <button
                type="button"
                onClick={onOpenRegister}
                className="px-4 py-2 text-xs font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] transition-colors whitespace-nowrap cursor-pointer"
              >
                Register Player
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#E9EEEA] rounded-md w-fit">
          {(
            [
              { id: 'pool', label: 'Player Pool' },
              { id: 'stats', label: 'Team-wise Stats' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSectionTab(item.id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
                sectionTab === item.id
                  ? 'bg-white text-[#141E1A] shadow-sm'
                  : 'text-[#4B5B54] hover:text-[#141E1A]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {sectionTab === 'stats' ? (
          <TeamWiseLeagueStats
            teams={teams}
            players={players}
            onSelectPlayer={onSelectPlayer}
          />
        ) : (
        <>
        {/* Filter Controls */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#E9EEEA] rounded-md">
              {(
                [
                  { id: 'all', label: 'All Players' },
                  { id: 'current', label: 'Current Auction' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPoolFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    poolFilter === tab.id
                      ? 'bg-white text-[#141E1A] shadow-sm'
                      : 'text-[#4B5B54] hover:text-[#141E1A]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E9EEEA] rounded-md">
              {(
                [
                  { id: 'all', label: 'All Roles' },
                  { id: 'batter', label: 'Batters' },
                  { id: 'bowler', label: 'Bowlers' },
                  { id: 'all-rounder', label: 'All-Rounders' },
                  { id: 'wicketkeeper', label: 'Keepers' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRoleFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    roleFilter === tab.id
                      ? 'bg-white text-[#141E1A] shadow-sm'
                      : 'text-[#4B5B54] hover:text-[#141E1A]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#E9EEEA] rounded-md">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'unsold', label: 'Unsold' },
                  { id: 'sold', label: 'Sold' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-white text-[#141E1A] shadow-sm'
                      : 'text-[#4B5B54] hover:text-[#141E1A]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 w-full lg:w-auto">
            <select
              aria-label="Filter by team"
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
              className="px-3 py-2 text-sm bg-white border border-[#DCE3DE] rounded-md text-[#141E1A] focus:outline-none focus:border-[#124E36]"
            >
              <option value="all">All Teams</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>

            <div className="relative w-full sm:w-64">
              <Search
                className="w-4 h-4 text-[#4B5B54] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="Search player or team"
                aria-label="Search players"
                className="w-full pl-9 pr-4 py-2 text-sm bg-white border border-[#DCE3DE] rounded-md text-[#141E1A] placeholder:text-[#6D7C75] focus:outline-none focus:border-[#124E36]"
              />
            </div>
          </div>
        </div>

        {/* Clean Auction & Stats Table */}
        <div className="bg-white border border-[#DCE3DE] rounded-lg overflow-hidden">
          {players.length === 0 ? (
            <div className="py-14 px-6 text-center space-y-3">
              <p className="font-display text-2xl font-bold text-[#141E1A]">
                Auction pool is empty
              </p>
              <p className="text-sm text-[#4B5B54] max-w-md mx-auto">
                Register players with their photo, role, and base points inside Manage League so teams can bid and map players after the auction.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[840px]">
                <thead>
                  <tr className="border-b border-[#DCE3DE] bg-[#FAFBF9] text-xs font-medium text-[#4B5B54]">
                    <th className="py-3.5 pl-5 pr-2">
                      <button
                        type="button"
                        onClick={() => handleSort('rank')}
                        className={`inline-flex items-center gap-1 hover:text-[#141E1A] cursor-pointer whitespace-nowrap ${sortBy === 'rank' ? 'text-[#124E36] font-semibold' : ''}`}
                      >
                        <span>Rank</span>
                        <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </th>
                    <th className="py-3.5 px-3">Player</th>
                    <th className="py-3.5 px-3">Role</th>
                    <th className="py-3.5 px-3">Auction Status</th>
                    <th className="py-3.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('basePoints')}
                        className={`inline-flex items-center gap-1 hover:text-[#141E1A] cursor-pointer whitespace-nowrap ${sortBy === 'basePoints' ? 'text-[#124E36] font-semibold' : ''}`}
                      >
                        <span>Base</span>
                        <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </th>
                    <th className="py-3.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('soldPoints')}
                        className={`inline-flex items-center gap-1 hover:text-[#141E1A] cursor-pointer whitespace-nowrap ${sortBy === 'soldPoints' ? 'text-[#124E36] font-semibold' : ''}`}
                      >
                        <span>Sold Pts</span>
                        <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </th>
                    <th className="py-3.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('runs')}
                        className={`inline-flex items-center gap-1 hover:text-[#141E1A] cursor-pointer whitespace-nowrap ${sortBy === 'runs' ? 'text-[#124E36] font-semibold' : ''}`}
                      >
                        <span>Runs</span>
                        <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </th>
                    <th className="py-3.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('battingAvg')}
                        className={`inline-flex items-center gap-1 hover:text-[#141E1A] cursor-pointer whitespace-nowrap ${sortBy === 'battingAvg' ? 'text-[#124E36] font-semibold' : ''}`}
                      >
                        <span>Avg</span>
                        <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </th>
                    <th className="py-3.5 pl-3 pr-5 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('wickets')}
                        className={`inline-flex items-center gap-1 hover:text-[#141E1A] cursor-pointer whitespace-nowrap ${sortBy === 'wickets' ? 'text-[#124E36] font-semibold' : ''}`}
                      >
                        <span>Wkts</span>
                        <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF1EE] text-sm">
                  {filteredPlayers.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-[#4B5B54]">
                        No players match your current filter.
                      </td>
                    </tr>
                  ) : (
                    filteredPlayers.map((p) => {
                      const rank = p.rank ?? 0;
                      return (
                        <tr
                          key={p.id}
                          onClick={() => onSelectPlayer(p)}
                          className="hover:bg-[#F3F6F4] transition-colors cursor-pointer"
                        >
                          <td className="py-3.5 pl-5 pr-2 font-mono tabular-nums text-xs whitespace-nowrap">
                            {rank > 0 ? (
                              <span
                                className={
                                  rank === 1
                                    ? 'font-bold text-[#9C6F19]'
                                    : 'font-semibold text-[#124E36]'
                                }
                              >
                                #{rank}
                              </span>
                            ) : (
                              <span className="text-[#64756D]">0</span>
                            )}
                          </td>
                          <td className="py-3.5 px-3">
                            <div className="flex items-center gap-3">
                              <PlayerAvatar name={p.name} photoUrl={p.photoUrl} size="md" />
                              <div>
                                <span className="font-medium text-[#141E1A] whitespace-nowrap block">
                                  {p.name}
                                  {p.isCaptain && (
                                    <span className="ml-1.5 text-xs font-normal text-[#124E36]">
                                      (c)
                                    </span>
                                  )}
                                </span>
                                <span className="text-xs font-mono tabular-nums text-[#64756D]">
                                  #{p.jerseyNumber} · {p.battingStyle}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-3 text-xs text-[#4B5B54] whitespace-nowrap">
                            {ROLE_LABELS[p.role]}
                          </td>
                          <td className="py-3.5 px-3 text-xs whitespace-nowrap">
                            {p.auctionStatus === 'sold' ? (
                              <span className="font-medium text-[#124E36]">
                                Sold · {p.teamName}
                              </span>
                            ) : p.inCurrentAuction === false ? (
                              <span className="text-[#64756D]">Past League</span>
                            ) : (
                              <span className="text-[#4B5B54]">Unsold · In Pool</span>
                            )}
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[#4B5B54]">
                            {p.basePoints.toLocaleString()}
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono tabular-nums font-semibold text-[#141E1A]">
                            {p.auctionStatus === 'sold' ? p.soldPoints.toLocaleString() : '—'}
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[#141E1A]">
                            {p.runs.toLocaleString()}
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[#4B5B54]">
                            {p.battingAvg.toFixed(1)}
                          </td>
                          <td className="py-3.5 pl-3 pr-5 text-right font-mono tabular-nums text-[#141E1A]">
                            {p.wickets}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
        </>
        )}
      </div>
    </section>
  );
}
