# LICENSE_AUDIT.md — YATRA Together, Phase 1

Audit date 2026-12-09. **This is an engineering audit, not legal advice.** Items marked **COUNSEL** should be reviewed by a lawyer before a public launch. Evidence tags as in OPEN_SOURCE_AUDIT.md: [V] verified in files, [D] official doc/registry, [R] third-party report, [U] unverified.

## 1. Source repositories

| Repo | Licence evidence | Copyright holder | Can we copy code? | Obligation |
|---|---|---|---|---|
| Converge | `LICENSE` = MIT [V] | © 2026 Naman Devnani | **Yes** | Keep the copyright notice and the MIT permission notice with copies or substantial portions |
| BoundaryIQ | `LICENSE` = MIT [V] | © 2026 aspirehub-app | **Yes** | Same |
| TravelerHub | `LICENSE` = MIT [V] | © 2026 TravelerHub contributors | **Yes**, but we only take concepts and a ~40-line port | Same, if any code is ported |
| LocShare | **No LICENSE file.** README says "MIT"; `server/package.json` says `"license": "ISC"`; client package has no licence field [V] | Not stated | **No** | Absent a licence, default copyright applies. Ambiguity between MIT and ISC and no stated holder. Do not copy |

MIT in one line for engineers: copy freely, including commercially and into closed source, as long as the copyright line and the permission text travel with the code. No UI attribution is required by MIT.

## 2. Dependencies we plan to use

| Package | Version [D] | Licence [D] | Notes |
|---|---|---|---|
| leaflet | 1.9.4 | BSD-2-Clause | Keep the licence text in `THIRD_PARTY_NOTICES.md`. Map UI must show tile/data attribution (below) |
| @turf/distance (+ transitive `@turf/*`) | 7.5.1 | MIT | |
| socket.io, socket.io-client | 4.8.4 | MIT | |
| express | 5.3.0 | MIT | |
| helmet / cors / express-rate-limit | 9.0.0 / 2.8.6 / 8.7.5 | MIT | |
| zod | 4.6.7 | MIT | |
| qrcode.react | 4.2.0 | ISC | |
| sharp | 0.35.6 | Apache-2.0 | Prebuilt binary `@img/sharp-libvips-*` is **LGPL-3.0-or-later** [D]. We run it only on our own server and do not distribute it, so LGPL distribution duties are not triggered [U; COUNSEL if the server code is ever shipped to customers] |
| vite 8.4.2, @vitejs/plugin-react 6.3.1, vitest 5.1.2, tsx 4.23.15 | | MIT | Dev-time |
| typescript | 7.0.2 (npm latest) | Apache-2.0 | Do not major-upgrade mid-project; use the version the scaffold pins |
| tailwindcss | 4.3.5 | MIT | |
| @fontsource-variable/bricolage-grotesque, `.../figtree` | 5.3.1 | OFL-1.1 | Self-hosted via npm; do not rename fonts; do not sell the fonts on their own |
| react, react-dom, react-router | (latest from scaffold) | MIT | Run `npm audit` (Converge's pinned `react-router-dom` is flagged) |

### 2.1 Excluded on licence grounds

| Package | Licence | Why excluded |
|---|---|---|
| **react-leaflet** (any version, 3.x–5.0.0) | **Hippocratic-2.1** [D][V] | Not OSI-approved "ethical source" licence. It requires use consistent with human-rights principles and laws, which it defines to include privacy rights; disputes go to Hague Rules arbitration (if the licensee declines, the licence **ends immediately**); includes an indemnity. A location-sharing product invites argument about exactly that clause. Leaflet's own API is enough for our map |
| Anything GPL/AGPL/SSPL | — | None currently planned. CI blocks them (§5) |

## 3. Data and service terms (these bind us as much as software licences)

### 3.1 Map tiles and base map

| Provider | Terms (as of 2026-12-09) | Decision |
|---|---|---|
| `tile.openstreetmap.org` | OSM tile policy forbids **heavy use** without permission, requires a valid identifying User-Agent/Referer, recommends not hardcoding the URL, forbids bulk downloading >250 tiles at zoom ≥13 for offline use [D via policy text]. No SLA | **Dev and low-volume testing only.** The tile URL must be env-configurable |
| CARTO Basemaps | Free API key required; keyless raster tiles get an "API KEY REQUIRED" watermark. Free tier: **non-commercial up to 5M requests/month; commercial up to 1M/month**; paid plans $500/month (10M) and up. Must show "© OpenStreetMap contributors, © CARTO" [D: carto.com/basemaps/apikey, docs.carto.com FAQ] | **Phase 1 production default** (light "Positron/Voyager" raster style). Register for a key (confirm the exact light-style URL from CARTO's Leaflet sample; the page shows the pattern `https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png?key=KEY`). Estimate: a 50-person hangout loads a few thousand tiles, so ~1M/month ≈ a few hundred hangouts [U: estimate; measure in M10] |
| OpenFreeMap (vector, MapLibre) | Reported free, no key, commercial use allowed, attribution "OpenFreeMap © OpenMapTiles Data from OpenStreetMap" [R] | **Fallback option** if CARTO terms become a problem. Requires `maplibre-gl` (BSD-3-Clause [D]) + `@maplibre/maplibre-gl-leaflet` 0.1.4 (ISC [D]). Not in Phase 1 |

Attribution control must remain visible on the map at all times. Do not hide or restyle it away.

### 3.2 OpenStreetMap data (Overpass)
- ODbL: show "© OpenStreetMap contributors" wherever OSM-derived places are shown. Displaying a list of POIs in an app is a "produced work": attribution only. Caching and recombining query results is fine; if we ever publish a derived *database*, share-alike applies [U: COUNSEL if that happens].
- Public Overpass (`overpass-api.de`): community guideline ≈ **10,000 queries/day and 1 GB/day**, **2 concurrent slots per IP**, automated high-volume use discouraged; identifying User-Agent recommended [R from the Overpass rate-limits file; consistent with OSM policy pages]. We cache per area for 10 minutes and add a fallback endpoint.
- Public Nominatim: max 1 request/s, no client-side autocomplete, identifying User-Agent, cache results [R]. **Phase 1 does not use Nominatim** (no geocoding needed). Converge's Photon geocoder use is not carried over.

### 3.3 Google Places API (New) — the main compliance constraint
Official policy pages [D: developers.google.com/maps/documentation/places/web-service/policies]:

1. **Caching/storage:** you must not pre-fetch, cache or store Places content beyond exceptions; the **`place_id` may be stored indefinitely**. Latitude/longitude may be cached up to 30 days only for services that grant it (the Places API is listed among them in one policy page [D], but treat place names/ratings/photos as **not cacheable**).
2. **Map display:** "Places API results displayed on a map must be shown on a Google Map." If we put Google place pins on a Leaflet/OSM map, that violates the policy. Therefore **Meet shows Google results as cards/list, never as Leaflet markers**, and provides an "Open in Google Maps" link (`googleMapsUri`).
3. **Attribution:** when showing Places data without a Google Map you must show the Google Maps logo/attribution per the style rules, and must retrieve and display attributions for photos (author name/links) and reviews.
4. **Don't mix Google content with other sources** in a way that obscures attribution; keep Google content visually differentiated.
5. Do not use Places lat/lng as input for point-in-polygon analysis (explicit example in the policy).

**COUNSEL / decision gate D-1:** keeping the selected place's name/rating in room memory so every participant sees it is arguably "storage" beyond `place_id`. FINAL_ARCHITECTURE.md §7.4 specifies the compliant design (store only `place_id`; participants fetch details through a server proxy that does not cache). Cost impact is covered there.

### 3.4 Foursquare Places API
- Pricing and limits have been changing: one 2026 snapshot shows Pro endpoints with **500 free calls then $15 per 1,000** (June 2026 update) while older pages say "up to 10,000 free calls"; **Premium** fields (rating, photos, tips) from **$18.75 per 1,000** and a separate photos endpoint [D: foursquare.com/pricing and location.foursquare.com/pricing disagree on free allowances; treat as unsettled].
- Attribution is required (pricing page lists an "Attribution" section) [D].
- FSQ OS Places open dataset is Apache-2.0 but **lacks ratings/photos** (those are Pro/Premium) [R].
- Not in Phase 1. Provider interface keeps it pluggable.

### 3.5 Ola Maps (Krutrim)
Free allowance per API reported at the first 100,000 events/month on the current pricing page [D: maps.olakrutrim.com]; older press says 5M calls. Rating/photo fields and licence for displaying on a non-Ola map are **unverified** [U]. Not in Phase 1.

## 4. Practical rules for the codebase

1. **Attribution header** on every adapted/copied file (keeps MIT happy and tells future maintainers):
   ```ts
   /*
    * Portions adapted from Converge (https://github.com/Naman-Devnani/Converge),
    * commit 6cf85c4, MIT License, Copyright (c) 2026 Naman Devnani.
    * See docs/THIRD_PARTY_NOTICES.md.
    */
   ```
   Same pattern for BoundaryIQ (`© 2026 aspirehub-app`, `e19dfce`) and TravelerHub (`© 2026 TravelerHub contributors`, `fc6bb08`).
2. **`docs/THIRD_PARTY_NOTICES.md`** (created in M1): one section per upstream (name, URL, commit, licence name, full copyright line, full MIT text once) plus the BSD-2 (Leaflet), ISC (qrcode.react), OFL (fonts), Apache-2.0 notices that the dependencies ask to be preserved. Extend whenever a milestone copies or adapts code.
3. **No unreviewed copying.** Prompts name the exact source file and lines; the agent must read the whole source file before adapting it.
4. **Dependency licence gate in CI** (M1): `npx license-checker-rseidelsohn@5 --production --onlyAllow "MIT;ISC;BSD-2-Clause;BSD-3-Clause;Apache-2.0;OFL-1.1;LGPL-3.0-or-later;0BSD;BlueOak-1.0.0;CC0-1.0;Python-2.0"` or an equivalent script. The tool exists on npm as BSD-3-Clause v5.0.1 [D]; Antigravity must confirm its flags with `--help` before wiring it. `Hippocratic-2.1` is deliberately absent from the allow-list.
5. **YATRA's own licence:** undecided. Keep the repo **private** until a licence is chosen. All planned dependencies are compatible with a proprietary or an MIT-style release.

## 5. Personal-data note (COUNSEL)
YATRA processes precise location, names and optional photos of people in India. India's Digital Personal Data Protection Act, 2023 applies to digital personal data; its rules and commencement are being phased in [U: confirm the current status and any consent-notice, children's-data (under-18) and breach-notification duties with counsel before public launch]. Engineering controls already in the design: explicit per-session opt-in, a visible stop control, in-memory only, no persisted history, no location in logs, no analytics SDKs, photo EXIF stripped. Consent/notice copy lives in the PRD; a privacy notice page is a launch task, not a Phase 1 build task. Phase 1 should be limited to adult invitees (state this in the join screen).
