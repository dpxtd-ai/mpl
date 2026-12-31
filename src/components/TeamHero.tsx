import { useState } from 'react';
import heroStadiumImg from '../assets/images/hero_cricket_stadium_1798728253424.jpg';
import pavilionImg from '../assets/images/pavilion_club_ground_1798728254115.jpg';
import allrounderImg from '../assets/images/player_allrounder_1798728254992.jpg';
import bowlerImg from '../assets/images/player_fast_bowler_1798728255811.jpg';
import keeperImg from '../assets/images/player_wicketkeeper_1798728253511.jpg';
import type { TeamProfile } from '../types/cricket';

interface TeamHeroProps {
  profile: TeamProfile;
}

const GALLERY_PHOTOS = [
  { src: pavilionImg, alt: 'Mothewada Premier League pavilion ground' },
  { src: allrounderImg, alt: 'Cricket all-rounder in action' },
  { src: bowlerImg, alt: 'Fast bowler on the ground' },
  { src: keeperImg, alt: 'Wicketkeeper behind the stumps' },
];

export function TeamHero({ profile }: TeamHeroProps) {
  const [heroFailed, setHeroFailed] = useState(false);

  return (
    <section id="overview" className="bg-white">
      <div className="max-w-[1200px] w-full mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          <div className="lg:col-span-5 space-y-4">
            <p className="text-xs font-medium tracking-wide text-[#4B5B54]">
              {profile.division} · {profile.homeGround}
            </p>

            <h1 className="font-display text-[clamp(2.5rem,4.8vw,4.15rem)] font-bold leading-[0.98] tracking-tight text-[#141E1A]">
              {profile.name}
            </h1>

            <p className="text-base text-[#4B5B54] leading-relaxed max-w-[50ch]">
              {profile.tagline}
            </p>
          </div>

          <div className="lg:col-span-7">
            <div className="relative w-full aspect-[16/10] rounded-lg overflow-hidden bg-[#124E36]">
              {!heroFailed ? (
                <img
                  src={heroStadiumImg}
                  alt={`${profile.name} ground`}
                  referrerPolicy="no-referrer"
                  onError={() => setHeroFailed(true)}
                  className="w-full h-full object-cover object-center"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#0D261C] to-[#1D5C42] p-8 text-white">
                  <span className="font-display text-4xl font-bold tracking-tight">
                    {profile.homeGround}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
          {GALLERY_PHOTOS.map((photo) => (
            <div
              key={photo.alt}
              className="aspect-[4/3] rounded-lg overflow-hidden bg-[#EEF2EF] border border-[#DCE3DE]"
            >
              <img
                src={photo.src}
                alt={photo.alt}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-top hover:scale-105 transition-transform duration-300"
              />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
