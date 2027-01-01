import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import heroStadiumImg from '../assets/images/hero_cricket_stadium_1798728253424.jpg';
import pavilionImg from '../assets/images/pavilion_club_ground_1798728254115.jpg';
import allrounderImg from '../assets/images/player_allrounder_1798728254992.jpg';
import bowlerImg from '../assets/images/player_fast_bowler_1798728255811.jpg';
import keeperImg from '../assets/images/player_wicketkeeper_1798728253511.jpg';
import type { HomeSlide, TeamProfile } from '../types/cricket';

interface TeamHeroProps {
  profile: TeamProfile;
  slides?: HomeSlide[];
}

interface ResolvedSlide {
  id: string;
  imageUrl: string;
  title: string;
  subtitle: string;
}

const DEFAULT_SLIDES: ResolvedSlide[] = [
  {
    id: 'default-stadium',
    imageUrl: heroStadiumImg,
    title: 'Matchday at the Ground',
    subtitle: 'Overarm & Underarm tournament action all season',
  },
  {
    id: 'default-pavilion',
    imageUrl: pavilionImg,
    title: 'The League Pavilion',
    subtitle: 'Franchise owners, squads, and auction moments',
  },
  {
    id: 'default-allrounder',
    imageUrl: allrounderImg,
    title: 'All-Rounders in Action',
    subtitle: 'Every bid counts toward your team balance',
  },
  {
    id: 'default-bowler',
    imageUrl: bowlerImg,
    title: 'Pace & Precision',
    subtitle: 'Ball-by-ball updates straight from the pitch',
  },
  {
    id: 'default-keeper',
    imageUrl: keeperImg,
    title: 'Sharp Behind the Stumps',
    subtitle: 'Track registered players and live match scores',
  },
];

const SLIDE_INTERVAL_MS = 4500;

export function TeamHero({ profile, slides = [] }: TeamHeroProps) {
  const activeSlides: ResolvedSlide[] = useMemo(() => {
    if (slides.length > 0) {
      return slides.map((s) => ({
        id: s.id,
        imageUrl: s.imageUrl,
        title: s.title,
        subtitle: s.subtitle,
      }));
    }
    return DEFAULT_SLIDES;
  }, [slides]);

  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    setIndex((prev) => (prev >= activeSlides.length ? 0 : prev));
  }, [activeSlides.length]);

  useEffect(() => {
    if (paused || activeSlides.length <= 1) return;
    const timer = window.setTimeout(() => {
      setIndex((prev) => (prev + 1) % activeSlides.length);
    }, SLIDE_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [index, paused, activeSlides.length]);

  const goPrev = () => {
    setIndex((prev) => (prev - 1 + activeSlides.length) % activeSlides.length);
  };

  const goNext = () => {
    setIndex((prev) => (prev + 1) % activeSlides.length);
  };

  const onTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
    setPaused(true);
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    const startX = touchStartX.current;
    const endX = e.changedTouches[0]?.clientX ?? null;
    touchStartX.current = null;
    setPaused(false);
    if (startX === null || endX === null) return;
    const delta = endX - startX;
    if (Math.abs(delta) > 40) {
      if (delta > 0) goPrev();
      else goNext();
    }
  };

  const current = activeSlides[index] ?? activeSlides[0];

  return (
    <section id="overview" className="bg-white">
      <div className="max-w-[1200px] w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-medium tracking-wide uppercase text-[#124E36]">
              {profile.division} · {profile.homeGround}
            </p>
            <h1 className="font-display text-[clamp(2.4rem,4.8vw,4rem)] font-bold leading-[0.96] tracking-tight text-[#141E1A]">
              {profile.name}
            </h1>
            <p className="text-sm sm:text-base text-[#4B5B54] leading-relaxed max-w-[58ch]">
              {profile.tagline}
            </p>
          </div>

          {activeSlides.length > 1 && (
            <p className="font-mono tabular-nums text-xs text-[#4B5B54] shrink-0">
              {String(index + 1).padStart(2, '0')} / {String(activeSlides.length).padStart(2, '0')}
            </p>
          )}
        </div>

        {/* Hero Interactive Slideshow */}
        <div
          className="relative w-full aspect-[16/10] sm:aspect-[16/9] lg:aspect-[21/9] rounded-xl overflow-hidden bg-[#0D261C] shadow-lg group select-none"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
        >
          {activeSlides.map((slide, slideIdx) => {
            const isActive = slideIdx === index;
            return (
              <div
                key={slide.id}
                aria-hidden={!isActive}
                className={`absolute inset-0 transition-opacity duration-700 ease-in-out ${
                  isActive ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
                }`}
              >
                <img
                  src={slide.imageUrl}
                  alt={slide.title || `${profile.name} highlight`}
                  referrerPolicy="no-referrer"
                  className={`w-full h-full object-cover object-center ${
                    isActive ? 'slide-ken-burns' : ''
                  }`}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#091B14]/85 via-[#091B14]/20 to-transparent" />
              </div>
            );
          })}

          {(current?.title || current?.subtitle) && (
            <div className="absolute inset-x-0 bottom-0 z-20 p-5 sm:p-8 flex flex-col gap-1 max-w-2xl">
              {current.title && (
                <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-white drop-shadow-sm">
                  {current.title}
                </h2>
              )}
              {current.subtitle && (
                <p className="text-xs sm:text-sm text-[#DDE7E1] leading-relaxed">
                  {current.subtitle}
                </p>
              )}
            </div>
          )}

          {activeSlides.length > 1 && (
            <>
              <button
                type="button"
                onClick={goPrev}
                aria-label="Previous slide"
                className="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-[#091B14]/60 hover:bg-[#091B14]/85 text-white inline-flex items-center justify-center backdrop-blur-sm border border-white/15 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={goNext}
                aria-label="Next slide"
                className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-[#091B14]/60 hover:bg-[#091B14]/85 text-white inline-flex items-center justify-center backdrop-blur-sm border border-white/15 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>

              {/* Progress indicator strip */}
              <div className="absolute inset-x-0 bottom-0 z-20 flex gap-1.5 px-5 sm:px-8 pb-2.5">
                {activeSlides.map((slide, dotIdx) => (
                  <button
                    key={slide.id}
                    type="button"
                    aria-label={`Go to slide ${dotIdx + 1}`}
                    onClick={() => setIndex(dotIdx)}
                    className="h-1 flex-1 rounded-full bg-white/30 overflow-hidden cursor-pointer"
                  >
                    {dotIdx < index && <span className="block h-full w-full bg-white" />}
                    {dotIdx === index && (
                      <span
                        key={`${slide.id}-${paused ? 'paused' : 'play'}`}
                        className={`block h-full w-full bg-white ${
                          paused ? '' : 'slide-progress-fill'
                        }`}
                      />
                    )}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Synchronized Thumbnail Strip */}
        {activeSlides.length > 1 && (
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5 sm:gap-3">
            {activeSlides.map((slide, thumbIdx) => {
              const active = thumbIdx === index;
              return (
                <button
                  key={slide.id}
                  type="button"
                  onClick={() => setIndex(thumbIdx)}
                  aria-label={`Show slide ${thumbIdx + 1}: ${slide.title || 'Highlight'}`}
                  aria-current={active ? 'true' : undefined}
                  className={`group relative aspect-[16/10] rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
                    active
                      ? 'border-[#124E36] ring-2 ring-[#124E36]/20 scale-[1.01]'
                      : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                >
                  <img
                    src={slide.imageUrl}
                    alt={slide.title || `Highlight ${thumbIdx + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                  />
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
