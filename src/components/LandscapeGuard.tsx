import React, { useCallback, useEffect, useState } from 'react';
import { RotateCw, Smartphone } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

function detectMobileOrTablet(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isTouchUA = /Android|iPhone|iPad|iPod|Mobile|Tablet|Silk|Kindle/i.test(ua);
  const isIPadOS =
    navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  const isCoarsePointer = window.matchMedia?.('(pointer: coarse)').matches;
  const isMobileOrTabletSize = window.innerWidth <= 1024;

  return isTouchUA || isIPadOS || isCoarsePointer || isMobileOrTabletSize;
}

function detectPortrait(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window.visualViewport?.width ?? window.innerWidth;
  const h = window.visualViewport?.height ?? window.innerHeight;
  return h > w;
}

export async function tryLockLandscape(withFullscreen = false): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    if (
      withFullscreen &&
      !document.fullscreenElement &&
      document.documentElement.requestFullscreen
    ) {
      await document.documentElement.requestFullscreen().catch(() => {});
    }
    const orientation = window.screen?.orientation as
      | (ScreenOrientation & { lock?: (mode: string) => Promise<void> })
      | undefined;
    if (orientation && typeof orientation.lock === 'function') {
      await orientation.lock('landscape').catch(() => {});
    }
  } catch {
    // Some mobile browsers (e.g., iOS Safari) require manual physical rotation
  }
}

export function useLandscapeEnforcement() {
  const [isMobileOrTablet, setIsMobileOrTablet] = useState<boolean>(() =>
    detectMobileOrTablet(),
  );
  const [isPortrait, setIsPortrait] = useState<boolean>(() => detectPortrait());

  useEffect(() => {
    const syncOrientation = () => {
      setIsMobileOrTablet(detectMobileOrTablet());
      setIsPortrait(detectPortrait());
    };

    syncOrientation();
    if (detectMobileOrTablet()) {
      void tryLockLandscape(false);
    }

    window.addEventListener('resize', syncOrientation);
    window.addEventListener('orientationchange', syncOrientation);
    document.addEventListener('fullscreenchange', syncOrientation);
    window.visualViewport?.addEventListener('resize', syncOrientation);
    window.screen?.orientation?.addEventListener?.('change', syncOrientation);
    const mq = window.matchMedia?.('(orientation: portrait)');
    mq?.addEventListener?.('change', syncOrientation);

    return () => {
      window.removeEventListener('resize', syncOrientation);
      window.removeEventListener('orientationchange', syncOrientation);
      document.removeEventListener('fullscreenchange', syncOrientation);
      window.visualViewport?.removeEventListener('resize', syncOrientation);
      window.screen?.orientation?.removeEventListener?.('change', syncOrientation);
      mq?.removeEventListener?.('change', syncOrientation);
    };
  }, []);

  const requestLandscapeLock = useCallback(() => {
    if (detectMobileOrTablet()) {
      void tryLockLandscape(true);
    }
  }, []);

  return {
    isMobileOrTablet,
    isPortraitBlocked: isMobileOrTablet && isPortrait,
    requestLandscapeLock,
  };
}

interface LandscapeGuardProps {
  blocked: boolean;
  onRequestLock: () => void;
}

export const LandscapeGuard: React.FC<LandscapeGuardProps> = ({
  blocked,
  onRequestLock,
}) => {
  if (!blocked) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Rotate device to landscape mode"
      className="pointer-events-auto absolute inset-0 z-[100] flex flex-col items-center justify-center bg-[#040914] px-6 text-center"
      style={{
        paddingTop: 'var(--safe-top)',
        paddingBottom: 'var(--safe-bottom)',
        paddingLeft: 'calc(1.5rem + var(--safe-left))',
        paddingRight: 'calc(1.5rem + var(--safe-right))',
      }}
    >
      <div className="max-h-[calc(100%-1.5rem)] w-full max-w-sm overflow-y-auto rounded-2xl border border-sky-400/30 bg-[#091326] p-6 shadow-[0_24px_60px_rgba(0,0,0,0.9)] md:p-7">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-sky-400/35 bg-[#102445] text-sky-200 shadow-lg">
          <div className="relative flex items-center justify-center">
            <Smartphone className="h-8 w-8 -rotate-90 transition-transform duration-500" />
            <RotateCw className="absolute -top-2 -right-2 h-4 w-4 animate-spin text-sky-300 [animation-duration:3.5s]" />
          </div>
        </div>

        <h2 className="font-display text-2xl font-bold tracking-wide text-white">
          Rotate to Landscape
        </h2>

        <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
          Monster Water Escape only works in landscape mode on mobile and tablet devices. Turn your
          screen sideways to continue playing.
        </p>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onRequestLock}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-sky-300/45 bg-[#152d52] px-5 py-3 text-sm font-semibold text-white shadow-lg transition-colors hover:bg-[#1e3d6e] active:scale-[0.98]"
          >
            <RotateCw className="h-4 w-4" />
            <span>Switch to Landscape</span>
          </button>

          <PWAInstallButton variant="modal" />
        </div>
      </div>
    </div>
  );
};
