interface FooterProps {
  clubName: string;
  homeGround: string;
  city: string;
  onOpenDeployGuide: () => void;
}

export function Footer({ clubName, homeGround, city, onOpenDeployGuide }: FooterProps) {
  return (
    <footer className="bg-white">
      <div className="max-w-[1200px] mx-auto px-6 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-1">
          <p className="font-display text-xl font-bold tracking-tight text-[#141E1A]">
            {clubName}
          </p>
          <p className="text-xs text-[#4B5B54]">
            {homeGround}, {city} · © {new Date().getFullYear()} {clubName} Cricket Club
          </p>
        </div>

        <nav className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-[#4B5B54]">
          <a href="#overview" className="hover:text-[#141E1A] transition-colors whitespace-nowrap">
            Overview
          </a>
          <a href="#live" className="hover:text-[#141E1A] transition-colors whitespace-nowrap">
            Live Center
          </a>
          <a href="#squad" className="hover:text-[#141E1A] transition-colors whitespace-nowrap">
            Squad
          </a>
          <a href="#schedule" className="hover:text-[#141E1A] transition-colors whitespace-nowrap">
            Schedule
          </a>
          <button
            type="button"
            onClick={onOpenDeployGuide}
            className="hover:text-[#124E36] underline underline-offset-4 decoration-[#DCE3DE] hover:decoration-[#124E36] transition-colors whitespace-nowrap cursor-pointer"
          >
            GitHub Pages Guide
          </button>
        </nav>
      </div>
    </footer>
  );
}
