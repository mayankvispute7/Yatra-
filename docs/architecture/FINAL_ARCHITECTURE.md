# YATRA Together --- Final Architecture

**Document status:** Proposed implementation baseline --- human approval
required\
**Version:** 1.0\
**Date:** 10 December 2026\
**Product:** YATRA\
**Phase:** YATRA Together --- Phase 1

> **Authority:** This document is the proposed technical baseline for
> YATRA Together. Antigravity must follow it, identify conflicts, and
> request approval before changing architectural decisions. It must not
> silently remove required features or invent audit findings.

------------------------------------------------------------------------

## 1. Purpose

YATRA is a group travel and hangout coordination product. The first
release is **YATRA Together**, which helps a host coordinate a group
through an invitation link, consent-based live location sharing,
group-separation alerts, midpoint calculation, and nearby hangout
discovery.

This document defines the product scope, architecture, security and
privacy rules, implementation boundaries, testing strategy, and delivery
milestones.

The project will use selected open-source code as reference material. It
will **not** blindly fork or merge complete applications. YATRA will
have its own codebase and Git repository.

### 1.1 Product principles

1.  Build a useful, reliable group-coordination product before adding
    unrelated travel features.
2.  Location sharing is always explicit, visible, and revocable by the
    participant.
3.  The server is authoritative for membership, permissions, consent,
    Radar decisions, and room lifecycle.
4.  Show location freshness honestly. Never present stale coordinates as
    live.
5.  Prefer simple, testable components over unnecessary infrastructure.
6.  Reuse small, verified, license-compatible code units where doing so
    is safer than rewriting them.
7.  Never claim that browser location tracking is guaranteed when a tab
    is suspended, closed, or the device restricts background activity.

------------------------------------------------------------------------

## 2. Phase 1 scope

### 2.1 Required capabilities

Phase 1 includes all of the following:

-   A host can create a hangout/trip room.
-   The host receives a shareable invitation URL and QR code.
-   Participants can preview and join through a mobile browser without
    installing an app.
-   Participants choose whether to share their location and can stop
    sharing at any time.
-   The shared map shows consenting participants, their names, optional
    profile photos, and location freshness.
-   The host can see the participant list and manage the room.
-   The host can configure a Radar separation threshold, initially 4 km
    or 5 km.
-   Radar detects participants or clusters that remain separated from
    the main group.
-   Participants can acknowledge an alert and optionally provide a
    reason.
-   Radar can notify participants and the host when separation is
    resolved.
-   The product calculates a group midpoint.
-   Participants can discover nearby hangout venues with genuine
    provider-sourced photos and ratings where permitted.
-   The host can select/share a meeting venue.
-   The product supports room announcements and in-app notifications.
-   The room has explicit expiry, removal, and end-of-room behavior.

### 2.2 Not included in Phase 1

Unless separately approved, do not implement:

-   Native iOS or Android applications.
-   Guaranteed background location tracking.
-   Turn-by-turn navigation or road-network ETA.
-   Booking, payment, or ticketing.
-   Public social profiles or public location discovery.
-   Long-term location history or route playback.
-   AI itinerary generation.
-   Complex multi-service or microservice infrastructure.
-   Persistent analytics of participant movement.

These are possible future directions, not reasons to complicate Phase 1.

### 2.3 User roles

**Host** - Creates and ends a room. - Manages the invitation link. -
Sees room participants and their permitted statuses. - Configures Radar
threshold. - Removes participants. - Sends announcements. - Searches for
and selects a meeting venue.

**Participant** - Joins using an invitation. - Chooses a display name
and optional photo. - Independently consents to location sharing. - Can
pause or stop location sharing. - Can acknowledge Radar alerts and
provide a reason. - Can leave the room.

**Important:** Host status never gives the host permission to force
another participant to share location.

------------------------------------------------------------------------

## 3. Proposed technology stack

  -----------------------------------------------------------------------
  Layer                   Technology              Responsibility
  ----------------------- ----------------------- -----------------------
  Web client              React + Vite +          Mobile-first browser
                          TypeScript              application

  Styling                 Tailwind CSS            Responsive interface
                                                  and design tokens

  Map                     Leaflet                 Interactive map and
                                                  participant markers

  API server              Node.js 22 LTS +        REST API and room
                          Express 5               lifecycle

  Real-time               Socket.IO 4.x           Live room events and
                                                  location updates

  Shared contracts        TypeScript + Zod        Event schemas, API
                                                  validation, shared
                                                  types

  Geospatial calculations Pure TypeScript         Distance, clustering,
                          functions               midpoint and geofence
                                                  calculations

  Image processing        Sharp                   Server-side image
                                                  re-encoding and
                                                  metadata removal

  Testing                 Vitest + integration    Unit, API, socket and
                          test tooling            algorithm tests

  Package management      npm workspaces          Monorepo dependencies

  Initial runtime state   In-memory room store    Short-lived pilot room
                                                  state

  Hosting                 Static web host +       Web delivery and
                          persistent Node service real-time backend
  -----------------------------------------------------------------------

### 3.1 Architectural choices

-   Use a **Vite React SPA**, not Next.js, for this browser-first Phase
    1.
-   Use one Node.js application with Express and Socket.IO.
-   Use npm workspaces to share types and validation between client and
    server.
-   Use Leaflet for map rendering. Verify the license of every mapping
    plugin before adding it.
-   Do not introduce Redis, Kafka, Kubernetes, or microservices without
    a demonstrated requirement.
-   Keep provider integrations behind interfaces so a provider can be
    replaced without rewriting product logic.

### 3.2 Runtime and version policy

Use supported, mutually compatible stable versions at implementation
time. Pin dependencies in the lockfile. Do not use floating versions for
production dependencies. Record the Node.js version in `.nvmrc` or the
project's equivalent and in `package.json` engines.

------------------------------------------------------------------------

## 4. Monorepo structure

The intended structure is:

``` text
YATRA/
├── apps/
│   ├── web/
│   │   ├── src/
│   │   │   ├── app/
│   │   │   ├── components/
│   │   │   ├── features/
│   │   │   │   ├── rooms/
│   │   │   │   ├── participants/
│   │   │   │   ├── location/
│   │   │   │   ├── radar/
│   │   │   │   ├── midpoint/
│   │   │   │   └── venues/
│   │   │   ├── map/
│   │   │   ├── hooks/
│   │   │   ├── services/
│   │   │   └── styles/
│   │   └── package.json
│   │
│   └── server/
│       ├── src/
│       │   ├── api/
│       │   ├── auth/
│       │   ├── rooms/
│       │   ├── participants/
│       │   ├── location/
│       │   ├── radar/
│       │   ├── midpoint/
│       │   ├── venues/
│       │   ├── providers/
│       │   ├── sockets/
│       │   ├── security/
│       │   └── jobs/
│       └── package.json
│
├── packages/
│   └── shared/
│       ├── src/
│       │   ├── contracts/
│       │   ├── schemas/
│       │   ├── types/
│       │   ├── geo/
│       │   └── constants/
│       └── package.json
│
├── docs/
│   ├── audits/
│   ├── architecture/
│   │   └── FINAL_ARCHITECTURE.md
│   └── decisions/
│
├── references/
│   ├── Converge/
│   ├── TravelHub/
│   ├── locshare/
│   └── boundary-iq/
│
├── .env.example
├── .gitignore
├── package.json
├── package-lock.json
└── README.md
```

The `references/` directory is for inspection only. Do not import a
reference repository as a runtime dependency or modify its original
source tree. If code is approved for reuse, copy only the selected files
into the appropriate YATRA package and record provenance.

------------------------------------------------------------------------

## 5. High-level system architecture

``` text
Mobile/Desktop Browser
  |
  | HTTPS REST + authenticated Socket.IO
  v
YATRA Node.js Server
  |
  +-- Authentication and authorization
  +-- Room and participant lifecycle
  +-- Consent and location handling
  +-- Radar engine
  +-- Midpoint engine
  +-- Venue provider adapter
  +-- Image processing
  |
  +-- In-memory room state (initial pilot)
  |
  +-- External venue provider (subject to policy approval)
```

### 5.1 Server-authoritative behavior

The client may display UI state, but it must not decide:

-   Whether a user is the host.
-   Whether a participant has consented.
-   Whether a participant is authorized to remove another participant.
-   Whether a Radar alert should be created or recovered.
-   Whether a room has expired or ended.
-   Whether an invitation token is valid.

The server validates every request and socket event, derives the
authenticated identity and role, and applies authorization rules before
changing state.

### 5.2 Deployment shape

-   Serve the web app as static assets through a static host/CDN.
-   Run the Node.js server as a persistent web service that supports
    WebSockets.
-   Configure the web app's API and Socket.IO origin through environment
    variables.
-   Use HTTPS in deployed environments.
-   Do not rely on a free hosting tier that sleeps if the product is
    expected to provide continuous real-time coordination.
-   Initial deployment is a **single server instance** because room
    state is in memory.

------------------------------------------------------------------------

## 6. Room lifecycle and temporary state

### 6.1 Initial pilot limits

Proposed initial limits, subject to load testing:

-   Maximum participants: 50 per room, including the host.
-   Default room lifetime: 12 hours.
-   Host may choose from 4, 12, or 24 hours.
-   Room becomes eligible for idle cleanup after 30 minutes with no
    connected sockets.
-   A disconnected participant may reconnect for up to 5 minutes.
-   One active socket per participant identity.

These are configurable server-side limits, not client-controlled values.

### 6.2 In-memory storage decision

For the first controlled pilot, room state may live in server memory.
This avoids adding a database before persistent history or
multi-instance operation is needed.

Consequences must be clearly communicated:

-   A server restart ends active rooms.
-   A deployment may interrupt sessions.
-   Rooms are not durable.
-   A single instance is required.
-   No historical location trail is available.

Do not describe in-memory state as "no storage." It is temporary
server-side processing/storage.

### 6.3 State retention and deletion

The server stores only the latest accepted location fix for a
participant, not a continuous location history.

Required lifecycle:

  -----------------------------------------------------------------------
  Event                               Required behavior
  ----------------------------------- -----------------------------------
  Sharing starts                      Store latest accepted fix and make
                                      it visible to authorized room
                                      members

  Sharing continues                   Replace the previous fix with the
                                      latest accepted fix

  Browser disconnects                 Mark participant reconnecting; show
                                      last-seen/freshness state, not live

  Location becomes stale/lost         Stop presenting it as live; apply
                                      the defined retention policy

  Participant stops sharing           Immediately clear their raw
                                      coordinate and remove their live
                                      map marker

  Participant leaves/is removed       Clear their coordinate and photo
                                      data from room state

  Room ends/expires                   Wipe room state, credentials and
                                      temporary media buffers

  Server restarts                     All in-memory room state is lost
  -----------------------------------------------------------------------

When a participant is separated and then disconnects, the server may
retain the minimum alert metadata needed to explain the alert state, but
it must not retain their raw coordinate after the applicable deletion
event.

The exact retention of alert metadata must be documented and minimized.
Do not retain location-derived information indefinitely.

### 6.4 Room states

Use explicit room states such as:

-   `ACTIVE`
-   `ENDING`
-   `ENDED`
-   `EXPIRED`

Use explicit participant connection states such as:

-   `CONNECTED`
-   `RECONNECTING`
-   `OFFLINE`

Use separate location-sharing/freshness states. Do not conflate
connection status with location consent.

------------------------------------------------------------------------

## 7. Authentication, invitations and authorization

### 7.1 Credential model

Use cryptographically secure random secrets generated on the server:

-   Invitation token: at least 128 bits of entropy.
-   Participant secret: at least 192 bits of entropy.
-   Host secret: at least 256 bits of entropy.

Store only a cryptographic digest of long-lived room/participant secrets
in server state where practical. Compare secret digests using
timing-safe comparison.

Never log raw tokens, secrets, authorization headers, or full invitation
URLs.

### 7.2 Host authentication

Host authorization must be explicit and independent of participant
authentication.

-   Room creation returns host credentials once over HTTPS.
-   Host credentials must be presented through an authenticated
    mechanism for privileged REST and socket operations.
-   Server authentication middleware attaches the verified role to the
    connection/request.
-   Host-only events require server-side host authorization.
-   Never trust a client-supplied `isHost`, `role`, or participant ID as
    proof of privilege.

The architecture must define how host credentials are stored on the
client, recovered after refresh, and invalidated. If host credential
loss has no recovery path in the pilot, disclose this clearly and
provide a secure save/recovery UX. Do not silently promote another
participant.

### 7.3 Participant authentication

-   Joining an invitation creates or assigns a participant identity and
    secret.
-   The participant secret is bound to the room and participant.
-   A reconnect must prove possession of the participant credential.
-   A participant must not be able to impersonate another participant by
    changing a client-side ID.
-   Clearing local browser storage may lose the participant's reconnect
    credential; explain the consequence.

### 7.4 Invitation flow

Proposed REST routes:

  ------------------------------------------------------------------------------------
  Method                  Route                                Purpose
  ----------------------- ------------------------------------ -----------------------
  POST                    `/api/rooms`                         Create room and host
                                                               credentials

  GET                     `/api/invites/:token/preview`        Validate invitation and
                                                               return safe room
                                                               preview

  POST                    `/api/invites/:token/join`           Join room and issue
                                                               participant credentials

  POST                    `/api/rooms/:roomId/end`             Host ends room

  POST                    `/api/rooms/:roomId/invite/rotate`   Host rotates invitation
                                                               token

  GET                     `/api/health`                        Health check
  ------------------------------------------------------------------------------------

Do not expose private participant coordinates in invitation preview
responses.

### 7.5 Invitation page protections

-   Set `Referrer-Policy: no-referrer`.
-   Avoid third-party analytics and scripts on invitation pages.
-   Redact invitation tokens from server logs and error reporting.
-   Apply strict content security policy and XSS protections.
-   Do not put credentials in query parameters beyond the invitation
    token required to join.
-   Rotate/revoke invitation tokens when requested by the host.
-   Apply rate limits to preview and join endpoints.

------------------------------------------------------------------------

## 8. Location sharing

### 8.1 Consent UX

Before sharing begins, explain in plain language:

-   What location information is shared.
-   Who can see it.
-   That the server temporarily processes the latest location in room
    memory.
-   That browser/device settings may pause updates.
-   That sharing can be stopped at any time.
-   That the experience does not guarantee background tracking when the
    page is suspended or closed.

Record consent state on the server, including a consent version and
timestamp. The server must reject location updates unless sharing
consent is active.

### 8.2 Location data

A location fix should include:

-   Latitude and longitude.
-   Reported accuracy in meters.
-   Client capture timestamp.
-   Server receive timestamp.
-   Optional heading/speed only if needed and clearly disclosed.

Validate ranges and types. Do not trust the client timestamp as
authoritative. Reject implausible timestamps, stale fixes and impossible
coordinate values. Use server receive time for server-side freshness and
dwell calculations.

### 8.3 Update policy

Proposed client behavior:

-   Send an update after approximately 25 metres of movement or 10
    seconds, whichever is appropriate.
-   Do not send more frequently than every 3 seconds.
-   Server broadcasts batched location snapshots at a controlled
    interval, initially every 3 seconds.
-   Throttle and coalesce updates; do not broadcast every incoming fix
    to every participant.

These values must be configurable and load-tested. Battery and network
behavior should be measured on real mobile browsers.

### 8.4 Freshness states

Proposed initial thresholds:

  State      Age of last accepted fix
  ---------- -------------------------------------------
  `LIVE`     0--20 seconds
  `RECENT`   More than 20 seconds and up to 90 seconds
  `STALE`    More than 90 seconds and up to 5 minutes
  `LOST`     More than 5 minutes

The UI must label these states clearly. Only `LIVE` should be described
as live. A participant who is not sharing must not have a map marker.

### 8.5 Stop sharing

When a participant stops sharing:

1.  Server marks consent inactive.
2.  Server immediately clears their raw coordinate.
3.  Server broadcasts the participant's non-location sharing status.
4.  The map removes their live marker.
5.  The server rejects subsequent location updates until consent is
    granted again.

### 8.6 Browser limitations

Browser geolocation generally requires HTTPS (or localhost for
development) and user permission. Mobile browsers may throttle or
suspend background pages. Wake Lock is best-effort only and is not a
guarantee. The interface must advise participants to keep the page open
and explain that a native app may be needed for stronger background
reliability in a future phase.

------------------------------------------------------------------------

## 9. Radar --- group separation detection

Radar is a core Phase 1 feature. It must be implemented as
deterministic, testable server-side logic in `packages/shared` or the
server's Radar module, with pure calculation functions separated from
socket and room orchestration.

### 9.1 Product behavior

-   Host selects a threshold, initially 4 km or 5 km.
-   Server identifies the main group and participants/clusters separated
    beyond the threshold.
-   Alerts are sent to the separated participant(s) and host.
-   Participants can acknowledge the alert and provide an optional
    reason.
-   If the participant/group returns and remains within the recovery
    boundary for the required dwell period, Radar emits a recovery
    event.
-   Stale or unavailable location must never be interpreted as proof
    that a participant is safe or has returned.

### 9.2 Eligibility and accuracy

Initial proposed parameters:

  Parameter                                   Initial value
  -------------------------------- ------------------------
  Default threshold                                 5,000 m
  Supported initial thresholds          4,000 m and 5,000 m
  Clear/recovery factor                                0.90
  Raise dwell                                    60 seconds
  Clear dwell                                    30 seconds
  Minimum qualifying fixes                                2
  Maximum accepted accuracy                         1,000 m
  Maximum fix age for evaluation                180 seconds
  Radar evaluation interval                       5 seconds
  Implausible jump filter            200 km/h, configurable

These are starting values, not scientifically validated constants. Keep
them configurable and test boundary conditions.

### 9.3 Distance calculation

Use the Haversine formula for great-circle distance.

For two participants, calculate a conservative effective distance:

`effectiveDistance = max(0, haversineDistance - accuracyA - accuracyB)`

Only include participants whose latest fixes pass freshness, accuracy,
consent and plausibility checks.

### 9.4 Group clustering

Proposed initial algorithm:

1.  Build a graph of eligible participants.
2.  Connect two participants when their effective distance is at or
    below the configured threshold.
3.  Compute connected components (single-linkage clustering).
4.  Select the largest component as the main group.
5.  Break ties deterministically: component containing the host first,
    then earliest joined participant.
6.  Apply a stability window so the main group does not switch on every
    evaluation tick.
7.  Evaluate separation dwell and recovery dwell before changing alert
    state.

**Known limitation:** Single-linkage can form a chain in which the two
endpoints are farther apart than the threshold. This limitation must be
documented and tested. Do not describe the algorithm as guaranteeing
that every pair in the main group is within the threshold.

### 9.5 Alert lifecycle

Use explicit alert states, for example:

-   `PENDING`
-   `ACTIVE`
-   `ACKNOWLEDGED`
-   `RECOVERING`
-   `RESOLVED`
-   `UNAVAILABLE`

An active separation alert must not be silently cleared merely because a
participant's location becomes stale or unavailable. Show loss of
contact distinctly. If a participant stops sharing or leaves,
resolve/close the alert with a distinct reason rather than claiming they
returned.

### 9.6 Radar edge cases to test

-   Host leaves the main group and another group becomes largest.
-   Two clusters exchange sizes.
-   A participant moves between clusters during the dwell period.
-   A participant has inaccurate GPS.
-   A participant disconnects while an alert is active.
-   Multiple participants separate together.
-   Three or more clusters exist.
-   A participant stops sharing during an active alert.
-   Main-group selection would oscillate.
-   A location jump is implausible.
-   A fix arrives with a manipulated client timestamp.

### 9.7 Notifications

Radar notifications are in-app and best-effort browser notifications,
subject to permission and browser behavior. Do not claim they bypass Do
Not Disturb, silent mode, operating-system notification controls, or
browser restrictions.

------------------------------------------------------------------------

## 10. Midpoint calculation

Midpoint is a core Phase 1 feature.

### 10.1 Calculation

Use the geometric median of eligible participant coordinates as the
initial group midpoint. A Weiszfeld-style iterative method is suitable,
with safeguards for coincident points and convergence.

The calculation must:

-   Use only participants who have consented to share and have
    sufficiently fresh, accurate fixes.
-   Exclude stale, lost, and non-sharing participants.
-   Explain how many participants contributed.
-   Recalculate when the eligible group changes.
-   Avoid exposing excluded participants' coordinates.

### 10.2 Important distinction

The geometric median is a geographic compromise, not necessarily a
road-accessible or fair travel-time meeting point.

Phase 1 midpoint is **straight-line/geometric only**. Do not label it as
equal travel time, shortest route, or optimal public-transit meeting
point.

A later routing phase may compare road-network travel times.

------------------------------------------------------------------------

## 11. Venue discovery and external provider policy

Venue discovery with real photos and ratings is in Phase 1, but
external-provider compliance is a release blocker.

### 11.1 Provider abstraction

Create a provider interface so the product logic is independent of the
selected provider:

-   `searchNearby(...)`
-   `getPlaceDetails(...)`
-   `getPhoto(...)` or a provider-compliant photo retrieval flow

Keep provider-specific fields and policy behavior inside the adapter. Do
not leak provider-specific data into generic shared models
unnecessarily.

### 11.2 Google Places policy gate

Google Places may be evaluated as a provider, but **do not assume that
showing Google-sourced cards separately from a Leaflet map makes the
combination compliant**.

Before enabling Google Places in production:

1.  Review the current applicable Google Maps Platform terms and Places
    policies.
2.  Verify whether the proposed use alongside a non-Google map is
    permitted.
3.  Verify photo, rating, attribution, caching, storage, display and
    sharing requirements.
4.  Confirm required attributions and links are displayed.
5.  Confirm only permitted identifiers (such as place IDs where allowed)
    are retained.
6.  Do not persist or cache restricted Google content.
7.  Record the compliance decision and evidence in `docs/audits/`.

If the proposed Google Places + Leaflet combination is not clearly
permitted, do not ship that integration. Select a compliant provider/map
combination or use an approved alternative.

### 11.3 OpenStreetMap / Overpass

Overpass may be evaluated as a fallback for basic venue discovery. It
does not guarantee ratings or photos. Respect service usage policies,
rate limits, attribution, and availability. Do not treat the public
Overpass API as an unlimited production service.

### 11.4 Venue presentation

Venue cards may show provider-supported fields such as name, category,
rating, address, distance and photos, subject to the provider's terms.
Clearly identify the source and show required attributions. Do not
fabricate ratings, reviews, photos, operating hours or availability.

The midpoint and venue search must remain useful when a provider is
unavailable: show the midpoint and a clear
no-results/provider-unavailable state rather than invented places.

------------------------------------------------------------------------

## 12. Profile photos and media

-   Profile photos are optional.
-   Enforce file size, type and dimension limits.
-   Decode and re-encode images on the server using Sharp.
-   Strip EXIF and other metadata.
-   Do not trust the client MIME type or filename.
-   Use random server-generated identifiers.
-   Keep media temporary and delete it when the participant leaves or
    the room ends.
-   Avoid public, permanent image URLs.
-   If signed URLs are used, use short expiry and verify authorization.
-   Do not log photo contents or signed credentials.

------------------------------------------------------------------------

## 13. API and real-time event contracts

All event names and payloads must be defined in `packages/shared`,
validated with Zod, and documented. Avoid separate, drifting client and
server definitions.

### 13.1 REST endpoints

The endpoints in Section 7 are the initial minimum. Add endpoints only
where they have a clear responsibility. Define request/response schemas,
status codes, error codes, authorization and rate limits for each route.

### 13.2 Client-to-server Socket.IO events

Proposed event set:

  -----------------------------------------------------------------------
  Event                   Permission              Purpose
  ----------------------- ----------------------- -----------------------
  `share:start`           Participant             Request/record consent
                                                  to begin sharing

  `share:stop`            Participant             Revoke consent and
                                                  clear location

  `loc:update`            Sharing participant     Submit a location fix

  `radar:reason`          Affected participant    Submit an optional
                                                  reason

  `radar:ack`             Affected participant    Acknowledge an alert

  `host:setThreshold`     Host                    Change Radar threshold

  `host:rotateInvite`     Host                    Rotate invitation token

  `host:remove`           Host                    Remove a participant

  `host:end`              Host                    End the room

  `meet:search`           Authorized room member  Request venue
                                                  candidates

  `meet:select`           Host                    Select a meeting venue
  -----------------------------------------------------------------------

Every event must have schema validation, authorization, rate limiting
where appropriate, and a defined error response. Do not trust
client-provided room role or identity.

### 13.3 Server-to-client events

Proposed event set:

-   `room:state`
-   `participant:joined`
-   `participant:updated`
-   `participant:left`
-   `loc:snapshot`
-   `radar:alert`
-   `radar:updated`
-   `radar:recovered`
-   `meet:candidates`
-   `meet:selected`
-   `invite:rotated`
-   `room:ended`
-   `room:gone`
-   `error`

Do not broadcast raw secrets. Do not broadcast a participant's
coordinate to users who are not authorized room members. Ensure
non-sharing participants do not receive a location marker.

------------------------------------------------------------------------

## 14. Socket.IO security and network controls

-   Use HTTPS/WSS in production.
-   Configure exact allowed web origins.
-   Use Socket.IO `allowRequest` for explicit origin/request validation;
    do not assume CORS alone protects WebSocket connections.
-   Use Socket.IO authentication middleware to validate room and
    participant/host credentials.
-   Authorize every privileged event independently.
-   Apply connection and event rate limits.
-   Limit payload size.
-   Validate all incoming payloads.
-   Handle reconnects without duplicating participant identities.
-   Avoid sending the full room state when a minimal event is
    sufficient.
-   Redact secrets, tokens and coordinates from logs.
-   Set appropriate security headers with Helmet and a restrictive
    Content Security Policy.
-   Keep dependencies patched and run dependency/license audits.

Origin checks are not a substitute for authentication. Authentication is
not a substitute for per-event authorization.

------------------------------------------------------------------------

## 15. Privacy and data protection

### 15.1 Privacy defaults

-   Location sharing is off until the participant explicitly opts in.
-   No location marker is shown for a non-sharing participant.
-   Participants can stop sharing immediately.
-   No public location page or public search of participants.
-   No long-term location history in Phase 1.
-   Only room members with valid credentials can access room
    information.
-   Host cannot override participant consent.

### 15.2 Data minimization

Store/process only what is needed for the active room. Avoid retaining
raw coordinates after sharing stops, participant removal, room end or
the defined cleanup lifecycle.

Do not send location coordinates to analytics, advertising tools, crash
reports or unrelated third parties.

### 15.3 Consent language

The consent UI must not say "nothing is saved" or imply that the system
does not process location.

Use clear language explaining that the latest location is temporarily
processed in the active room, visible to authorized room members while
sharing is on, and removed when sharing stops or the participant leaves,
subject to the documented cleanup behavior.

### 15.4 Age and legal review

Before public launch, define age eligibility, privacy notice, terms,
data deletion contact/process, and applicable legal requirements for the
markets in which the product will operate. Do not claim legal compliance
without qualified review.

------------------------------------------------------------------------

## 16. UI/UX direction

The interface should feel like a polished, practical coordination
product.

### 16.1 Design principles

-   Map-first layout.
-   Clean, premium, restrained visual design.
-   Light/white surfaces with dark text and purposeful accent colors.
-   Avoid excessive glassmorphism, neon effects, childish illustrations
    and unnecessary cards.
-   Clear visual distinction between live, recent, stale, lost and not
    sharing.
-   Mobile-first interaction with desktop support.
-   Accessible contrast, keyboard behavior and readable text.
-   Loading, empty, error, permission-denied and offline states must be
    designed---not left as browser defaults.

### 16.2 Required screens

1.  Landing / create or join.
2.  Create room.
3.  Invitation preview and join.
4.  Participant setup and consent.
5.  Live shared map.
6.  Participant list and participant details.
7.  Radar alert and reason/acknowledgement.
8.  Midpoint view.
9.  Venue discovery cards.
10. Host controls and room settings.
11. Room ended/expired.
12. Permission denied, location unavailable and reconnecting states.

### 16.3 Responsive behavior

-   Mobile: map as the primary canvas, with bottom sheets for
    participants, Radar and venues.
-   Desktop: map with a side panel for participants and room actions.
-   Never obscure critical consent or safety status behind a decorative
    interaction.

------------------------------------------------------------------------

## 17. Testing and acceptance criteria

No milestone is complete merely because the UI renders. Tests must cover
the actual behavior.

### 17.1 Unit tests

-   Haversine distance.
-   Accuracy-adjusted effective distance.
-   Radar clustering and main-group selection.
-   Dwell and hysteresis.
-   Alert state transitions.
-   Main-group stability.
-   Geometric median convergence and edge cases.
-   Location freshness.
-   Token generation and verification.
-   Zod validation.

### 17.2 Integration tests

-   Create room and issue host credentials.
-   Preview and join invitation.
-   Reject invalid/expired/revoked invitation.
-   Participant reconnect.
-   Reject unauthorized host action.
-   Start/stop consent.
-   Reject location updates after consent is revoked.
-   Remove participant and clear data.
-   End room and wipe room state.
-   Socket origin/authentication handling.
-   Radar alert, acknowledgement, reason and recovery.
-   Venue provider failure and policy-safe fallback.

### 17.3 Browser/device tests

Test on representative Android and iOS mobile browsers and desktop
browsers.

Verify: - Geolocation permission granted/denied. - Page
background/suspension behavior. - Network interruption and reconnect. -
Stale location display. - Battery and update frequency. - Mobile bottom
sheet and map usability. - QR/invitation flow.

### 17.4 Load and reliability tests

The 50-participant room limit is provisional until measured.

Benchmark: - Incoming location update rate. - Outbound snapshot rate. -
CPU and memory. - Socket connection count. - Room cleanup. -
Reconnection storms. - Multiple active rooms.

Do not assert server capacity based on arithmetic alone. Record actual
test environment and results.

### 17.5 Release acceptance

Phase 1 cannot be marked ready until:

-   All core features in Section 2.1 are implemented.
-   Consent and host authorization tests pass.
-   Stop-sharing and deletion behavior pass.
-   Radar edge cases pass.
-   Midpoint tests pass.
-   Venue provider policy is approved for the exact map/display
    combination.
-   No known critical/high security issue remains unresolved.
-   Browser limitations are communicated in the UI.
-   Deployment and environment configuration are documented.

------------------------------------------------------------------------

## 18. Environment configuration

Provide `.env.example` with placeholder names only. Never commit real
secrets.

Expected categories include:

``` text
NODE_ENV=
PORT=
WEB_ORIGIN=
API_BASE_URL=
SOCKET_PATH=
ROOM_DEFAULT_TTL_HOURS=
ROOM_MAX_PARTICIPANTS=
LOCATION_BROADCAST_INTERVAL_MS=
RADAR_DEFAULT_THRESHOLD_METERS=
RADAR_EVALUATION_INTERVAL_MS=
VENUE_PROVIDER=
VENUE_PROVIDER_API_KEY=
TILE_PROVIDER=
TILE_PROVIDER_KEY=
```

Only include variables actually used by the implementation. Validate
required environment variables at server startup and fail with a clear
message when configuration is invalid.

Frontend variables are public to the browser. Never put server secrets
in Vite-exposed variables. Public map tile keys must be restricted by
allowed origin and provider controls where supported.

------------------------------------------------------------------------

## 19. Observability and operational behavior

-   Use structured logs with request/room correlation identifiers that
    do not reveal secrets or coordinates.
-   Record operational events such as room created/ended, socket
    connected/disconnected, provider failure and server errors.
-   Do not log raw location payloads.
-   Expose a health endpoint.
-   Monitor process memory, CPU, active sockets, active rooms, provider
    errors and event-loop delay.
-   Provide graceful shutdown behavior and communicate that active
    in-memory rooms will end on server restart.
-   Set provider quotas and budget alerts before enabling paid venue
    APIs.

------------------------------------------------------------------------

## 20. Open decisions and release blockers

The following items must be resolved before production release.
Antigravity must not silently decide them.

  -----------------------------------------------------------------------
  Decision                Current position        Required action
  ----------------------- ----------------------- -----------------------
  Google Places with      Not approved by this    Verify current Google
  Leaflet                 document                terms for the exact
                                                  proposed use

  Venue fallback          OSM/Overpass may be     Verify service policy,
                          evaluated               attribution and
                                                  production suitability

  Host credential         Not fully specified     Define safe recovery or
  recovery                                        explicitly accept no
                                                  recovery in pilot

  Alert metadata          Minimize and time-limit Specify exact fields
  retention                                       and cleanup period

  Main-group stability    Required                Choose value and
  window                                          validate with
                                                  simulations

  50 participants per     Provisional             Confirm with load tests
  room                                            

  Hosting provider and    To be selected          Verify persistent
  paid tier                                       WebSocket support,
                                                  pricing and limits

  Legal/privacy review    Required before public  Prepare privacy notice
                          launch                  and obtain appropriate
                                                  review
  -----------------------------------------------------------------------

Any new architectural proposal must include: problem, alternatives,
trade-offs, security/privacy impact, migration impact, and requested
approval.

------------------------------------------------------------------------

## 21. Implementation milestones

Implement in small, verifiable milestones. Do not generate the whole
application in one uncontrolled pass.

### Milestone 0 --- Repository and project foundation

-   Verify documentation and repository audits.
-   Create npm workspace structure.
-   Configure TypeScript, linting, formatting and tests.
-   Establish shared package and environment validation.
-   Add README and development instructions.
-   Confirm the project builds and tests.

**Exit gate:** clean install, successful build, successful baseline
tests.

### Milestone 1 --- Room lifecycle and authentication

-   Room creation.
-   Host credential model.
-   Invitation preview and join.
-   Participant identity and credentials.
-   Room expiry and cleanup.
-   Host/participant authorization.
-   Rate limiting and security middleware.

**Exit gate:** authorization and room lifecycle integration tests pass.

### Milestone 2 --- Consent and live location

-   Consent UX and server state.
-   Browser geolocation.
-   Location update validation.
-   Socket snapshots and batching.
-   Map and participant markers.
-   Freshness states.
-   Stop-sharing deletion.
-   Reconnect behavior.

**Exit gate:** mobile browser tests and consent/deletion tests pass.

### Milestone 3 --- Radar

-   Pure geospatial functions.
-   Clustering.
-   Main-group stability.
-   Dwell and hysteresis.
-   Alert state machine.
-   Acknowledgement and reasons.
-   Recovery and unavailable states.
-   Edge-case simulations.

**Exit gate:** deterministic Radar test suite passes.

### Milestone 4 --- Midpoint and venue discovery

-   Geometric median.
-   Eligible participant selection.
-   Provider abstraction.
-   Provider policy review.
-   Venue cards, attribution and failure states.
-   Host venue selection.

**Exit gate:** midpoint tests pass and venue provider integration has
documented approval.

### Milestone 5 --- Product polish and reliability

-   Announcements and notifications.
-   QR invitation.
-   Profile photo processing.
-   Responsive UX and accessibility.
-   Load tests and error handling.
-   Security review and dependency audit.

**Exit gate:** Phase 1 acceptance criteria pass.

### Milestone 6 --- Pilot deployment

-   Production environment setup.
-   HTTPS and origin restrictions.
-   Persistent server hosting.
-   Provider quotas and budget controls.
-   Operational monitoring.
-   Pilot checklist and rollback plan.

**Exit gate:** supervised pilot is ready, with limitations disclosed.

------------------------------------------------------------------------

## 22. Open-source reuse and provenance rules

The following repositories are designated as **inspection candidates**,
not automatically approved code sources:

-   Converge: `https://github.com/Naman-Devnani/Converge`
-   TravelHub: `https://github.com/TravelerHub/TravelHub`
-   LocShare: `https://github.com/manish-mehra/locshare`
-   BoundaryIQ: `https://github.com/aspirehub-app/boundary-iq`

Before copying any code:

1.  Verify the repository's actual license at the exact commit.
2.  Check whether the specific file has a separate license or
    attribution notice.
3.  Inspect its dependencies and transitive dependencies.
4.  Confirm the code is technically suitable and secure.
5.  Copy only the smallest useful unit.
6.  Adapt it to YATRA's contracts and architecture.
7.  Preserve required notices and attribution.
8.  Add a provenance entry to `docs/audits/REUSE_DECISIONS.md`.
9.  Add tests for the integrated behavior.
10. Do not copy code with unclear or incompatible licensing.

A repository-level license audit is not a substitute for
dependency-level review. Do not claim legal certainty; flag uncertainty
for human review.

------------------------------------------------------------------------

## 23. Instructions to Antigravity

This document is the proposed authoritative architecture baseline.

You must:

-   Read this document before implementation.
-   Read the audit documents under `docs/audits/`.
-   Inspect the local reference repositories before deciding to recreate
    an existing feature.
-   Use only verified and approved reusable code.
-   Keep reference repositories unchanged.
-   Implement one milestone at a time.
-   Write tests alongside implementation.
-   Report files created/modified, commands run, tests and results at
    each milestone.
-   Stop at each milestone exit gate and request approval before
    proceeding.
-   Report any conflict, missing requirement, license uncertainty,
    security issue or architectural change before acting.
-   Never remove a required Phase 1 feature without explicit approval.
-   Never claim a test, audit, provider check or deployment succeeded
    unless it actually did.

Do not start implementation if the human has not approved this
architecture. Do not modify this document silently. Proposed changes
must be documented in `docs/decisions/` and approved.

------------------------------------------------------------------------

## 24. Final architecture summary

YATRA Together Phase 1 will be a browser-first, map-centric group
coordination application built as a React/Vite/TypeScript frontend and a
Node.js/Express/Socket.IO backend, with shared TypeScript/Zod contracts.

The server controls room membership, credentials, consent, location
visibility, Radar and room lifecycle. Location is temporary,
consent-based and not retained as a route history. Radar uses
deterministic geospatial clustering with dwell, hysteresis and explicit
unavailable states. Midpoint uses a geometric median and is not
represented as travel-time fairness. Venue discovery is
provider-abstracted and must pass a specific policy review before
production use.

The project will start with a single persistent server instance and
in-memory room state for a controlled pilot. It will not add
infrastructure complexity without a demonstrated need. Open-source
repositories will be inspected and selectively reused only after code,
dependency and license checks.

**Build YATRA as its own product. Reuse proven components where
appropriate, but preserve YATRA's architecture, security, privacy and
product requirements.**
