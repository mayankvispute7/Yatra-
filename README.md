# YATRA Together (Phase 1)

YATRA Together is a browser-first, map-centric group travel and hangout coordination platform with two dedicated coordination modes:

1. **Everyone Together (`EVERYONE_TOGETHER`)** — Keep a travelling or hanging-out group connected with live location sharing, freshness indicators, YATRA Radar group-separation alerts, acknowledgements/reasons, recovery notifications, and host announcements.
2. **Find the Best Spot (`FIND_BEST_SPOT`)** — Collect opt-in participant locations from across town, calculate the group's straight-line geometric midpoint (Weiszfeld median), discover nearby venues, and let the host share a selected meeting spot with everyone.

---

## Architecture & Monorepo Structure

```text
Yatra/
├── apps/
│   ├── web/            # React 19, Vite, TypeScript, Tailwind CSS v4, MapLibre GL
│   └── server/         # Node.js 22 LTS, Express 5, Socket.IO 4, Sharp
├── packages/
│   └── shared/         # Shared Zod schemas, Socket.IO contracts, geo & Radar engine
├── docs/
│   ├── architecture/FINAL_ARCHITECTURE.md
│   ├── audits/REUSE_DECISIONS.md
│   └── THIRD_PARTY_NOTICES.md
├── references/         # Local inspection clones (unmodified, gitignored)
├── .env.example
└── render.yaml
```

### Core Capabilities
- **Room Lifecycle & Credentials:** Host creates rooms (`4h`, `12h`, or `24h`, max 50 participants) in either `EVERYONE_TOGETHER` or `FIND_BEST_SPOT` mode. Server issues 128-bit invite tokens, 192-bit participant secrets, and 256-bit host secrets, storing SHA-256 digests and verifying with `timingSafeEqual`.
- **Consent-First Live Location:** Sharing is OFF by default. Server rejects `loc:update` until `share:start` consent is recorded. Stopping sharing (`share:stop`) immediately clears raw coordinates and removes map markers. Freshness states (`LIVE`, `RECENT`, `STALE`, `LOST`) are evaluated server-side.
- **YATRA Radar (`EVERYONE_TOGETHER` mode):** Deterministic single-linkage clustering using accuracy-adjusted effective distance (`max(0, haversine - accuracyA - accuracyB)`), main-group stability window, separation dwell (`60s`), recovery hysteresis (`0.90 × threshold`) + recovery dwell (`30s`), alert acknowledgement, participant reasons, and distinct `UNAVAILABLE` handling on signal loss/disconnect.
- **Midpoint & Venue Discovery:** Cosine-projected Weiszfeld geometric median across fresh sharing participants (straight-line geometric center, not road travel time). Provider-abstracted venue search defaulting to OpenStreetMap Overpass (10-min cache, fallback endpoint, honest `rating: null`, ODbL attribution) plus a policy-gated Google Places adapter (disabled until explicit approval & API key).
- **Map Rendering & Tile Policy:** Uses MapLibre GL (`BSD-3-Clause`) with a dedicated local Web Worker (`/workers/maplibre-gl-worker.mjs`) and **OpenFreeMap Liberty** (`https://tiles.openfreemap.org/styles/liberty`, free, no API key required) plus **Hybrid** / **Satellite** (Esri World Imagery + OpenFreeMap overlays) switcher. Supports optional custom raster override via `VITE_MAP_TILE_URL` and `VITE_MAP_API_KEY`.
- **Profile Photos & Security:** Optional photos validated, resized (`256×256` WebP), EXIF-stripped via Sharp, served only to authenticated room members, and wiped on leave/removal/room end. Helmet CSP, `Referrer-Policy: no-referrer`, exact Socket.IO `allowRequest` origin checks, rate limiting, and secret/coordinate log redaction.

---

## Development Setup

### Prerequisites
- Node.js `>= 22.0.0` (`.nvmrc` pinned to `22.12.0`)
- npm `>= 10`

### Install & Run
```bash
npm install
cp .env.example .env
npm run dev
```
- Web client: `http://localhost:5173` (proxies `/api` and `/socket.io` to port `4000`)
- API & Socket server: `http://localhost:4000` (`GET /api/health`)

### Verification Commands
```bash
npm run lint
npm run typecheck
npm run build
npm test
```

---

## Public Production Deployment

Because Phase 1 stores room state in server memory and uses persistent WebSocket connections (Socket.IO), the backend **must** run on a persistent single-instance Node service (not serverless functions).

### 1. Deploy Backend (`apps/server`) on Render (or Railway / Fly.io)
1. Connect your GitHub repository in Render as a **Web Service** (or use `render.yaml` Blueprint).
2. Set `Build Command`: `npm ci --include=dev && npm run build -w @yatra/shared && npm run build -w @yatra/server`
3. Set `Start Command`: `npm run start -w @yatra/server`
4. Set `Health Check Path`: `/api/health`
5. Select an **always-on plan** (`Starter`, not a free tier that sleeps during live sessions).
6. Configure Backend Environment Variables:
   - `NODE_ENV=production`
   - `TRUST_PROXY=1`
   - `WEB_ORIGIN=https://<your-frontend-domain>` (exact origin, no trailing slash)
   - `PUBLIC_WEB_URL=https://<your-frontend-domain>`
   - `VENUE_PROVIDER=overpass`
   - `GOOGLE_PLACES_POLICY_APPROVED=false`

### 2. Deploy Frontend (`apps/web`) on Cloudflare Pages or Netlify
1. Connect your GitHub repository.
2. Set `Build Command`: `npm ci && npm run build -w @yatra/shared && npm run build -w @yatra/web`
3. Set `Build Output Directory`: `apps/web/dist` (includes `_redirects` for SPA routes `/join/*` and `/room/*`).
4. Configure Frontend Build Environment Variables:
   - `VITE_API_BASE_URL=https://<your-render-backend-domain>`
   - `VITE_PUBLIC_APP_URL=https://<your-frontend-domain>`
   - `VITE_SOCKET_PATH=/socket.io`
   - `VITE_MAP_STYLE_URL=https://tiles.openfreemap.org/styles/liberty`
5. After deploying the frontend, confirm `WEB_ORIGIN` and `PUBLIC_WEB_URL` on the Render backend match the exact `https://` frontend URL, and verify `GET https://<backend>/api/health` returns `200 OK`.

---

## Known Phase 1 Pilot Limitations
- **In-memory room state:** Server restarts or redeployments terminate active rooms; no durable history is stored.
- **Credential storage:** Participant and host credentials live in browser `localStorage`; clearing site data or switching browsers loses reconnect/host recovery for that room.
- **Browser geolocation:** Mobile browsers may throttle or suspend `watchPosition` when locked or backgrounded; Wake Lock is best-effort only.
- **Single-linkage Radar chaining:** Single-linkage clustering can chain distant endpoints through intermediate members.
- **Straight-line midpoint:** Geometric median reflects straight-line geographic proximity, not road travel time.
- **Venue provider terms:** OpenStreetMap Overpass does not provide ratings or photos; Google Places remains disabled by default pending policy signoff (`docs/LICENSE_AUDIT.md`).
