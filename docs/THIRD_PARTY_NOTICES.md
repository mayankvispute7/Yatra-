# Third-Party Notices & Attribution — YATRA Together

This document lists open-source code adapted or referenced and key runtime libraries used by YATRA Together.

---

## 1. Adapted / Copied Open-Source Code

### Converge
- **Repository:** https://github.com/Naman-Devnani/Converge
- **Pinned Commit:** `6cf85c4`
- **License:** MIT License
- **Copyright:** Copyright (c) 2026 Naman Devnani
- **Portions used:**
  - `client/src/utils/useFocusTrap.ts` -> `apps/web/src/hooks/useFocusTrap.ts` (copied with attribution header)
  - `client/src/components/MeetMap.tsx` -> `apps/web/src/map/LiveMap.tsx` (imperative marker/circle diffing, icon cache, and `skipZoomRef` auto-fit guard adapted without `react-leaflet`)
  - `client/src/components/ShareModal.tsx` -> `apps/web/src/features/rooms/ShareSheet.tsx` (clipboard & Web Share API flow adapted with local SVG QR generation)
  - `client/src/utils/geo.ts` -> `packages/shared/src/geo/index.ts` (`formatDistance`, `formatEta` adapted)
  - `server/src/index.ts` -> `apps/server/src/security/headers.ts`, `apps/server/src/security/rateLimit.ts` (Helmet CSP pattern and socket token-bucket rate limiter adapted)
  - `server/src/sessions.ts` -> `apps/server/src/rooms/store.ts`, `apps/server/src/jobs/lifecycle.ts` (TTL/capacity clamp and reaper interval pattern adapted)
  - `server/test/reconnect.test.js` -> `apps/server/test/integration.test.ts` (integration test harness pattern)
  - `.github/workflows/ci.yml`, `render.yaml`, `.nvmrc` -> adapted for YATRA monorepo

### BoundaryIQ
- **Repository:** https://github.com/aspirehub-app/boundary-iq
- **Pinned Commit:** `e19dfce`
- **License:** MIT License
- **Copyright:** Copyright (c) 2026 aspirehub-app
- **Portions used:**
  - `app.js:625-640` -> `apps/web/src/hooks/useWakeLock.ts` (Wake Lock + `visibilitychange` re-acquire pattern)
  - `app.js:559-597` -> `apps/web/src/hooks/alertFeedback.ts` (Web Audio + Vibration alert feedback pattern, tuned with gentler YATRA cadence)

### TravelerHub
- **Repository:** https://github.com/TravelerHub/TravelHub
- **Pinned Commit:** `fc6bb08`
- **License:** MIT License
- **Copyright:** Copyright (c) 2026 TravelerHub contributors
- **Portions used:**
  - `backend/services/discovery_overpass.py` -> `apps/server/src/providers/overpass.ts` (Overpass QL builder, identifying `User-Agent`, honest `rating: null` for OSM results, ported to TypeScript)
  - `backend/routers/invites.py` -> 128-bit URL-safe invite token entropy concept
  - `frontend/src/components/GroupGeofenceAlert.jsx` -> hysteresis re-arm concept

```text
MIT License

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## 2. Key Runtime Dependencies

- **maplibre-gl** — BSD-3-Clause License
- **@turf/distance** — MIT License
- **Socket.IO / socket.io-client** — MIT License
- **Express / Helmet / CORS / express-rate-limit / Multer** — MIT License
- **Zod** — MIT License
- **qrcode.react / lucide-react** — ISC License
- **Sharp** — Apache-2.0 License (uses prebuilt libvips binaries licensed under LGPL-3.0-or-later)
- **@fontsource-variable/bricolage-grotesque & @fontsource-variable/figtree** — SIL Open Font License 1.1 (OFL-1.1)

---

## 3. Data & Map Attribution

- **OpenStreetMap / Overpass POI data:** © OpenStreetMap contributors (ODbL)
- **Map tiles:** OpenFreeMap Liberty vector style (`OpenFreeMap © OpenMapTiles · Data from OpenStreetMap contributors`) and Esri World Imagery (`Imagery © Esri, Maxar, Earthstar Geographics, and the GIS User Community`).
