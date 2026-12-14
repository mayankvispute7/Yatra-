# CODE_REUSE_MATRIX.md — YATRA Together, Phase 1

Companion to OPEN_SOURCE_AUDIT.md (evidence) and LICENSE_AUDIT.md (obligations).
All paths are in the repo at the pinned commit. Reference clones go in `/tmp/ref/<name>` (outside the YATRA repo) so nothing is accidentally committed.

```
git clone https://github.com/Naman-Devnani/Converge /tmp/ref/converge && git -C /tmp/ref/converge checkout 6cf85c4
git clone https://github.com/aspirehub-app/boundary-iq /tmp/ref/boundary-iq && git -C /tmp/ref/boundary-iq checkout e19dfce
git clone https://github.com/TravelerHub/TravelHub /tmp/ref/travelhub && git -C /tmp/ref/travelhub checkout fc6bb08
```

**Action legend**

| Action | Meaning |
|---|---|
| **COPY** | Take the file/function nearly verbatim. Add the attribution header (LICENSE_AUDIT.md §4) and an entry in `docs/THIRD_PARTY_NOTICES.md`. Read the whole file first. |
| **ADAPT** | Use as a starting point for a new file; substantial changes expected. Same attribution rule. |
| **REFERENCE** | Read for the idea; write original code. No attribution required, but mention in the PR description. |
| **REJECT** | Do not copy and do not mimic. |

## 1. Answers to the strategy questions

| Question | Answer |
|---|---|
| **A.** Converge as primary foundation? | **No.** See OPEN_SOURCE_AUDIT.md §2.12 (react-leaflet licence, 891-line `Session.tsx`, trust model, dark UI, vulnerable lockfile, broken tile URL). |
| **B.** Clean YATRA codebase reusing selected pieces? | **Yes.** New npm-workspaces monorepo; Converge is the main donor of *patterns and a few small files*. |
| **C.** Complete components reusable? | Very few. `useFocusTrap.ts` (51 lines, verified self-contained), the CI workflow, the Render config, the socket integration-test harness. Everything else is adapted. |
| **D.** Algorithms to adapt? | Marker/circle diffing + icon cache (Converge `MeetMap`), host-reclaim and reconnect ideas (Converge), re-arm hysteresis idea (TravelerHub), Wake Lock + alert feedback (BoundaryIQ), Overpass query shape (TravelerHub). |
| **E.** Build ourselves? | Consent state machine, server-issued tokens and invite lifecycle, Radar (clustering + dwell + hysteresis + accuracy gating), Midpoint (geometric median), place-provider abstraction + diversification, photo pipeline, QR share UI, light premium design system, tether visuals. |
| **F.** Do not copy? | All of LocShare; react-leaflet; Converge lockfile; Converge's client-chosen session IDs, lazy room creation, `clientId` eviction, XFF trust, 30 s deletion; TravelerHub backend, Supabase tables, Mapbox code; BoundaryIQ farm logic and vendored libs. |

## 2. Matrix

### 2.1 From Converge (MIT)

| # | Source (commit `6cf85c4`) | Action | YATRA target | Notes |
|---|---|---|---|---|
| C1 | `client/src/utils/useFocusTrap.ts` (51 lines) | **COPY** | `apps/web/src/lib/useFocusTrap.ts` | Accessible modals (consent, host menus). Self-contained, depends only on React. |
| C2 | `.github/workflows/ci.yml` | **ADAPT** | `.github/workflows/ci.yml` | Keep Node-from-`.nvmrc` + `npm ci`; steps become typecheck, test, build, `npm audit --omit=dev --audit-level=high`, licence check. |
| C3 | `.nvmrc`, `render.yaml` | **ADAPT** | `.nvmrc`, `render.yaml` | Backend only; static site deploys separately. Starter (always-on) plan for pilots. |
| C4 | `server/test/reconnect.test.js` (spawn real server, wait for ping, drive with `socket.io-client`) | **ADAPT** | `apps/server/test/integration/*.test.ts` | Use as the harness template for every realtime acceptance test. |
| C5 | `server/src/index.ts:35–58` helmet CSP block | **ADAPT** | `apps/server/src/config/security.ts` | Update `connect-src` (API + WSS origin), `img-src` (tile host, `blob:`, `data:`, API origin for photos). Drop Photon. |
| C6 | `server/src/index.ts:84–95` `rateOk` token bucket | **ADAPT** | `apps/server/src/util/rateLimit.ts` | Keep for **socket** events. Key on `req.ip`/handshake address with `trust proxy` set, not on raw `X-Forwarded-For`. REST uses `express-rate-limit`. |
| C7 | `server/src/sessions.ts:66–80` cleanup interval pattern | **ADAPT** | `apps/server/src/rooms/lifecycle.ts` | Reap on hard expiry and on idle (no live sockets for 30 min). Use `unref()` on the timer and export a `stop()` for tests. |
| C8 | `server/src/sessions.ts:129–151` clamp logic (capacity 2–50, TTL 1–24 h, NaN guard) | **ADAPT** | `apps/server/src/rooms/store.ts` | Cap = 50. Default TTL 12 h. |
| C9 | `client/src/components/MeetMap.tsx:84–260` imperative marker + accuracy-circle diffing, icon cache, `skipZoom` auto-fit guard | **ADAPT** | `apps/web/src/map/LiveMap.tsx`, `markers.ts` | Replace react-leaflet `MapContainer/TileLayer/useMap` with a plain `L.map` in a `useEffect`. Markers become circular photo/initials DOM nodes. Keep the "don't auto-refit after the user pans" idea. |
| C10 | `client/src/utils/geo.ts:13–27` `formatDistance`, `formatETA` | **ADAPT** | `packages/shared/src/format.ts` | Re-word strings; drop "Arrived!". |
| C11 | `client/src/components/ShareModal.tsx:19–27` clipboard + `navigator.share` flow | **ADAPT** | `apps/web/src/features/host/ShareSheet.tsx` | Add QR (`qrcode.react`), copy feedback, WhatsApp deep link (`https://wa.me/?text=`). |
| C12 | `client/src/utils/sanitize.ts` | **REFERENCE** | — | YATRA builds marker DOM with `textContent`, so no HTML-string escaping is needed. Keep the lesson: never inject names as HTML. |
| C13 | `client/src/components/ConsentModal.tsx` | **REFERENCE** | `apps/web/src/features/consent/*` | Good bullet-style privacy copy. YATRA's consent is a *separate step after joining*, enforced server-side. |
| C14 | `client/src/pages/Session.tsx:426–472` `watchPosition` usage | **REFERENCE** | `apps/web/src/lib/useLocationShare.ts` | Different semantics (start/stop on demand, adaptive send, wake lock, visibility). |
| C15 | `server/src/index.ts:152–288` `join-session` | **REFERENCE** | `apps/server/src/http/join.ts` + `socket/auth.ts` | Join becomes REST + socket auth with server-issued secrets. |
| C16 | `MeetMap.tsx:218–228` centroid with antimeridian-safe mean | **REFERENCE** | — | YATRA uses a local-projection geometric median; antimeridian is irrelevant for India, assert `|lng|<180` only. |
| C17 | `geo.ts:36–52` `makeApproximator` | **REJECT (Phase 1)** | — | Coarsened positions break Radar accuracy gating. Future: "approximate" participants are excluded from Radar and Meet. |
| C18 | `server/src/index.ts:97–102` `clientIpOf` | **REJECT** | — | Forgeable `X-Forwarded-For`. |
| C19 | `sessions.ts:82–109` scrypt password | **REJECT** | — | Not needed; invite token is the secret. |
| C20 | Chat, venue points, history (`localStorage` list), password modal, `Home.tsx` visuals | **REJECT** | — | Out of Phase 1 scope or wrong design. |
| C21 | `package-lock.json`, `client/package.json` deps | **REJECT** | — | Vulnerable lock; react-leaflet. Fresh install. |

### 2.2 From BoundaryIQ (MIT)

| # | Source (commit `e19dfce`) | Action | YATRA target | Notes |
|---|---|---|---|---|
| B1 | `app.js:625–640` `requestWake`/`releaseWake` + `visibilitychange` re-acquire | **ADAPT** | `apps/web/src/lib/useWakeLock.ts` | Typed React hook. Must handle `navigator.wakeLock` being undefined and a release when the tab is hidden. |
| B2 | `app.js:559–597` beep/vibrate cadence | **ADAPT** | `apps/web/src/lib/alertFeedback.ts` | Much gentler: one vibration pattern at raise, one at recovery, repeat at most every 60 s while unacknowledged; audio only after a user gesture, off by default. |
| B3 | `app.js:431` watch options | **REFERENCE** | — | We use `{ enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }` as a starting point, tuned in M10. |
| B4 | `evaluateBorder`, polygon/buffer logic, cadastre, field editor, `vendor/*`, `sw.js` | **REJECT** | — | Farm-specific or vendored. |

### 2.3 From TravelerHub (MIT) — concepts only

| # | Source (commit `fc6bb08`) | Action | YATRA target | Notes |
|---|---|---|---|---|
| T1 | `backend/routers/invites.py:63` `secrets.token_urlsafe(16)` | **REFERENCE** | `apps/server/src/rooms/tokens.ts` | `crypto.randomBytes(16).toString('base64url')` (128-bit). |
| T2 | `frontend/src/components/GroupGeofenceAlert.jsx:71–74` re-arm at 3× radius | **REFERENCE** | `packages/shared/src/radar.ts` | YATRA hysteresis: clear at ≤ 0.9 × threshold, plus dwell time. |
| T3 | `backend/services/discovery_overpass.py:38–58, 163–185, 105, 153` | **ADAPT (port to TS)** | `apps/server/src/places/overpass.ts` | Keep QL shape, identifying `User-Agent`, and `rating: null`. Add timeout, per-room cache, fallback endpoint. |
| T4 | Supabase tables, `GroupLocationSharing.jsx`, Mapbox, FastAPI routers, `anomaly_detection.py`, `poi_ranker.py` | **REJECT** | — | Conflicting backend/DB; persisted locations; irrelevant ML. |

### 2.4 From LocShare

| # | Source | Action |
|---|---|---|
| L1 | Everything | **REJECT** — no licence file, global `io.emit` leak, 5-char `Math.random` IDs, wildcard CORS, no tests. |

### 2.5 npm libraries (use as dependencies, not copied)

| Library | Version [D] | Licence | Use |
|---|---|---|---|
| `leaflet` | 1.9.4 | BSD-2-Clause | Map |
| `@turf/distance` | 7.5.1 | MIT | Haversine, shared package |
| `socket.io` / `socket.io-client` | 4.8.4 | MIT | Realtime |
| `qrcode.react` | 4.2.0 | ISC | QR as SVG, generated in the browser (invite token never leaves the device) |
| `zod` | 4.6.7 | MIT | Shared payload schemas |
| `sharp` | 0.35.6 | Apache-2.0 (+ LGPL-3.0-or-later libvips binary, see LICENSE_AUDIT.md) | Server-side photo re-encode (M5) |
| `express` / `helmet` / `cors` / `express-rate-limit` | 5.3.0 / 9.0.0 / 2.8.6 / 8.7.5 | MIT | HTTP |

## 3. Reuse summary

- Verbatim code: **1 file** (`useFocusTrap.ts`).
- Adapted: ~11 small pieces (CI, Render config, test harness, helmet block, rate bucket, reaper, clamps, marker diffing, formatters, share flow, wake lock, alert feedback, Overpass builder).
- Everything else is original. This is deliberate: the audited code is either too small to matter or encodes a trust model YATRA must not inherit.
