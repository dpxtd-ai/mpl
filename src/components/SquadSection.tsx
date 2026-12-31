import { useMemo, useState } from 'react';
import { ArrowUpDown, Search } from 'lucide-react';
import allRounderImg from '../assets/images/player_allrounder_1798728254992.jpg';
import fastBowlerImg from '../assets/images/player_fast_bowler_1798728255811.jpg';
import wicketkeeperImg from '../assets/images/player_wicketkeeper_1798728253511.jpg';
import type { Player, PlayerRole } from '../types/cricket';

interface SquadSectionProps {
  players: Player[];
  onSelectPlayer: (player: Player) => void;
}

type RoleFilter = 'all' | PlayerRole;
type SortField = 'runs' | 'battingAvg' | 'strikeRate' | 'wickets' | 'economy' | 'matches';

const PORTRAIT_MAP: Record<string, string> = {
  'fast-bowler': fastBowlerImg,
  'all-rounder': allRounderImg,
  wicketkeeper: wicketkeeperImg,
};

const ROLE_LABELS: Record<PlayerRole, string> = {
  batter: 'Batter',
  bowler: 'Bowler',
  'all-rounder': 'All-Rounder',
  wicketkeeper: 'Wicketkeeper',
};

export function SquadSection({ players, onSelectPlayer }: SquadSectionProps) {
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [queryText, setQueryText] = useState('');
  const [sortBy, setSortBy] = useState<SortField>('runs');
  const [sortDesc, setSortDesc] = useState(true);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const featuredPlayers = useMemo(() => {
    const order = ['fast-bowler', 'all-rounder', 'wicketkeeper'];
    return order
      .map((slot) => players.find((p) => p.featuredSlot === slot))
      .filter((p): p is Player => Boolean(p));
  }, [players]);

  const filteredPlayers = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return players
      .filter((p) => {
        if (roleFilter !== 'all' && p.role !== roleFilter) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.battingStyle.toLowerCase().includes(q) ||
          p.bowlingStyle.toLowerCase().includes(q) ||
          String(p.jerseyNumber).includes(q)
        );
      })
      .sort((a, b) => {
        const diff = a[sortBy] - b[sortBy];
        if (sortBy === 'economy') {
          const ae = a.economy > 0 ? a.economy : 999;
          const be = b.economy > 0 ? b.economy : 999;
          return sortDesc ? ae - be : be - ae;
        }
        return sortDesc ? -diff : diff;
      });
  }, [players, roleFilter, queryText, sortBy, sortDesc]);

  const handleSort = (field: SortField) => {
    if (sortBy === field) {
      setSortDesc((prev) => !prev);
    } else {
      setSortBy(field);
      setSortDesc(true);
    }
  };

  return (
    <section id="squad" className="bg-[#F6F8F6] border-b border-[#DCE3DE]">
      <div className="max-w-[1200px] mx-auto px-6 py-16 lg:py-20 space-y-12">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-medium text-[#4B5B54]">Squad & Career Records</p>
            <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#141E1A]">
              Player Statistics
            </h2>
            <p className="text-sm sm:text-base text-[#4B5B54]">
              Cumulative first-XI batting, bowling, and fielding averages across all registered club competitions. Select any player to inspect recent form.
            </p>
          </div>
          <p className="text-xs font-mono tabular-nums text-[#4B5B54] whitespace-nowrap">
            {players.length} registered squad members
          </p>
        </div>

        {/* Featured 3-Column Player Spotlights */}
        {featuredPlayers.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
            {featuredPlayers.map((player) => {
              const imgSrc = PORTRAIT_MAP[player.featuredSlot];
              const isBowler = player.role === 'bowler';
              const isFailed = brokenImages[player.id];
              return (
                <button
                  key={player.id}
                  type="button"
                  onClick={() => onSelectPlayer(player)}
                  className="group text-left bg-white border border-[#DCE3DE] rounded-lg overflow-hidden hover:border-[#124E36] transition-colors cursor-pointer flex flex-col focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124E36]"
                >
                  <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#1D2B24]">
                    {imgSrc && !isFailed ? (
                      <img
                        src={imgSrc}
                        alt={`${player.name}, ${ROLE_LABELS[player.role]}`}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setBrokenImages((prev) => ({ ...prev, [player.id]: true }))
                        }
                        className="w-full h-full object-cover object-top group-hover:scale-[1.02] transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#0D261C] to-[#1D5C42] text-white font-display text-5xl font-bold">
                        #{player.jerseyNumber}
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
                    <div className="absolute bottom-0 left-0 right-0 p-5 text-white">
                      <p className="text-xs text-white/80 mb-1">
                        #{player.jerseyNumber} · {ROLE_LABELS[player.role]}
                      </p>
                      <h3 className="font-display text-2xl font-bold tracking-tight">
                        {player.name}
                      </h3>
                    </div>
                  </div>

                  <div className="p-5 grid grid-cols-3 gap-4 border-t border-[#EDF1EE]">
                    {isBowler ? (
                      <>
                        <div>
                          <p className="text-xs text-[#4B5B54]">Wkts</p>
                          <p className="font-mono tabular-nums text-lg font-semibold text-[#141E1A]">
                            {player.wickets}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-[#4B5B54]">Econ</p>
                          <p className="font-mono tabular-nums text-lg font-semibold text-[#141E1A]">
                            {player.economy.toFixed(2)}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-[#4B5B54]">Best</p>
                          <p className="font-mono tabular-nums text-lg font-semibold text-[#141E1A]">
                            {player.bestBowling}
                          </p>
                        </div>
                      </>
                    ) : (
                      <>
                        <div>
                          <p className="text-xs text-[#4B5B54]">Runs</p>
                          <p className="font-mono tabular-nums text-lg font-semibold text-[#141E1A]">
                            {player.runs.toLocaleString()}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-[#4B5B54]">Avg</p>
                          <p className="font-mono tabular-nums text-lg font-semibold text-[#141E1A]">
                            {player.battingAvg.toFixed(1)}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-[#4B5B54]">
                            {player.role === 'wicketkeeper' ? 'Ct' : 'Wkts'}
                          </p>
                          <p className="font-mono tabular-nums text-lg font-semibold text-[#141E1A]">
                            {player.role === 'wicketkeeper' ? player.catches : player.wickets}
                          </p>
                        </div>
                      </>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Filter toolbar & full roster table */}
        <div className="space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E9EEEA] rounded-md self-start">
              {(
                [
                  { id: 'all', label: 'All Players' },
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

            <div className="relative w-full lg:w-72">
              <Search
                className="w-4 h-4 text-[#4B5B54] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="Search player, style, or number"
                aria-label="Search squad"
                className="w-full pl-9 pr-4 py-2 text-sm bg-white border border-[#DCE3DE] rounded-md text-[#141E1A] placeholder:text-[#6D7C75] focus:outline-none focus:border-[#124E36]"
              />
            </div>
          </div>

          <div className="bg-white border border-[#DCE3DE] rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[760px]">
                <thead>
                  <tr className="border-b border-[#DCE3DE] bg-[#FAFBF9] text-xs font-medium text-[#4B5B54]">
                    <th className="py-3.5 pl-5 pr-4">Player</th>
                    <th className="py-3.5 px-3">Role</th>
                    <th className="py-3.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('matches')}
                        className="inline-flex items-center gap-1 hover:text-[#141E1A] cursor-pointer whitespace-nowrap"
                      >
                        <span>Mat</span>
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
                    <th className="py-3.5 px-3 text-right">HS</th>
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
                    <th className="py-3.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('strikeRate')}
                        className={`inline-flex items-center gap-1 hover:text-[#141E1A] cursor-pointer whitespace-nowrap ${sortBy === 'strikeRate' ? 'text-[#124E36] font-semibold' : ''}`}
                      >
                        <span>SR</span>
                        <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </th>
                    <th className="py-3.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('wickets')}
                        className={`inline-flex items-center gap-1 hover:text-[#141E1A] cursor-pointer whitespace-nowrap ${sortBy === 'wickets' ? 'text-[#124E36] font-semibold' : ''}`}
                      >
                        <span>Wkts</span>
                        <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </th>
                    <th className="py-3.5 pl-3 pr-5 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('economy')}
                        className={`inline-flex items-center gap-1 hover:text-[#141E1A] cursor-pointer whitespace-nowrap ${sortBy === 'economy' ? 'text-[#124E36] font-semibold' : ''}`}
                      >
                        <span>Econ</span>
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
                    filteredPlayers.map((p) => (
                      <tr
                        key={p.id}
                        onClick={() => onSelectPlayer(p)}
                        className="hover:bg-[#F3F6F4] transition-colors cursor-pointer"
                      >
                        <td className="py-3.5 pl-5 pr-4">
                          <div className="flex items-baseline gap-2.5">
                            <span className="font-mono tabular-nums text-xs text-[#64756D] w-6 shrink-0">
                              {p.jerseyNumber}
                            </span>
                            <span className="font-medium text-[#141E1A] whitespace-nowrap">
                              {p.name}
                              {p.isCaptain && (
                                <span className="ml-1.5 text-xs font-normal text-[#124E36]">
                                  (c)
                                </span>
                              )}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-3 text-xs text-[#4B5B54] whitespace-nowrap">
                          {ROLE_LABELS[p.role]}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[#4B5B54]">
                          {p.matches}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums font-semibold text-[#141E1A]">
                          {p.runs.toLocaleString()}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[#4B5B54]">
                          {p.highScore}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[#141E1A]">
                          {p.battingAvg.toFixed(1)}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[#4B5B54]">
                          {p.strikeRate.toFixed(1)}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums font-semibold text-[#141E1A]">
                          {p.wickets}
                        </td>
                        <td className="py-3.5 pl-3 pr-5 text-right font-mono tabular-nums text-[#4B5B54]">
                          {p.economy > 0 ? p.economy.toFixed(2) : '—'}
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
    </section>
  );
}
