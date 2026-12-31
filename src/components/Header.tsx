import { useState } from 'react';
import { LogOut, Menu, X } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

export type AppView = 'home' | 'teams' | 'players' | 'schedule' | 'live';

interface HeaderProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onOpenManager: () => void;
  isSignedIn: boolean;
  onSignOut: () => void;
}

const NAV_LINKS: Array<{ label: string; view: AppView }> = [
  { label: 'Teams', view: 'teams' },
  { label: 'Players', view: 'players' },
  { label: 'Schedule', view: 'schedule' },
  { label: 'Live', view: 'live' },
];

export function Header({
  activeView,
  onNavigate,
  onOpenManager,
  isSignedIn,
  onSignOut,
}: HeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (view: AppView) => {
    setMobileOpen(false);
    onNavigate(view);
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-[#DCE3DE] w-full">
      <div className="max-w-[1200px] w-full mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-6">
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="font-display text-base sm:text-2xl font-bold tracking-tight text-[#141E1A] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#124E36]"
        >
          Mothewada Premier League
        </button>

        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#4B5B54]"
        >
          {NAV_LINKS.map((link) => {
            const active = activeView === link.view;
            return (
              <button
                key={link.view}
                type="button"
                onClick={() => handleNav(link.view)}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#124E36] ${
                  active
                    ? 'border-[#124E36] text-[#141E1A] font-semibold'
                    : 'border-transparent hover:text-[#141E1A] hover:border-[#CBD5CE]'
                }`}
              >
                {link.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden lg:block">
            <PWAInstallButton compact />
          </div>
          <div className="lg:hidden">
            <PWAInstallButton iconOnly />
          </div>

          <button
            type="button"
            onClick={onOpenManager}
            className="hidden lg:inline-flex items-center px-3.5 py-2 text-xs font-medium text-white bg-[#124E36] rounded-md hover:bg-[#0D3C2A] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124E36]"
          >
            Manage League
          </button>

          {isSignedIn && (
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="inline-flex items-center justify-center w-9 h-9 rounded-md border border-[#DCE3DE] bg-white text-[#4B5B54] hover:text-[#9E2A2B] hover:border-[#EFC6C6] hover:bg-[#FDF2F2] transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="lg:hidden inline-flex items-center justify-center w-10 h-10 text-[#141E1A] hover:bg-[#EEF2EF] rounded-md transition-colors cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="lg:hidden bg-white border-t border-[#DCE3DE] px-4 sm:px-6 py-4 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => handleNav('home')}
            className={`py-2 text-left text-base font-medium border-b border-[#EDF1EE] whitespace-nowrap cursor-pointer ${
              activeView === 'home' ? 'text-[#124E36] font-semibold' : 'text-[#141E1A]'
            }`}
          >
            Home
          </button>
          {NAV_LINKS.map((link) => (
            <button
              key={link.view}
              type="button"
              onClick={() => handleNav(link.view)}
              className={`py-2 text-left text-base font-medium border-b border-[#EDF1EE] last:border-b-0 whitespace-nowrap cursor-pointer ${
                activeView === link.view ? 'text-[#124E36] font-semibold' : 'text-[#141E1A]'
              }`}
            >
              {link.label}
            </button>
          ))}
          <div className="flex flex-col gap-2 pt-2">
            <PWAInstallButton className="w-full py-2.5" />
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onOpenManager();
              }}
              className="w-full py-2.5 px-4 text-sm font-medium text-white bg-[#124E36] rounded-md hover:bg-[#0D3C2A] transition-colors whitespace-nowrap cursor-pointer"
            >
              Manage League
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
