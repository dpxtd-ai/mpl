interface FooterProps {
  clubName: string;
  homeGround: string;
  city: string;
}

export function Footer({ clubName, homeGround, city }: FooterProps) {
  return (
    <footer className="bg-white border-t border-[#DCE3DE]">
      <div className="max-w-[1200px] mx-auto px-6 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-1">
          <p className="font-display text-xl font-bold tracking-tight text-[#141E1A]">
            {clubName}
          </p>
          <p className="text-xs text-[#4B5B54]">
            {homeGround}, {city} · © {new Date().getFullYear()} {clubName}
          </p>
        </div>

        <div className="flex flex-col md:items-end gap-3">
          <nav className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-[#4B5B54]">
            <a href="#teams" className="hover:text-[#141E1A] transition-colors whitespace-nowrap">
              Teams
            </a>
            <a href="#squad" className="hover:text-[#141E1A] transition-colors whitespace-nowrap">
              Players
            </a>
            <a href="#schedule" className="hover:text-[#141E1A] transition-colors whitespace-nowrap">
              Schedule
            </a>
            <a href="#live" className="hover:text-[#141E1A] transition-colors whitespace-nowrap">
              Live Center
            </a>
          </nav>
          <p className="text-xs font-medium text-[#141E1A]">
            Developed by <span className="text-[#124E36]">Gyanchand Yadav</span>
          </p>
        </div>
      </div>
    </footer>
  );
}
