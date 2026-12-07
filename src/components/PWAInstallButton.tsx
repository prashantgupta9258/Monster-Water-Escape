import React, { useState } from 'react';
import { Download, MoreVertical, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'title' | 'modal';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'title',
  className = '',
}) => {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isAndroid,
    isMobileOrTablet,
    isInIframe,
    install,
  } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Hide when already running as an installed PWA or native Android app
  if (isInstalled) {
    return null;
  }

  // Always show on mobile & tablet devices (and on desktop whenever browser prompt is ready)
  if (!isInstallable && !isMobileOrTablet) {
    return null;
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      const result = await install();
      if (result === 'accepted' || result === 'dismissed') {
        return;
      }
    }
    setShowGuide(true);
  };

  const buttonClasses =
    variant === 'modal'
      ? `flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/40 bg-[#0d2629] px-4 py-2.5 text-sm font-semibold text-emerald-100 shadow-lg transition-colors hover:border-emerald-300/65 hover:bg-[#123539] active:scale-[0.98] ${className}`
      : `flex items-center gap-2 rounded-xl border border-emerald-400/45 bg-[#0b2429]/95 px-5 py-3.5 text-sm font-semibold text-emerald-100 shadow-lg transition-colors hover:border-emerald-300/75 hover:bg-[#11343b] hover:text-white active:scale-[0.98] ${className}`;

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        className={buttonClasses}
      >
        <Download className="h-4 w-4 shrink-0" />
        <span>Download Game</span>
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Download Monster Water Escape"
          className="pointer-events-auto fixed inset-0 z-[120] flex items-center justify-center bg-[#040914]/88 px-4 py-4"
        >
          <div className="relative max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-emerald-400/35 bg-[#091526] p-5 text-left shadow-[0_24px_60px_rgba(0,0,0,0.92)] sm:p-6">
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              aria-label="Close download instructions"
              className="absolute top-3.5 right-3.5 flex h-8 w-8 items-center justify-center rounded-lg border border-slate-600/40 bg-slate-900/80 text-slate-300 transition-colors hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-3 pr-8">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-400/35 bg-[#0e2a30] text-emerald-200">
                <Smartphone className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-lg font-semibold text-white">
                  Download Game App
                </h3>
                <p className="text-xs text-slate-400">
                  Install on your home screen for fullscreen offline play
                </p>
              </div>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2.5 rounded-xl border border-slate-700/60 bg-[#060e1c] p-4 text-sm text-slate-200">
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-xs font-bold text-emerald-300">
                    1
                  </span>
                  <span>
                    Open this game in <strong className="text-white">Safari</strong> and tap the{' '}
                    <Share className="mx-0.5 inline h-3.5 w-3.5 text-sky-300" />{' '}
                    <strong className="text-white">Share</strong> button.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-xs font-bold text-emerald-300">
                    2
                  </span>
                  <span>
                    Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-xs font-bold text-emerald-300">
                    3
                  </span>
                  <span>
                    Tap <strong className="text-white">Add</strong> to download the game icon to your device.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2.5 rounded-xl border border-slate-700/60 bg-[#060e1c] p-4 text-sm text-slate-200">
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-xs font-bold text-emerald-300">
                    1
                  </span>
                  <span>
                    Tap the browser menu{' '}
                    <MoreVertical className="mx-0.5 inline h-3.5 w-3.5 text-sky-300" /> in the
                    top-right corner of <strong className="text-white">{isAndroid ? 'Chrome' : 'your browser'}</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-xs font-bold text-emerald-300">
                    2
                  </span>
                  <span>
                    Select <strong className="text-white">Install app</strong> or{' '}
                    <strong className="text-white">Add to Home screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-xs font-bold text-emerald-300">
                    3
                  </span>
                  <span>
                    Tap <strong className="text-white">Install</strong> — the game will launch in
                    fullscreen landscape mode.
                  </span>
                </li>
              </ol>
            )}

            {isInIframe && (
              <p className="mt-3 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-200">
                Tip: If you are viewing inside an embedded preview, open the deployed Vercel link directly in {isIOS ? 'Safari' : 'Chrome'} to see the one-tap Install prompt.
              </p>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-4 w-full rounded-xl border border-sky-400/40 bg-[#152d52] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1d3b69]"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};
