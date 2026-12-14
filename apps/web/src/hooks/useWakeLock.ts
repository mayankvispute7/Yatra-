/*
 * Portions adapted from BoundaryIQ (https://github.com/aspirehub-app/boundary-iq),
 * commit e19dfce, MIT License, Copyright (c) 2026 aspirehub-app.
 * Source: app.js:625-640
 * See docs/THIRD_PARTY_NOTICES.md.
 */
import { useEffect, useRef, useState } from 'react';

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener: (type: 'release', listener: () => void) => void;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request: (type: 'screen') => Promise<WakeLockSentinelLike>;
  };
}

/**
 * Best-effort Screen Wake Lock while location sharing is active.
 * Automatically re-acquires when the tab becomes visible again.
 */
export function useWakeLock(active: boolean): { supported: boolean; held: boolean } {
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);
  const [held, setHeld] = useState(false);
  const supported =
    typeof navigator !== 'undefined' && 'wakeLock' in (navigator as NavigatorWithWakeLock);

  useEffect(() => {
    if (!supported) return;
    let cancelled = false;

    async function acquire() {
      if (!active || cancelled || document.visibilityState !== 'visible') return;
      try {
        const nav = navigator as unknown as NavigatorWithWakeLock;
        const lock = await nav.wakeLock?.request('screen');
        if (!lock) return;
        if (cancelled || !active) {
          await lock.release().catch(() => {});
          return;
        }
        sentinelRef.current = lock;
        setHeld(true);
        lock.addEventListener('release', () => {
          sentinelRef.current = null;
          setHeld(false);
        });
      } catch {
        setHeld(false);
      }
    }

    function release() {
      if (sentinelRef.current) {
        void sentinelRef.current.release().catch(() => {});
        sentinelRef.current = null;
      }
      setHeld(false);
    }

    if (active) {
      void acquire();
    } else {
      release();
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && active) {
        void acquire();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      release();
    };
  }, [active, supported]);

  return { supported, held };
}
