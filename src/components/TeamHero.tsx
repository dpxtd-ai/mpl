import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import heroStadiumImg from '../assets/images/hero_cricket_stadium_1798728253424.jpg';
import type { LiveScore, TeamProfile } from '../types/cricket';

interface TeamHeroProps {
  profile: TeamProfile;
  live: LiveScore;
  isLiveSynced: boolean;
}

export function TeamHero({ profile, live, isLiveSynced }: TeamHeroProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const totalMatches = profile.wins + profile.losses + profile.draws;
  const winPct = totalMatches > 0 ? Math.round((profile.wins / totalMatches) * 100) : 0;

  return (
    <section id="overview" className="bg-white border-b border-[#DCE3DE]">
      <div className="max-w-[1200px] mx-auto px-6 py-12 lg:py-16">
        {/* Balanced 2-column split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-5 flex flex-col justify-between gap-8">
            <div className="space-y-5">
              <p className="text-xs font-medium tracking-wide text-[#4B5B54]">
                Est. {profile.founded} · {profile.division} · {profile.homeGround}, {profile.city}
              </p>

              <h1 className="font-display text-[clamp(2.75rem,4.8vw,4.25rem)] font-bold leading-[0.98] tracking-tight text-[#141E1A]">
                {profile.name} Cricket Club
              </h1>

              <p className="text-base text-[#4B5B54] leading-relaxed max-w-[52ch]">
                {profile.tagline}
              </p>
            </div>

            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-5">
                <a
                  href="#live"
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-white bg-[#124E36] rounded-md hover:bg-[#0D3C2A] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124E36]"
                >
                  <span>View Live Center</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </a>

                <a
                  href="#squad"
                  className="text-sm font-medium text-[#141E1A] hover:text-[#124E36] underline underline-offset-4 decoration-[#CBD5CE] hover:decoration-[#124E36] transition-colors whitespace-nowrap shrink-0"
                >
                  Explore Squad Stats
                </a>
              </div>

              <div className="pt-5 border-t border-[#DCE3DE] flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#4B5B54]">
                <span>
                  Captain <strong className="font-medium text-[#141E1A]">{profile.captain}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Coach <strong className="font-medium text-[#141E1A]">{profile.headCoach}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {isLiveSynced ? 'Synced with Cloud Database' : 'Club Preview Snapshot'}
                </span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="relative w-full h-full min-h-[280px] sm:min-h-[360px] lg:min-h-[420px] rounded-lg overflow-hidden bg-[#124E36]">
              {!imgFailed ? (
                <img
                  src={heroStadiumImg}
                  alt={`${profile.name} playing at ${profile.homeGround} during golden hour`}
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

              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent pointer-events-none" />
              <div className="absolute bottom-0 left-0 right-0 p-6 flex flex-wrap items-end justify-between gap-4 text-white">
                <div>
                  <p className="text-xs text-white/80 mb-1">
                    {live.series} · {live.format}
                  </p>
                  <p className="font-display text-2xl sm:text-3xl font-bold tracking-tight leading-none">
                    {live.battingShort}{' '}
                    <span className="font-mono tabular-nums">
                      {live.runs}/{live.wickets}
                    </span>
                  </p>
                </div>
                <p className="text-xs sm:text-sm font-mono tabular-nums text-white/90">
                  {live.statusNote}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Full-width 4-column Season Snapshot row below the hero split */}
        <div className="mt-12 pt-8 border-t border-[#DCE3DE] grid grid-cols-2 lg:grid-cols-4 gap-y-6 gap-x-8">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[#4B5B54]">
              {profile.seasonYear} Season Record
            </p>
            <p className="font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-[#141E1A]">
              {profile.wins}W · {profile.losses}L · {profile.draws}D
            </p>
            <p className="text-xs text-[#4B5B54]">{winPct}% win rate across {totalMatches} games</p>
          </div>

          <div className="space-y-1">
            <p className="text-xs font-medium text-[#4B5B54]">Net Run Rate</p>
            <p className="font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-[#124E36]">
              {profile.netRunRate}
            </p>
            <p className="text-xs text-[#4B5B54]">Premier District standings</p>
          </div>

          <div className="space-y-1">
            <p className="text-xs font-medium text-[#4B5B54]">Season Runs Scored</p>
            <p className="font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-[#141E1A]">
              {profile.totalRuns.toLocaleString()}
            </p>
            <p className="text-xs text-[#4B5B54]">All competitive formats</p>
          </div>

          <div className="space-y-1">
            <p className="text-xs font-medium text-[#4B5B54]">Season Wickets Taken</p>
            <p className="font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-[#141E1A]">
              {profile.totalWickets.toLocaleString()}
            </p>
            <p className="text-xs text-[#4B5B54]">Pace & spin combined</p>
          </div>
        </div>
      </div>
    </section>
  );
}
