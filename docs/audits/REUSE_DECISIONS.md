# Reuse & Provenance Decisions — YATRA Together

| Reference Repo | Commit | License | Source File(s) | Category | YATRA Target | Notes |
|---|---|---|---|---|---|---|
| Converge | `6cf85c4` | MIT | `client/src/utils/useFocusTrap.ts` | DIRECT REUSE | `apps/web/src/hooks/useFocusTrap.ts` | Self-contained accessible modal focus trap |
| Converge | `6cf85c4` | MIT | `client/src/components/MeetMap.tsx` | ADAPT AND INTEGRATE | `apps/web/src/map/LiveMap.tsx` | Kept marker/circle diffing & `skipZoomRef`; replaced `react-leaflet` with direct `L.map` |
| Converge | `6cf85c4` | MIT | `client/src/components/ShareModal.tsx` | ADAPT AND INTEGRATE | `apps/web/src/features/rooms/ShareSheet.tsx` | Added local SVG QR (`qrcode.react`) & WhatsApp link |
| Converge | `6cf85c4` | MIT | `client/src/utils/geo.ts` | ADAPT AND INTEGRATE | `packages/shared/src/geo/index.ts` | Adapted distance/ETA formatters; dropped `makeApproximator` |
| Converge | `6cf85c4` | MIT | `server/src/index.ts`, `sessions.ts` | ADAPT AND INTEGRATE | `apps/server/src/security/*`, `rooms/store.ts`, `jobs/lifecycle.ts` | Adapted Helmet CSP, socket rate bucket, clamps, reaper; replaced trust model |
| Converge | `6cf85c4` | MIT | `server/test/reconnect.test.js` | ADAPT AND INTEGRATE | `apps/server/test/integration.test.ts` | Integration test harness pattern |
| Converge | `6cf85c4` | MIT | `react-leaflet`, `package-lock.json`, `clientId` eviction, lazy rooms | DO NOT USE | — | Hippocratic-2.1 license on `react-leaflet`; insecure trust model |
| LocShare | `5f42f8f` | Missing/Ambiguous | All files | DO NOT USE | — | No root `LICENSE`, global `io.emit` leak, weak `Math.random` IDs |
| BoundaryIQ | `e19dfce` | MIT | `app.js:625-640`, `app.js:559-597` | ADAPT AND INTEGRATE | `apps/web/src/hooks/useWakeLock.ts`, `alertFeedback.ts` | Typed React Wake Lock hook + gentler alert feedback |
| BoundaryIQ | `e19dfce` | MIT | `evaluateBorder`, `vendor/*`, `sw.js` | DO NOT USE | — | Single-device farm polygon logic unsuitable for group separation |
| TravelerHub | `fc6bb08` | MIT | `backend/services/discovery_overpass.py` | ADAPT AND INTEGRATE | `apps/server/src/providers/overpass.ts` | Ported Overpass QL builder, `User-Agent`, honest `rating: null` |
| TravelerHub | `fc6bb08` | MIT | `Supabase`, `FastAPI`, `Mapbox`, `anomaly_detection.py` | DO NOT USE | — | Conflicting backend/DB & persistent location trail |
| YATRA Original | — | — | Auth digests, consent gate, Radar engine, Geometric Median, Photo pipeline | BUILD INDEPENDENTLY | `packages/shared`, `apps/server`, `apps/web` | Core YATRA security, privacy, and geospatial intelligence |
