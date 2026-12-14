# OPEN_SOURCE_AUDIT.md — YATRA Together, Phase 1

Audit date: 2026-12-09. Auditor: Claude (research/architecture role).

## 0. Method and evidence legend

Every claim is tagged:

| Tag | Meaning |
|---|---|
| **[V]** | Verified by reading source in a clone or by running code in the audit sandbox |
| **[D]** | Checked against official docs or the npm registry on 2026-12-09 |
| **[R]** | Reported by a third-party page; verify before relying on it |
| **[U]** | Not verified; assumption or inference |

**What was actually done**

- Shallow-cloned all four repositories and read the server, client, config, CI and test files cited below (file:line references are to the pinned commits).
- Ran Converge's server test suite: `npm ci --workspace server && npm test` → **12 tests, 12 pass** [V].
- Ran `npm audit --omit=dev` on Converge's lockfile [V].
- Installed `@turf/distance@7.5.1` and `socket.io@4.8.4` in a scratch directory and read their source for the facts used here [V].
- Wrote a throwaway simulation (scratch dir, not part of the app) to validate the Radar algorithm choice (results in FINAL_ARCHITECTURE.md §6).
- Queried the npm registry for versions and licences, and searched official provider documentation for pricing and policy.

**What was NOT done (be aware)**

- No live browser or phone test. The sandbox network allow-list excludes map-tile hosts, so tile behaviour is from provider documentation, not observation.
- TravelerHub's Python tests were read, not run.
- Leaflet was audited at metadata level (licence, version, how the repos use it), not by reading its internals. Socket.IO and Turf were read only at the points YATRA depends on.
- I did not search GitHub for additional repositories. Nothing beyond the four named repos plus npm libraries is claimed as reusable.

Pinned commits (use these exact hashes when reading or copying):

| Repo | Commit | Date | Licence file |
|---|---|---|---|
| Naman-Devnani/Converge | `6cf85c4` | 2026-06-16 | MIT, © 2026 Naman Devnani [V] |
| manish-mehra/locshare | `5f42f8f` | 2023-10-01 (single commit) | **None** [V] |
| aspirehub-app/boundary-iq | `e19dfce` | 2026-07-09 | MIT, © 2026 aspirehub-app [V] |
| TravelerHub/TravelHub | `fc6bb08` | 2026-05-14 | MIT, © 2026 TravelerHub contributors [V] |

## 1. Summary

| Repo | What it really is | Fit for YATRA | Verdict |
|---|---|---|---|
| **Converge** | Express + Socket.IO (TS) in-memory "meetup session" server; Vite/React/Leaflet client | Closest match: temporary rooms, live map, capacity ≤50, reconnect, tests | **Reference + selective adaptation.** Not a fork base (see §2.12) |
| **LocShare** | 124-line Socket.IO server + small React client, single commit | Concept only | **Do not copy** (no licence, global broadcast bug, weak IDs) |
| **BoundaryIQ** | Single-device offline PWA: "am I inside my farm polygon?" No server | Alert cadence and Wake Lock patterns only | **Adapt two small patterns** |
| **TravelerHub** | Full trip-planning product: FastAPI + Supabase (Postgres) + Mapbox + Capacitor | Concepts (invite token entropy, hysteresis, honest OSM `rating: None`) | **Concepts only; no code merge** (conflicting backend and database) |
| **Leaflet 1.9.4** | Map library, BSD-2-Clause [D] | Core | **Use directly, no React wrapper** |
| **react-leaflet** | Used by Converge and LocShare | — | **Avoid: Hippocratic-2.1 licence** [D][V] |
| **Turf 7.5.1** | Geospatial library, MIT [D] | `@turf/distance` only | **Use one modular package** |
| **Socket.IO 4.8.4** | Realtime transport, MIT [D] | Core | **Use** |

**Key finding across all four:** none implements (a) a server-enforced "sharing" consent gate, (b) group-separation detection, (c) a stale-location policy, (d) profile photos, (e) QR codes, or (f) place discovery. Feature B (Radar), the consent state machine, and Feature C (Meet) are YATRA's own work.

---

## 2. Converge — commit `6cf85c4`

### 2.1 Source inspected
`server/src/{index,sessions,types}.ts` (746 lines), `server/test/*.js`, `client/src/pages/{Home,Session}.tsx`, `components/{MeetMap,ConsentModal,ParticipantList,ShareModal,VenuePicker}.tsx`, `utils/{geo,sanitize,history,useFocusTrap,leaflet-setup}.ts`, `socket.ts`, `render.yaml`, `.github/workflows/ci.yml`, all three `package.json` [V].

### 2.2 Exact files and functions of interest

| Area | Location |
|---|---|
| Session store (`Map<string, Session>`), TTL 2 h default, clamped 1–24 h | `sessions.ts:66, 131–134` |
| Empty-session reaper (10 min after last leaver), 60 s sweep | `sessions.ts:57, 69–76` |
| Capacity default 20, clamped 2–50 | `sessions.ts:145` |
| `addParticipant`, `updateLocation`, `removeParticipant`, `setParticipantOnline` | `sessions.ts:165–242` |
| Host reclaim via stored `hostToken` | `sessions.ts:216`, `index.ts:210–216, 263–264` |
| Reconnect de-dup by client-supplied `clientId` | `index.ts:228–248` |
| Per-IP rate-limit buckets | `index.ts:74–111` |
| `location-update` handler: range check, 2 s throttle, broadcast to room | `index.ts:290–313` (throttle const at `:70`) |
| Offline grace: mark offline, delete participant after 30 s | `index.ts:341–367` (`OFFLINE_GRACE_MS` at `:72`) |
| Helmet CSP, CORS allowlist, 64 kB JSON cap | `index.ts:29–58` |
| Client `watchPosition` (high accuracy, `maximumAge: 4000`, `timeout: 10000`) | `Session.tsx:426–472` |
| Optimistic own-marker render | `Session.tsx:438–470` |
| Imperative Leaflet marker/circle diffing, icon cache | `MeetMap.tsx:84–260` |
| Accuracy circle drawn only when accuracy > 15 m | `MeetMap.tsx:202–210` |
| Centroid with antimeridian-safe longitude mean | `MeetMap.tsx:218–228` |
| Haversine, `formatDistance`, `formatETA` | `utils/geo.ts:1–27` |
| Share via clipboard / `navigator.share` | `ShareModal.tsx:19–27` |
| Focus-trap hook for modals | `utils/useFocusTrap.ts` (51 lines) |

### 2.3 Dependencies [V]
Server: `express ^4.18.2`, `socket.io ^4.7.2`, `helmet ^8.2.0`, `cors`. Client: `react ^18.2`, `react-dom`, **`react-leaflet ^4.2.1`**, `leaflet ^1.9.4`, `react-router-dom ^6.21`, `socket.io-client`, `tailwindcss ^3.3.6`, `vite ^8`, `@fontsource/plus-jakarta-sans`. Root: npm workspaces, `concurrently`, `playwright` (devDependency present; no e2e tests found). Node `^20.19 || >=22.12`.

### 2.4 Architecture
Monorepo, two workspaces. One Node process serves the REST endpoint (`GET /api/sessions/:id`), Socket.IO, and (in production) the built SPA from `client/dist` (`index.ts:463–470`). All state is in process memory. `render.yaml` deploys a single free Render web service. Client is a Vite SPA, **not Next.js**.

### 2.5 Invitation and room logic
- The **client invents the session ID**: `Home.tsx:14–15` takes 12 hex chars of `crypto.randomUUID()` (≈48 bits). Host token is another `crypto.randomUUID()` (`Home.tsx:96`).
- The **server creates a session lazily** when the first `join-session` arrives for an unknown, well-formed ID (`sessions.ts:129–151`, `index.ts:204`). The first joiner with a `config` becomes host (`index.ts:263`).
- Consequence: opening a link whose session no longer exists returns 404, and the client then shows the **"Start your meetup"** flow (`Session.tsx:134–139`, `ConsentModal.tsx` title), silently turning an expired invitee into the host of a new session. YATRA must not copy this.
- Optional scrypt password per session (`sessions.ts:82–109`); constant-time verify. YATRA does not need passwords (invite token is the secret).
- **No QR code**: `grep` for "qr" in client source and `npm ls` show no QR dependency [V].

### 2.6 Real-time location
Single event `location-update` → server validates numeric range (`index.ts:297–299`), throttles to one per 2 s per socket, stores latest fix on the participant, and broadcasts `participant-moved` to the whole room. Snapshot on join includes every participant's last lat/lng (`index.ts:269–283`). Per-update fan-out (no batching).

### 2.7 Consent and permissions
- Consent is a **client-side modal shown before joining** (`ConsentModal.tsx`): display name, an "approximate location" toggle, privacy bullets.
- **The server has no sharing flag.** Any joined socket may send `location-update` at any time and it will be relayed (`index.ts:290–313`). "Stop sharing" = leave the session; there is no "stay in the group but stop sharing".
- Approximate mode (`geo.ts:36–52`): per-session random jitter plus ≈500 m grid snap, done on the client; the server cannot tell.
- Host identity is `socket.id`, re-pointed by `reclaimHost` when the client presents a matching `hostToken` (client-supplied at creation, `index.ts:184, 196–200`).
- `clientId` for reconnect de-dup is client-supplied and unauthenticated: a participant who learns another's `clientId` can evict them (`index.ts:235–247`). Low severity, but YATRA should use server-issued secrets.

### 2.8 Presence
Disconnect → `online:false` broadcast; participant deleted after **30 s** (`index.ts:72, 360–364`). A reconnecting client re-emits `join-session` (`Session.tsx:~195–203`). The client shows an "offline" style (`ParticipantList.tsx:35`). **No freshness concept** (age of last fix), **no stale handling**, and removal after 30 s is too aggressive for Radar, which needs to show "last seen" for a missing person.
- **No `visibilitychange` or Wake Lock handling**: `grep` finds none in `Session.tsx` [V]. On mobile browsers a locked or backgrounded tab typically stops delivering `watchPosition` updates [U: verify on devices in M10]; Converge does not mitigate this.

### 2.9 Geofencing and distance
Haversine in `geo.ts:1–11` (R = 6371 km). The only proximity logic is **arrival detection** at a venue or another person within 80 m (`Session.tsx:18, 376, 401`). **No separation detection of any kind.** The midpoint shown on the map is a plain mean of located participants (`MeetMap.tsx:218–228`), not a geometric median, and it is only displayed when no venues are set.

### 2.10 Tests and security
- Tests: `sessions.test.js` (11 tests: TTL clamp, capacity, host token, reconnect lookup, venue validation, scrypt) and `reconnect.test.js` (spawns the real server, drives it with `socket.io-client`: host reclaim + clientId de-dup) [V]. All pass. The integration-test harness is a good template.
- CI: lint, typecheck, build, test (`.github/workflows/ci.yml`) [V].
- **`npm audit --omit=dev` on the committed lockfile: 10 vulnerabilities (1 critical, 7 high, 2 moderate)** [V, 2026-12-09], all transitive or `react-router-dom`: `proxy-addr` (critical, IP spoofing), `engine.io`, `socket.io-parser`, `ws`, `body-parser`, `react-router`. A fresh install at current versions will differ, but **never copy Converge's lockfile**.
- `clientIpOf` trusts the first `X-Forwarded-For` value (`index.ts:97–102`), which a client can forge to evade per-IP rate limits; use `app.set('trust proxy', N)` + `req.ip`.
- Positives worth keeping: validated session-ID regex, JSON body cap, helmet with explicit CSP, CORS allowlist (prod), HTML-escaping for marker labels (`sanitize.ts`), validated colour hex.
- Map tiles: `MeetMap.tsx:337` hardcodes `https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png` with **no API key**. CARTO's FAQ states keyless raster requests are served with an "API KEY REQUIRED" watermark and requires a free key [D]; a third-party project reports the change took effect in late Aug 2026 [R]. Not observed by me (no tile access). Treat Converge's map as broken until a key is added.

### 2.11 Licence
MIT, © 2026 Naman Devnani. Obligation: keep the copyright and permission notice in copies or substantial portions. See LICENSE_AUDIT.md.

### 2.12 Verdict on "Should Converge be the primary foundation?"
**No — not as a fork.** Reasons, all verified above:
1. The client depends on **react-leaflet (Hippocratic-2.1)**; porting out of it means rewriting the map layer anyway (and `MeetMap.tsx` is already mostly imperative Leaflet).
2. `Session.tsx` is an **891-line component** mixing socket, geolocation, chat, venues, host UI, countdown. Reusing it costs more tokens than rewriting.
3. The **server's trust model** (client-chosen IDs, lazy room creation, no sharing gate, 30 s deletion, forgeable XFF) must change in nearly every handler.
4. The visual design is **dark glass**; YATRA requires light/premium.
5. Chat, venue points, password rooms are features YATRA does not want in Phase 1.
6. The lockfile is vulnerable and the CARTO tile URL is broken.

What *is* worth taking is small and specific; see CODE_REUSE_MATRIX.md.

---

## 3. LocShare — commit `5f42f8f`

### 3.1–3.2 Source and functions [V]
`server/src/index.ts` (123 lines, read in full), `client/src/pages/{Home,Location}.tsx`, `components/Elements/Map/index.tsx`, `context/socket.tsx`.

### 3.3 Dependencies
Server: `express ^4.18.2`, `socket.io ^4.7.2`, `cors`, `dotenv`. Client: React 18, `react-leaflet ^4.2.1`, `react-toastify`, `react-icons`, Tailwind, Vite 4.

### 3.4–3.6 Architecture, rooms, real-time
- Room creation: `Math.random().toString(36).substring(2, 7)` — **5 characters, non-cryptographic** (`index.ts:40`). Room existence = `io.sockets.adapter.rooms.has(id)` (`:55`).
- **Critical bug:** `socket.on('updateLocation', (data) => io.emit('updateLocationResponse', data))` (`:84–86`) broadcasts every location update to **every connected socket on the server, across all rooms**. This is a privacy failure by design.
- CORS `*` for Express and Socket.IO (`:11, 25`). No input validation. No rate limiting.
- Creator-only model: if the creator disconnects, the room is destroyed (`:94–105`). No reconnection, no participant identity (uses `socket.id`).

### 3.7–3.9 Consent, presence, geofence
Browser geolocation prompt only (`Home.tsx:35`). Presence = a count and join/leave toasts to the creator. No distance logic.

### 3.10 Tests and security
No tests. No security controls. Tiles hit `tile.openstreetmap.org` directly (`Map/index.tsx:47`), which the OSM tile policy restricts for heavy use [D].

### 3.11 Licence
**No LICENSE file** in the repository root [V]. README says "MIT"; `server/package.json` says `"license": "ISC"` [V]; no copyright holder statement. Legally ambiguous → treat as all rights reserved.

### 3.12 Verdict
**Do not copy any code.** Useful as a negative checklist: never broadcast globally, never use `Math.random` for identifiers, never let the creator's socket be the room's lifetime.

---

## 4. BoundaryIQ — commit `e19dfce`

### 4.1–4.2 Source and functions [V]
`app.js` (834 lines), `sw.js`, `index.html`, `docs/adr/*` (10 ADRs), `vendor/{leaflet.js, turf.min.js}`.
- Geofence: `evaluateBorder()` `app.js:505–545` uses `turf.booleanPointInPolygon` and `turf.pointToLineDistance` against a **single user-drawn polygon**.
- Alerts: `handleAlerts` / `fireAlert` `:574–597` (state-change driven repeating beep + vibration; 900 ms danger cadence, 2400 ms warn cadence).
- Position pipeline: `ensureWatch` `:428–433` (`enableHighAccuracy: true, maximumAge: 1000, timeout: 15000`), `pushPosition` `:457–467`.
- Wake Lock: `requestWake` / `releaseWake` and a `visibilitychange` re-acquire handler `:625–640`.

### 4.3–4.5 Architecture
No backend, no build step: static PWA with `localStorage` state (`docs/adr/0002`, `0005`). Leaflet 1.9.4 and a Turf build are vendored in `vendor/`. No rooms, no invitations, no multi-user concept.

### 4.6–4.8 Real-time, consent, presence
Single-device only. Consent is the browser permission prompt. No presence.

### 4.9 Geofencing and distance
Point-in-polygon and point-to-line distance for a **fixed boundary**. Positions carry `acc` but `evaluateBorder` **ignores accuracy and applies no hysteresis or dwell time** [V] (lines 505–545 use only lat/lng). Haversine helper at `:656`. Not applicable to moving-group separation.

### 4.10 Tests and security
No test files [V]. No server, so a small attack surface; service worker present.

### 4.11 Licence
MIT, © 2026 aspirehub-app [V]. README states Leaflet (BSD-2) and Turf (MIT) are bundled locally.

### 4.12 Worth reusing
Only two patterns: Wake Lock + visibilitychange re-acquire, and the vibration/beep alert feedback (with a gentler cadence for YATRA). Everything else is farm-specific.

---

## 5. TravelerHub — commit `fc6bb08`

### 5.1–5.3 Source and dependencies [V]
Backend: Python FastAPI, Supabase client, scikit-learn, Anthropic and Gemini SDKs (see `backend/requirements.txt`). Frontend: Vite/React, `mapbox-gl`, `@supabase/supabase-js`, Capacitor plugins, `tweetnacl` chat. Persistent Postgres via Supabase. This is a different product class (trip planner, expenses, bookings).

### 5.4–5.5 Invitation logic
`backend/routers/invites.py`: `secrets.token_urlsafe(16)` (**128-bit**, `:63`), 7-day expiry, preview endpoint without auth, **join requires an authenticated account** (`:155`), `use_count` increment, DB table with `token UNIQUE`. The entropy choice is right; the auth+DB model is not what YATRA wants.

### 5.6 Real-time location
`frontend/src/components/GroupLocationSharing.jsx` (316 lines): Supabase Realtime channel `member_positions:trip:<id>` with a 30 s polling fallback (`:77–108`). Positions are rows in Postgres, i.e. **persisted location data**, which YATRA forbids in Phase 1.

### 5.7–5.8 Consent, presence
Account-based membership; no explicit per-session location consent gate found in the files read [U: not exhaustively searched].

### 5.9 Geofencing and distance
`GroupGeofenceAlert.jsx`: **arrival** within 250 m of a route waypoint (`:20`), fires once per `user:waypoint` key, **re-arms when the member is >3× radius away** (`:71–74`) — a simple hysteresis idea. Haversine duplicated in the component (`:23–33`) and in `utils/haversine.js`. Not separation.
`backend/services/anomaly_detection.py` is **expense** anomaly detection (IsolationForest), unrelated. `poi_ranker.py` needs group voting history (cosine nearest neighbours), unusable without history.

### 5.10 Tests and security
Pytest suites exist (anomaly, auth utils, booking parsers, itinerary, trip access, etc.) and three GitHub workflows (test, security, deploy) [V; not run]. `SECURITY.md` present.

### 5.11 Licence
MIT, © 2026 TravelerHub contributors [V].

### 5.12 Worth reusing (concepts, not code)
1. 128-bit URL-safe invite tokens (`invites.py:63`) → reimplement with Node `crypto.randomBytes(16).toString('base64url')`.
2. Re-arm/hysteresis idea (`GroupGeofenceAlert.jsx:71–74`).
3. `services/discovery_overpass.py:38–58` Overpass QL builder (`node/way/relation … (around:R,lat,lng)` + `out center N`), the identifying `User-Agent` (`:163–185`), and the **honest `rating: None`** for OSM results (`:105, 153`). Port to TypeScript (~40 lines).

---

## 6. Libraries

### Leaflet 1.9.4 — BSD-2-Clause [D]
Latest on npm is still 1.9.4. Both Converge and BoundaryIQ use it. YATRA uses it **directly** (imperative API, `L.divIcon` with DOM nodes for photo markers).

### react-leaflet — Hippocratic-2.1 [D][V]
Latest 5.0.0 and the 4.2.1 that Converge pins are both `Hippocratic-2.1` (`npm view`, and `"license": "Hippocratic-2.1"` in Converge's lockfile). I read the 5.0.0 `LICENSE.md`: it is an "ethical source" licence that requires use consistent with human-rights principles and laws (explicitly including privacy rights), disputes under Hague Rules arbitration (the licensee may decline, in which case the licence **ends immediately**), plus an indemnity. It is **not OSI-approved**. A location-tracking product is exactly where its privacy-rights clause would be argued. **Do not depend on react-leaflet.**

### Turf 7.5.1 — MIT [D]
`@turf/distance` source read in full: standard haversine with Earth radius `6371008.8 m` [V]. My scratch haversine matched it to the centimetre on a 8,047.97 m test pair [V]. YATRA depends on `@turf/distance` only (not the `@turf/turf` bundle). Turf provides no geometric-median function; Midpoint is our own Weiszfeld implementation.

### Socket.IO 4.8.4 — MIT [D]
From installed source [V]: `pingInterval 25000 ms`, `pingTimeout 20000 ms` (a dead client is noticed after up to ~45 s), `maxHttpBufferSize 1e6` (1 MB — do **not** send photos over the socket), and an opt-in `connectionStateRecovery` option exists (`socket.io/dist/index.js:125`). YATRA will not rely on it; it implements its own resume with a server-issued participant secret.

---

## 7. Findings that change the plan

1. **react-leaflet's licence** removes the most obvious "reuse the Converge client" shortcut.
2. **Converge's map tiles** (keyless CARTO) are very likely broken today.
3. **No repo gates location relay on explicit server-side consent**, and LocShare leaks globally. YATRA's consent model is new work.
4. **Converge deletes offline participants after 30 s** and has no stale-location semantics; Radar needs the opposite (retain, label stale, never raise separation from stale data).
5. **Browser background throttling** is unaddressed everywhere except BoundaryIQ's Wake Lock. Phase 1 must tell users to keep the screen on and must treat "no updates" as *lost contact*, not *separated*.

## 8. Open items needing a human or device check

| # | Item | Where it is resolved |
|---|---|---|
| O-1 | Does a locked/backgrounded Android Chrome / iOS Safari tab keep delivering `watchPosition`? Does Wake Lock hold in both? | M10 device test |
| O-2 | Is the CARTO keyless watermark real for our chosen style URL? Obtain a free key and confirm the light style's URL pattern from CARTO's samples | M3 |
| O-3 | Does your Google billing account get **India pricing** (INR billing)? | Before M9 |
| O-4 | Google ToS question on holding place details in room state (see FINAL_ARCHITECTURE.md §7.4) | Counsel / pre-launch |
| O-5 | Foursquare India coverage and rating/photo density; Ola Maps rating/photo availability | Optional spike after M9 |
| O-6 | LocShare author licence clarification (only if anyone wants it reused; not needed) | — |
