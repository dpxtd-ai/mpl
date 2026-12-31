import { useState } from 'react';
import pavilionImg from '../assets/images/pavilion_club_ground_1798728254115.jpg';
import type { TeamProfile } from '../types/cricket';

interface ClubHeritageProps {
  profile: TeamProfile;
}

const WORKFLOW_STEPS = [
  { num: '01', title: 'Register players with photos & base points', tag: 'Admin' },
  { num: '02', title: 'Create franchise teams with auction points credit', tag: 'Purse' },
  { num: '03', title: 'Map auctioned players to winning team (auto-deducts credit)', tag: 'Auction' },
  { num: '04', title: 'Schedule Overarm & Underarm matches with live scoring', tag: 'Live' },
];

export function ClubHeritage({ profile }: ClubHeritageProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <section className="bg-[#F6F8F6] border-b border-[#DCE3DE]">
      <div className="max-w-[1200px] mx-auto px-6 py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-between gap-8">
          <div className="space-y-4">
            <p className="text-xs font-medium text-[#4B5B54]">
              Ground & Auction Format
            </p>
            <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#141E1A]">
              {profile.homeGround}
            </h2>
            <blockquote className="text-base text-[#4B5B54] leading-relaxed max-w-[56ch]">
              “{profile.quote}”
              <footer className="mt-2 text-xs font-medium text-[#141E1A]">
                — {profile.quoteAuthor}
              </footer>
            </blockquote>
          </div>

          <div className="space-y-6">
            <div className="divide-y divide-[#DCE3DE] border-t border-b border-[#DCE3DE]">
              {WORKFLOW_STEPS.map((item) => (
                <div
                  key={item.num}
                  className="py-3.5 flex items-baseline justify-between gap-4 text-sm"
                >
                  <div className="flex items-baseline gap-3">
                    <span className="font-mono tabular-nums text-xs text-[#64756D]">
                      {item.num}.
                    </span>
                    <span className="font-medium text-[#141E1A]">{item.title}</span>
                  </div>
                  <span className="font-mono tabular-nums text-xs text-[#4B5B54]">
                    {item.tag}
                  </span>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-4 text-xs">
              <div>
                <p className="text-[#4B5B54]">Capacity</p>
                <p className="font-mono tabular-nums text-sm font-semibold text-[#141E1A] mt-0.5">
                  {profile.capacity.toLocaleString()}
                </p>
              </div>
              <div>
                <p className="text-[#4B5B54]">Surface</p>
                <p className="text-sm font-medium text-[#141E1A] mt-0.5">
                  {profile.pitchType}
                </p>
              </div>
              <div>
                <p className="text-[#4B5B54]">Established</p>
                <p className="font-mono tabular-nums text-sm font-semibold text-[#141E1A] mt-0.5">
                  {profile.founded}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="w-full h-full min-h-[280px] rounded-lg overflow-hidden bg-[#1D2B24]">
            {!imgFailed ? (
              <img
                src={pavilionImg}
                alt={`Morning mist over the timber pavilion at ${profile.homeGround}`}
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover object-center"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#0D261C] to-[#1D5C42] p-8 text-white">
                <span className="font-display text-3xl font-bold">{profile.homeGround}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
