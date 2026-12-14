import { useEffect, useRef, useState } from 'react';
import type { PublicParticipant } from '@yatra/shared';
import { fetchAuthorizedPhotoBlobUrl } from '../services/api';
import type { StoredRoomCredential } from '../services/credentials';

/**
 * Fetches participant profile photos using authenticated headers (never placing
 * secrets in query strings) and caches object URLs by photoUrl cache key.
 */
export function useAuthorizedPhotos(
  cred: StoredRoomCredential | null,
  participants: PublicParticipant[],
): Record<string, string> {
  const [blobUrls, setBlobUrls] = useState<Record<string, string>>({});
  const fetchedKeyRef = useRef<Record<string, string>>({});
  const blobUrlsRef = useRef<Record<string, string>>({});

  useEffect(() => {
    blobUrlsRef.current = blobUrls;
  }, [blobUrls]);

  useEffect(() => {
    if (!cred) return;
    let cancelled = false;

    for (const p of participants) {
      if (!p.photoUrl) {
        if (fetchedKeyRef.current[p.id]) {
          const oldUrl = blobUrlsRef.current[p.id];
          if (oldUrl) URL.revokeObjectURL(oldUrl);
          delete fetchedKeyRef.current[p.id];
          setBlobUrls((prev) => {
            const next = { ...prev };
            delete next[p.id];
            return next;
          });
        }
        continue;
      }

      if (fetchedKeyRef.current[p.id] === p.photoUrl) continue;
      fetchedKeyRef.current[p.id] = p.photoUrl;

      void fetchAuthorizedPhotoBlobUrl(cred, p.photoUrl).then((objUrl) => {
        if (!objUrl) return;
        if (cancelled) {
          URL.revokeObjectURL(objUrl);
          return;
        }
        setBlobUrls((prev) => {
          const prevUrl = prev[p.id];
          if (prevUrl) URL.revokeObjectURL(prevUrl);
          return { ...prev, [p.id]: objUrl };
        });
      });
    }

    return () => {
      cancelled = true;
    };
  }, [cred, participants]);

  useEffect(() => {
    return () => {
      for (const u of Object.values(blobUrlsRef.current)) {
        URL.revokeObjectURL(u);
      }
    };
  }, []);

  return blobUrls;
}
