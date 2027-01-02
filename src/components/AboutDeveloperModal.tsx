import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, X } from 'lucide-react';

interface AboutDeveloperModalProps {
  open: boolean;
  onClose: () => void;
}

const LINKEDIN_URL = 'https://www.linkedin.com/in/ydnyanchand/';

export function AboutDeveloperModal({ open, onClose }: AboutDeveloperModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(LINKEDIN_URL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0D261C]/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="About Gyanchand Yadav"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white border border-[#DCE3DE] rounded-xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#0D261C] text-white px-6 py-5 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#9AB6A6]">
              About the Developer
            </p>
            <h2 className="font-display text-3xl font-bold tracking-tight text-white">
              Gyanchand Yadav
            </h2>
            <p className="text-xs text-[#C9DAD0]">
              Creator &amp; Developer · Mothawada Premier League
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close about dialog"
            className="w-9 h-9 inline-flex items-center justify-center rounded-md text-[#C9DAD0] hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="space-y-2.5 text-sm text-[#32413B] leading-relaxed">
            <p>
              Hi, I&apos;m <strong className="text-[#141E1A]">Gyanchand Yadav</strong>, the
              developer behind the <strong className="text-[#141E1A]">Mothawada Premier League</strong>{' '}
              platform—built to bring live ball-by-ball scoring, player auctions, team management,
              schedules, and career statistics into one fast web experience.
            </p>
            <p>
              Want to connect, share feedback, collaborate on a project, or reach out about this
              app? Feel free to follow and message me directly on LinkedIn.
            </p>
          </div>

          <div className="p-4 rounded-lg bg-[#F6F8F6] border border-[#DCE3DE] space-y-3">
            <div className="space-y-0.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#4B5B54]">
                Follow &amp; Connect on LinkedIn
              </p>
              <p className="text-xs font-mono text-[#124E36] break-all">{LINKEDIN_URL}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={LINKEDIN_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Follow on LinkedIn</span>
              </a>
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#CBD5CE] text-[#141E1A] rounded-md hover:border-[#124E36] hover:text-[#124E36] transition-colors cursor-pointer whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#124E36]" aria-hidden="true" />
                    <span>Link Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copy Profile Link</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <p className="text-[11px] text-[#64756D]">
              For full career &amp; profile details, visit LinkedIn above.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-medium text-[#4B5B54] hover:text-[#141E1A] border border-[#DCE3DE] rounded-md hover:bg-[#F6F8F6] cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
