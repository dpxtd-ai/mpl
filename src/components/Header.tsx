import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  onOpenManager: () => void;
}

const NAV_LINKS = [
  { label: 'Teams', href: '#teams' },
  { label: 'Players', href: '#squad' },
  { label: 'Schedule', href: '#schedule' },
  { label: 'Live Center', href: '#live' },
];

export function Header({ onOpenManager }: HeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-[#DCE3DE]">
      <div className="max-w-[1200px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
        <a
          href="#overview"
          className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#141E1A] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#124E36]"
        >
          Mothewada Premier League
        </a>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[#4B5B54]"
        >
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="hover:text-[#141E1A] hover:underline underline-offset-8 decoration-[#124E36] decoration-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#124E36]"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <div className="hidden md:block">
            <PWAInstallButton compact />
          </div>
          <button
            type="button"
            onClick={onOpenManager}
            className="hidden md:inline-flex items-center px-4 py-2 text-sm font-medium text-white bg-[#124E36] rounded-md hover:bg-[#0D3C2A] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124E36]"
          >
            Manage League
          </button>

          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden inline-flex items-center justify-center w-11 h-11 text-[#141E1A] hover:bg-[#EEF2EF] rounded-md transition-colors cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden bg-white border-t border-[#DCE3DE] px-6 py-4 flex flex-col gap-3">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={() => setMobileOpen(false)}
              className="py-2 text-base font-medium text-[#141E1A] hover:text-[#124E36] border-b border-[#EDF1EE] last:border-b-0 whitespace-nowrap"
            >
              {link.label}
            </a>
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
