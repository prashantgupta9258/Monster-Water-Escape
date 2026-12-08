import React, { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export const OfflineIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none absolute top-2.5 left-1/2 z-[110] flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-1.5 rounded-lg border border-amber-400/45 bg-[#261705]/92 px-2.5 py-1 text-[11px] font-medium text-amber-100 shadow-lg sm:top-3 sm:gap-2 sm:px-3 sm:py-1.5 sm:text-xs"
      style={{ marginTop: 'var(--safe-top)' }}
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-300" />
      <span className="truncate">Offline Mode — Playing from cached files</span>
    </div>
  );
};
