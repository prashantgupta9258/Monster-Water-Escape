import { useCallback, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __deferredInstallPrompt?: BeforeInstallPromptEvent | null;
    __pwaInstalled?: boolean;
  }
}

type Listener = () => void;

const listeners = new Set<Listener>();
let initialized = false;
let sharedPrompt: BeforeInstallPromptEvent | null = null;
let sharedInstalled = false;

function notifyListeners() {
  listeners.forEach((fn) => fn());
}

function checkStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  if (Capacitor.isNativePlatform()) return true;
  if (window.__pwaInstalled) return true;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function initGlobalListeners() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  sharedInstalled = checkStandalone();
  if (window.__deferredInstallPrompt) {
    sharedPrompt = window.__deferredInstallPrompt;
  }

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    const promptEvent = e as BeforeInstallPromptEvent;
    window.__deferredInstallPrompt = promptEvent;
    sharedPrompt = promptEvent;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    window.__deferredInstallPrompt = null;
    window.__pwaInstalled = true;
    sharedPrompt = null;
    sharedInstalled = true;
    notifyListeners();
  });

  const standaloneMq = window.matchMedia?.('(display-mode: standalone)');
  standaloneMq?.addEventListener?.('change', () => {
    sharedInstalled = checkStandalone();
    notifyListeners();
  });
}

function detectPlatform() {
  if (typeof window === 'undefined') {
    return {
      isIOS: false,
      isAndroid: false,
      isMobileOrTablet: false,
      isInIframe: false,
    };
  }

  const ua = window.navigator.userAgent || '';
  const isIPadOS =
    window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1;
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || isIPadOS;
  const isAndroid = /Android/i.test(ua);
  const isTouchUA = /Android|iPhone|iPad|iPod|Mobile|Tablet|Silk|Kindle/i.test(ua);
  const isCoarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const isSmallViewport =
    Math.max(window.innerWidth, window.innerHeight) <= 1180 &&
    Math.min(window.innerWidth, window.innerHeight) <= 900;
  const isMobileOrTablet = isIOS || isAndroid || isTouchUA || isCoarsePointer || isSmallViewport;

  let isInIframe = false;
  try {
    isInIframe = window.self !== window.top;
  } catch {
    isInIframe = true;
  }

  return { isIOS, isAndroid, isMobileOrTablet, isInIframe };
}

initGlobalListeners();

export function usePWAInstall() {
  const [, setTick] = useState(0);
  const [platform, setPlatform] = useState(() => detectPlatform());

  useEffect(() => {
    initGlobalListeners();
    const onChange = () => setTick((t) => t + 1);
    listeners.add(onChange);

    // Sync immediately in case prompt fired right before mount
    if (window.__deferredInstallPrompt && !sharedPrompt) {
      sharedPrompt = window.__deferredInstallPrompt;
      onChange();
    }

    const onResize = () => setPlatform(detectPlatform());
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);

    return () => {
      listeners.delete(onChange);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  const install = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const promptEvent = sharedPrompt || window.__deferredInstallPrompt || null;
    if (!promptEvent) return 'unavailable';
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === 'accepted') {
        sharedInstalled = true;
        sharedPrompt = null;
        window.__deferredInstallPrompt = null;
        window.__pwaInstalled = true;
        notifyListeners();
        return 'accepted';
      }
      return 'dismissed';
    } catch {
      return 'unavailable';
    }
  }, []);

  const isNativePromptReady = Boolean(sharedPrompt || (typeof window !== 'undefined' && window.__deferredInstallPrompt));

  return {
    isInstallable: isNativePromptReady,
    isInstalled: sharedInstalled,
    isIOS: platform.isIOS,
    isAndroid: platform.isAndroid,
    isMobileOrTablet: platform.isMobileOrTablet,
    isInIframe: platform.isInIframe,
    install,
  };
}
