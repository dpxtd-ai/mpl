import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  iconOnly?: boolean;
  className?: string;
}

export function PWAInstallButton({
  compact = false,
  iconOnly = false,
  className = '',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      {iconOnly ? (
        <button
          type="button"
          onClick={() => void handleClick()}
          aria-label="Install app"
          title="Install app"
          className={`inline-flex items-center justify-center w-9 h-9 rounded-md border border-[#124E36] bg-white text-[#124E36] hover:bg-[#EEF6F2] transition-colors cursor-pointer shrink-0 ${className}`}
        >
          <Download className="w-4 h-4" aria-hidden="true" />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleClick()}
          className={`inline-flex items-center justify-center gap-1.5 rounded-md border border-[#124E36] bg-white text-[#124E36] font-medium hover:bg-[#EEF6F2] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            compact ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2 text-xs sm:text-sm'
          } ${className}`}
        >
          {isIOS ? (
            <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          Install App
        </button>
      )}

      {showGuide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"
            onClick={() => setShowGuide(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Install Mothewada Premier League App"
          >
            <div
              className="w-full max-w-sm rounded-lg bg-white border border-[#DCE3DE] p-6 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-display text-2xl font-bold text-[#141E1A]">
                  Install MPL App
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Close install guide"
                  className="p-1.5 rounded-md text-[#4B5B54] hover:bg-[#F1F4F2] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isIOS ? (
                <ol className="space-y-2 text-sm text-[#4B5B54] list-decimal list-inside leading-relaxed">
                  <li>
                    Tap the <strong className="text-[#141E1A]">Share</strong> icon in Safari&apos;s toolbar.
                  </li>
                  <li>
                    Scroll down and tap <strong className="text-[#141E1A]">Add to Home Screen</strong>.
                  </li>
                  <li>
                    Tap <strong className="text-[#141E1A]">Add</strong> to open MPL like a mobile app.
                  </li>
                </ol>
              ) : (
                <ol className="space-y-2 text-sm text-[#4B5B54] list-decimal list-inside leading-relaxed">
                  <li>
                    Open this site in <strong className="text-[#141E1A]">Chrome</strong> (turn off Desktop site mode).
                  </li>
                  <li>
                    Tap the <strong className="text-[#141E1A]">three-dot menu (⋮)</strong> at the top right.
                  </li>
                  <li>
                    Tap <strong className="text-[#141E1A]">Install app</strong> or{' '}
                    <strong className="text-[#141E1A]">Add to Home screen</strong>.
                  </li>
                </ol>
              )}

              <p className="text-xs text-[#4B5B54] bg-[#F6F8F6] border border-[#DCE3DE] rounded-md p-3">
                This installs MPL as a full-screen mobile app directly from your browser — no APK file needed.
              </p>

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full py-2.5 text-sm font-medium bg-[#124E36] text-white rounded-md hover:bg-[#0D3C2A] cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
