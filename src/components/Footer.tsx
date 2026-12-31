interface FooterProps {
  clubName: string;
}

export function Footer({ clubName }: FooterProps) {
  return (
    <footer className="bg-white border-t border-[#DCE3DE] w-full">
      <div className="max-w-[1200px] w-full mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
        <p className="font-display text-xl font-bold tracking-tight text-[#141E1A]">
          {clubName}
        </p>
        <p className="text-xs font-medium text-[#141E1A]">
          Developed by <span className="text-[#124E36]">Gyanchand Yadav</span>
        </p>
      </div>
    </footer>
  );
}
