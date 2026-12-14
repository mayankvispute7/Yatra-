import { useEffect, useRef, useState } from 'react';
import {
  haversineMeters,
  LOCATION_MOVE_THRESHOLD_METERS,
  LOCATION_PERIODIC_UPDATE_MS,
  LOCATION_UPDATE_MIN_INTERVAL_MS,
} from '@yatra/shared';
import type { YatraClientSocket } from '../services/socket';
import { useWakeLock } from './useWakeLock';

export type GeolocationStatus =
  | 'idle'
  | 'acquiring'
  | 'active'
  | 'permission_denied'
  | 'unavailable'
  | 'background_paused';

export function useLocationShare(params: {
  sharingEnabled: boolean;
  socket: YatraClientSocket | null;
  connected: boolean;
}) {
  const { sharingEnabled, socket, connected } = params;
  const [geoStatus, setGeoStatus] = useState<GeolocationStatus>('idle');
  const [lastAccuracy, setLastAccuracy] = useState<number | null>(null);
  const [lastSentAt, setLastSentAt] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const lastSentRef = useRef<{ lat: number; lng: number; time: number } | null>(null);
  const { supported: wakeLockSupported, held: wakeLockHeld } = useWakeLock(sharingEnabled);

  useEffect(() => {
    if (!sharingEnabled) {
      setGeoStatus('idle');
      setErrorMsg(null);
      lastSentRef.current = null;
      return;
    }

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGeoStatus('unavailable');
      setErrorMsg('Geolocation is not supported in this browser.');
      return;
    }

    setGeoStatus('acquiring');
    setErrorMsg(null);

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        const { latitude: lat, longitude: lng, accuracy, heading, speed } = pos.coords;
        setLastAccuracy(Math.round(accuracy));
        setGeoStatus(document.visibilityState === 'hidden' ? 'background_paused' : 'active');
        setErrorMsg(null);

        if (!socket || !connected) return;

        const prev = lastSentRef.current;
        if (prev) {
          const elapsed = now - prev.time;
          if (elapsed < LOCATION_UPDATE_MIN_INTERVAL_MS) return;
          const moved = haversineMeters(prev.lat, prev.lng, lat, lng);
          if (moved < LOCATION_MOVE_THRESHOLD_METERS && elapsed < LOCATION_PERIODIC_UPDATE_MS) {
            return;
          }
        }

        lastSentRef.current = { lat, lng, time: now };
        setLastSentAt(now);
        socket.emit('loc:update', {
          lat,
          lng,
          accuracy,
          clientTimestamp: pos.timestamp || now,
          heading: heading !== null && Number.isFinite(heading) ? heading : null,
          speed: speed !== null && Number.isFinite(speed) ? speed : null,
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGeoStatus('permission_denied');
          setErrorMsg(
            'Location permission was denied. Allow location access in your browser site settings to share.',
          );
        } else {
          setGeoStatus('unavailable');
          setErrorMsg('Unable to obtain GPS signal right now. Keep the screen open outdoors.');
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 5000,
        timeout: 20_000,
      },
    );

    const onVisibility = () => {
      if (!sharingEnabled) return;
      if (document.visibilityState === 'hidden') {
        setGeoStatus('background_paused');
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      navigator.geolocation.clearWatch(watchId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [sharingEnabled, socket, connected]);

  return {
    geoStatus,
    lastAccuracy,
    lastSentAt,
    errorMsg,
    wakeLockSupported,
    wakeLockHeld,
  };
}
