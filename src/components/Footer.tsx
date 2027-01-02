interface FooterProps {
  clubName: string;
  onOpenAbout: () => void;
}

export function Footer({ clubName, onOpenAbout }: FooterProps) {
  return (
    <footer className="bg-white border-t border-[#DCE3DE] w-full">
      <div className="max-w-[1200px] w-full mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
        <p className="font-display text-xl font-bold tracking-tight text-[#141E1A]">
          {clubName}
        </p>
        <button
          type="button"
          onClick={onOpenAbout}
          className="text-xs font-medium text-[#141E1A] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124E36] cursor-pointer"
        >
          Developed by <span className="text-[#124E36] font-semibold">Gyanchand Yadav</span>
        </button>
      </div>
    </footer>
  );
}
