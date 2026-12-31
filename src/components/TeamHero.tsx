import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import heroStadiumImg from '../assets/images/hero_cricket_stadium_1798728253424.jpg';
import type { LiveScore, MatchFixture, Player, Team, TeamProfile } from '../types/cricket';

interface TeamHeroProps {
  profile: TeamProfile;
  live: LiveScore;
  teams: Team[];
  players: Player[];
  matches: MatchFixture[];
  isLiveSynced: boolean;
}

export function TeamHero({
  profile,
  live,
  teams,
  players,
  matches,
  isLiveSynced,
}: TeamHeroProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const soldCount = players.filter((p) => p.auctionStatus === 'sold').length;
  const totalRemainingPurse = teams.reduce((sum, t) => sum + t.remainingPoints, 0);

  return (
    <section id="overview" className="bg-white border-b border-[#DCE3DE]">
      <div className="max-w-[1200px] mx-auto px-6 py-12 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-5 flex flex-col justify-between gap-8">
            <div className="space-y-5">
              <p className="text-xs font-medium tracking-wide text-[#4B5B54]">
                {profile.division} · {profile.homeGround}
              </p>

              <h1 className="font-display text-[clamp(2.65rem,4.5vw,4.15rem)] font-bold leading-[0.98] tracking-tight text-[#141E1A]">
                {profile.name}
              </h1>

              <p className="text-base text-[#4B5B54] leading-relaxed max-w-[52ch]">
                {profile.tagline}
              </p>
            </div>

            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-5">
                <a
                  href="#teams"
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-white bg-[#124E36] rounded-md hover:bg-[#0D3C2A] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124E36]"
                >
                  <span>View Teams & Purse</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </a>

                <a
                  href="#schedule"
                  className="text-sm font-medium text-[#141E1A] hover:text-[#124E36] underline underline-offset-4 decoration-[#CBD5CE] hover:decoration-[#124E36] transition-colors whitespace-nowrap shrink-0"
                >
                  Match Schedule
                </a>
              </div>

              <div className="pt-5 border-t border-[#DCE3DE] flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#4B5B54]">
                <span>Formats: Overarm & Underarm</span>
                <span aria-hidden="true">·</span>
                <span>
                  {isLiveSynced ? 'Synced with Cloud Database' : 'Ready to sync in Manage League'}
                </span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="relative w-full h-full min-h-[280px] sm:min-h-[360px] lg:min-h-[420px] rounded-lg overflow-hidden bg-[#124E36]">
              {!imgFailed ? (
                <img
                  src={heroStadiumImg}
                  alt={`${profile.name} ground at golden hour`}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover object-center"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#0D261C] to-[#1D5C42] p-8 text-white">
                  <span className="font-display text-4xl font-bold tracking-tight">
                    {profile.homeGround}
                  </span>
                </div>
              )}

              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent pointer-events-none" />
              <div className="absolute bottom-0 left-0 right-0 p-6 flex flex-wrap items-end justify-between gap-4 text-white">
                <div>
                  <p className="text-xs text-white/80 mb-1">
                    {live.status === 'live' ? `Live · ${live.format}` : `${profile.seasonYear} League Hub`}
                  </p>
                  <p className="font-display text-2xl sm:text-3xl font-bold tracking-tight leading-none">
                    {live.status === 'live' ? (
                      <>
                        {live.battingShort}{' '}
                        <span className="font-mono tabular-nums">
                          {live.runs}/{live.wickets}
                        </span>
                      </>
                    ) : (
                      `${teams.length} Teams Ready`
                    )}
                  </p>
                </div>
                <p className="text-xs sm:text-sm font-mono tabular-nums text-white/90">
                  {live.status === 'live'
                    ? live.statusNote
                    : 'Overarm & Underarm Auction Format'}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Full-width 4-column live league summary strip */}
        <div className="mt-12 pt-8 border-t border-[#DCE3DE] grid grid-cols-2 lg:grid-cols-4 gap-y-6 gap-x-8">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[#4B5B54]">Registered Teams</p>
            <p className="font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-[#141E1A]">
              {teams.length}
            </p>
            <p className="text-xs text-[#4B5B54]">Active auction franchises</p>
          </div>

          <div className="space-y-1">
            <p className="text-xs font-medium text-[#4B5B54]">Players in Auction</p>
            <p className="font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-[#141E1A]">
              {players.length}
            </p>
            <p className="text-xs text-[#4B5B54]">
              {soldCount} sold · {players.length - soldCount} unsold
            </p>
          </div>

          <div className="space-y-1">
            <p className="text-xs font-medium text-[#4B5B54]">Remaining Purse</p>
            <p className="font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-[#124E36]">
              {totalRemainingPurse.toLocaleString()}
            </p>
            <p className="text-xs text-[#4B5B54]">Total points credit left</p>
          </div>

          <div className="space-y-1">
            <p className="text-xs font-medium text-[#4B5B54]">Scheduled Matches</p>
            <p className="font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-[#141E1A]">
              {matches.length}
            </p>
            <p className="text-xs text-[#4B5B54]">Overarm & Underarm</p>
          </div>
        </div>
      </div>
    </section>
  );
}
