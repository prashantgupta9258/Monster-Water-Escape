import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="flex items-center gap-2 rounded-xl border border-slate-400/30 bg-[#081224]/92 px-4 py-3.5 text-sm font-semibold text-sky-200 shadow-lg transition-colors hover:border-sky-300/60 hover:bg-slate-800/90 hover:text-white active:scale-[0.98]"
      >
        <Download className="h-4 w-4" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="flex items-center gap-2 rounded-xl border border-slate-400/30 bg-[#081224]/92 px-4 py-3.5 text-sm font-semibold text-sky-200 shadow-lg transition-colors hover:border-sky-300/60 hover:bg-slate-800/90 hover:text-white active:scale-[0.98]"
        >
          <Download className="h-4 w-4" />
          <span>Install App</span>
        </button>

        {showIOSGuide && (
          <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-[#040914]/82 px-4">
            <div className="w-full max-w-sm rounded-2xl border border-slate-500/35 bg-[#0a1426] p-6 text-left shadow-2xl">
              <h3 className="font-display text-lg font-semibold text-slate-100">
                Install Monster Water Escape
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
                1. Tap the <strong className="text-white">Share</strong> button in Safari.
                <br />
                2. Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-xl border border-sky-400/40 bg-[#152d52] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1d3b69]"
              >
                Got It
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
