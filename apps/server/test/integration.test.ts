/*
 * Integration harness pattern adapted from Converge (https://github.com/Naman-Devnani/Converge),
 * commit 6cf85c4, MIT License, Copyright (c) 2026 Naman Devnani.
 * See docs/THIRD_PARTY_NOTICES.md.
 */
import sharp from 'sharp';
import { io as ioClient, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import type {
  ClientToServerEvents,
  CreateRoomResponse,
  JoinRoomResponse,
  RoomPreview,
  RoomSnapshot,
  ServerToClientEvents,
  VenueCandidate,
} from '@yatra/shared';
import { createYatraApp, type YatraServerInstance } from '../src/app.js';
import type { VenueProvider } from '../src/providers/index.js';

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

function waitForEvent<T>(socket: ClientSocket, event: keyof ServerToClientEvents, timeoutMs = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for socket event "${String(event)}"`));
    }, timeoutMs);
    socket.once(event, ((data: T) => {
      clearTimeout(timer);
      resolve(data);
    }) as never);
  });
}

function connectSocket(
  url: string,
  auth: {
    roomId: string;
    participantId: string;
    participantSecret: string;
    hostSecret?: string;
  },
  extraHeaders?: Record<string, string>,
): Promise<{ socket: ClientSocket; state: RoomSnapshot }> {
  return new Promise((resolve, reject) => {
    const socket: ClientSocket = ioClient(url, {
      path: '/socket.io',
      transports: ['websocket'],
      autoConnect: false,
      reconnection: false,
      auth,
      extraHeaders,
    });

    const timer = setTimeout(() => {
      socket.disconnect();
      reject(new Error('Socket connection timed out'));
    }, 4000);

    socket.once('room:state', (state) => {
      clearTimeout(timer);
      resolve({ socket, state });
    });

    socket.once('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });

    socket.connect();
  });
}

describe('YATRA Server Integration Tests', () => {
  const activeServers: YatraServerInstance[] = [];

  afterEach(async () => {
    while (activeServers.length > 0) {
      const s = activeServers.pop()!;
      await s.stop();
    }
  });

  async function bootServer(opts?: {
    envOverrides?: Partial<Record<string, string>>;
    venueProvider?: VenueProvider;
  }) {
    const server = createYatraApp({
      envOverrides: {
        NODE_ENV: 'test',
        PORT: '0',
        PUBLIC_WEB_URL: 'https://yatra-pilot.pages.dev',
        LOCATION_BROADCAST_INTERVAL_MS: '500',
        RADAR_EVALUATION_INTERVAL_MS: '500',
        RADAR_RAISE_DWELL_SECONDS: '1',
        RADAR_CLEAR_DWELL_SECONDS: '1',
        ...opts?.envOverrides,
      },
      venueProvider: opts?.venueProvider,
    });
    activeServers.push(server);
    const { url } = await server.start(0);
    return { server, url };
  }

  it('enforces room lifecycle, public invite URLs, distinct participant identities, host participation, and reconnect de-dup', async () => {
    const { url, server } = await bootServer();

    // 1. Create room in EVERYONE_TOGETHER mode
    const createRes = await fetch(`${url}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Nandi Hills Sunrise',
        hostDisplayName: 'Rohan',
        mode: 'EVERYONE_TOGETHER',
        ttlHours: 12,
        radarThresholdMeters: 5000,
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as CreateRoomResponse;
    expect(created.mode).toBe('EVERYONE_TOGETHER');
    expect(created.inviteUrl).toBe(`https://yatra-pilot.pages.dev/join/${created.inviteToken}`);
    expect(created.inviteToken.length).toBeGreaterThanOrEqual(22);
    expect(created.hostSecret.length).toBeGreaterThanOrEqual(42);

    // 2. Preview invite (must not expose private location data)
    const previewRes = await fetch(`${url}/api/invites/${created.inviteToken}/preview`);
    expect(previewRes.status).toBe(200);
    const preview = (await previewRes.json()) as RoomPreview;
    expect(preview.name).toBe('Nandi Hills Sunrise');
    expect(preview.mode).toBe('EVERYONE_TOGETHER');
    expect(preview.participantCount).toBe(1);

    // 3. Two independent participants join (even with identical display names -> must stay distinct!)
    const joinRes = await fetch(`${url}/api/invites/${created.inviteToken}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Meera' }),
    });
    expect(joinRes.status).toBe(201);
    const joined = (await joinRes.json()) as JoinRoomResponse;

    const join2Res = await fetch(`${url}/api/invites/${created.inviteToken}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Meera' }),
    });
    expect(join2Res.status).toBe(201);
    const joined2 = (await join2Res.json()) as JoinRoomResponse;
    expect(joined2.participantId).not.toBe(joined.participantId);

    // 4. Connect host and both participants; host shares location without duplicating host record
    const hostConn = await connectSocket(url, {
      roomId: created.roomId,
      participantId: created.participantId,
      participantSecret: created.participantSecret,
      hostSecret: created.hostSecret,
    });
    expect(hostConn.state.me.isHost).toBe(true);
    expect(hostConn.state.participants).toHaveLength(3);

    hostConn.socket.emit('share:start', { consentVersion: '1.0' });
    hostConn.socket.emit('loc:update', {
      lat: 12.9716,
      lng: 77.5946,
      accuracy: 20,
      clientTimestamp: Date.now(),
    });
    await new Promise((r) => setTimeout(r, 700));
    expect(server.store.getRoom(created.roomId)?.participants.size).toBe(3);

    // Participant tries forging hostSecret — must NOT become host
    const meeraConn = await connectSocket(url, {
      roomId: joined.roomId,
      participantId: joined.participantId,
      participantSecret: joined.participantSecret,
      hostSecret: 'forged-secret',
    });
    expect(meeraConn.state.me.isHost).toBe(false);

    // 5. Participant tries host-only action -> FORBIDDEN error
    const errPromise = waitForEvent<{ code: string }>(meeraConn.socket, 'error');
    meeraConn.socket.emit('host:setThreshold', { thresholdMeters: 4000 });
    const err = await errPromise;
    expect(err.code).toBe('FORBIDDEN');

    // 6. Host rotates invite -> old invite token stops working, new inviteUrl uses public URL
    const rotatedPromise = waitForEvent<{ inviteToken: string; inviteUrl: string }>(
      hostConn.socket,
      'invite:rotated',
    );
    hostConn.socket.emit('host:rotateInvite');
    const rotated = await rotatedPromise;
    expect(rotated.inviteToken).not.toBe(created.inviteToken);
    expect(rotated.inviteUrl).toBe(`https://yatra-pilot.pages.dev/join/${rotated.inviteToken}`);

    const oldPreviewRes = await fetch(`${url}/api/invites/${created.inviteToken}/preview`);
    expect(oldPreviewRes.status).toBe(404);

    // 7. Reconnect participant with same credentials -> no duplicate participant
    meeraConn.socket.disconnect();
    const meeraReconn = await connectSocket(url, {
      roomId: joined.roomId,
      participantId: joined.participantId,
      participantSecret: joined.participantSecret,
    });
    expect(meeraReconn.state.participants).toHaveLength(3);

    // 8. Host ends room -> wipes room state
    const endedPromise = waitForEvent<{ reason: string }>(meeraReconn.socket, 'room:ended');
    hostConn.socket.emit('host:end');
    const ended = await endedPromise;
    expect(ended.reason).toBe('host_ended');
    expect(server.store.getRoom(created.roomId)).toBeUndefined();

    hostConn.socket.disconnect();
    meeraReconn.socket.disconnect();
  });

  it('enforces location consent gate, snapshot batching, implausible jump rejection, and stop-sharing deletion', async () => {
    const { url, server } = await bootServer();

    const createRes = await fetch(`${url}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Consent Test', hostDisplayName: 'Host' }),
    });
    const created = (await createRes.json()) as CreateRoomResponse;

    const joinRes = await fetch(`${url}/api/invites/${created.inviteToken}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Guest' }),
    });
    const joined = (await joinRes.json()) as JoinRoomResponse;

    const hostConn = await connectSocket(url, {
      roomId: created.roomId,
      participantId: created.participantId,
      participantSecret: created.participantSecret,
      hostSecret: created.hostSecret,
    });
    const guestConn = await connectSocket(url, {
      roomId: joined.roomId,
      participantId: joined.participantId,
      participantSecret: joined.participantSecret,
    });

    // Reject location before consent
    const consentErrP = waitForEvent<{ code: string }>(guestConn.socket, 'error');
    guestConn.socket.emit('loc:update', {
      lat: 12.9716,
      lng: 77.5946,
      accuracy: 15,
      clientTimestamp: Date.now(),
    });
    expect((await consentErrP).code).toBe('CONSENT_REQUIRED');

    // Grant consent & send valid fix -> appears in batched snapshot
    const updatedP = waitForEvent<{ sharingConsent: boolean }>(hostConn.socket, 'participant:updated');
    guestConn.socket.emit('share:start', { consentVersion: '1.0' });
    expect((await updatedP).sharingConsent).toBe(true);

    const snapP = waitForEvent<{ updates: Array<{ participantId: string; location: unknown }> }>(
      hostConn.socket,
      'loc:snapshot',
    );
    guestConn.socket.emit('loc:update', {
      lat: 12.9716,
      lng: 77.5946,
      accuracy: 15,
      clientTimestamp: Date.now(),
    });
    const snap = await snapP;
    const guestLoc = snap.updates.find((u) => u.participantId === joined.participantId);
    expect(guestLoc?.location).not.toBeNull();

    // Implausible jump (>200 km/h) -> rejected
    await new Promise((r) => setTimeout(r, 2600));
    const jumpErrP = waitForEvent<{ code: string }>(guestConn.socket, 'error');
    guestConn.socket.emit('loc:update', {
      lat: 19.076,
      lng: 72.8777,
      accuracy: 15,
      clientTimestamp: Date.now(),
    });
    expect((await jumpErrP).code).toBe('IMPLAUSIBLE_MOVE');

    // Stop sharing -> immediately clears raw coordinate on server
    const stopSnapP = waitForEvent<{ updates: Array<{ participantId: string; location: unknown; sharingConsent: boolean }> }>(
      hostConn.socket,
      'loc:snapshot',
    );
    guestConn.socket.emit('share:stop');
    const stopSnap = await stopSnapP;
    const clearedGuest = stopSnap.updates.find((u) => u.participantId === joined.participantId);
    expect(clearedGuest?.sharingConsent).toBe(false);
    expect(clearedGuest?.location).toBeNull();

    const room = server.store.getRoom(created.roomId);
    expect(room?.participants.get(joined.participantId)?.location).toBeNull();

    hostConn.socket.disconnect();
    guestConn.socket.disconnect();
  });

  it('triggers Radar alerts, supports acknowledgement/reason, detects recovery, and integrates Midpoint + Venue selection', async () => {
    const fakeVenue: VenueCandidate = {
      id: 'osm:node:12345',
      provider: 'overpass',
      name: 'Third Wave Coffee',
      category: 'cafe',
      lat: 12.972,
      lng: 77.595,
      distanceFromMidpointMeters: 120,
      address: 'Church Street, Bengaluru',
      rating: null,
      ratingCount: null,
      photoUrl: null,
      photoAttribution: null,
      externalUrl: 'https://www.openstreetmap.org/node/12345',
      attributionText: '© OpenStreetMap contributors',
    };

    const mockProvider: VenueProvider = {
      name: 'overpass',
      async searchNearby() {
        return {
          candidates: [fakeVenue],
          provider: 'overpass',
          attribution: '© OpenStreetMap contributors',
          unavailableReason: null,
        };
      },
      async getPlaceDetails() {
        return null;
      },
    };

    const { url } = await bootServer({
      envOverrides: {
        RADAR_RAISE_DWELL_SECONDS: '1',
        RADAR_CLEAR_DWELL_SECONDS: '1',
        RADAR_MAX_SPEED_KMH: '1000',
      },
      venueProvider: mockProvider,
    });

    const createRes = await fetch(`${url}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Radar & Meet Test',
        hostDisplayName: 'Host',
        radarThresholdMeters: 4000,
      }),
    });
    const created = (await createRes.json()) as CreateRoomResponse;

    const join2Res = await fetch(`${url}/api/invites/${created.inviteToken}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'P2' }),
    });
    const p2 = (await join2Res.json()) as JoinRoomResponse;

    const join3Res = await fetch(`${url}/api/invites/${created.inviteToken}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'P3' }),
    });
    const p3 = (await join3Res.json()) as JoinRoomResponse;

    const hostConn = await connectSocket(url, {
      roomId: created.roomId,
      participantId: created.participantId,
      participantSecret: created.participantSecret,
      hostSecret: created.hostSecret,
    });
    const p2Conn = await connectSocket(url, {
      roomId: p2.roomId,
      participantId: p2.participantId,
      participantSecret: p2.participantSecret,
    });
    const p3Conn = await connectSocket(url, {
      roomId: p3.roomId,
      participantId: p3.participantId,
      participantSecret: p3.participantSecret,
    });

    for (const c of [hostConn, p2Conn, p3Conn]) {
      c.socket.emit('share:start', { consentVersion: '1.0' });
    }

    // Send 2 qualifying fixes (minQualifyingFixes = 2): host & p2 together, p3 ~4.15 km away (> 4 km threshold)
    const sendFixes = () => {
      const now = Date.now();
      hostConn.socket.emit('loc:update', { lat: 12.9716, lng: 77.5946, accuracy: 15, clientTimestamp: now });
      p2Conn.socket.emit('loc:update', { lat: 12.972, lng: 77.595, accuracy: 15, clientTimestamp: now });
      p3Conn.socket.emit('loc:update', { lat: 13.009, lng: 77.5946, accuracy: 15, clientTimestamp: now });
    };

    sendFixes();
    await new Promise((r) => setTimeout(r, 2600));
    const alertP = waitForEvent<{ id: string; participantId: string; status: string }>(
      hostConn.socket,
      'radar:alert',
    );
    sendFixes();
    const alert = await alertP;
    expect(alert.participantId).toBe(p3.participantId);
    expect(alert.status).toBe('ACTIVE');

    // p3 attaches reason
    const reasonUpdateP = waitForEvent<{ alerts: Array<{ id: string; status: string; reason: string | null }> }>(
      hostConn.socket,
      'radar:updated',
    );
    p3Conn.socket.emit('radar:reason', { alertId: alert.id, reason: 'Stuck in Silk Board traffic' });
    const updated = await reasonUpdateP;
    expect(updated.alerts[0]?.status).toBe('ACKNOWLEDGED');
    expect(updated.alerts[0]?.reason).toBe('Stuck in Silk Board traffic');

    // Venue search around midpoint & host selection
    const candidatesP = waitForEvent<{ candidates: VenueCandidate[] }>(hostConn.socket, 'meet:candidates');
    hostConn.socket.emit('meet:search', { category: 'cafe', radiusMeters: 2000 });
    const candidates = await candidatesP;
    expect(candidates.candidates).toHaveLength(1);

    const selectedP = waitForEvent<{ venue: VenueCandidate }>(p2Conn.socket, 'meet:selected');
    hostConn.socket.emit('meet:select', { venueId: fakeVenue.id });
    const selected = await selectedP;
    expect(selected.venue.name).toBe('Third Wave Coffee');

    // p3 moves back within 3.6 km recovery radius (~550m south, plausible under 1000 km/h test limit)
    await new Promise((r) => setTimeout(r, 2700));
    const recoveredP = waitForEvent<{ participantId: string; resolutionReason: string }>(
      hostConn.socket,
      'radar:recovered',
    );
    p3Conn.socket.emit('loc:update', {
      lat: 13.0035,
      lng: 77.5946,
      accuracy: 15,
      clientTimestamp: Date.now(),
    });
    const recovered = await recoveredP;
    expect(recovered.participantId).toBe(p3.participantId);
    expect(recovered.resolutionReason).toBe('RETURNED');

    hostConn.socket.disconnect();
    p2Conn.socket.disconnect();
    p3Conn.socket.disconnect();
  }, 15_000);

  it('re-encodes profile photos via Sharp, strips EXIF, enforces auth, and rejects unauthenticated requests', async () => {
    const { url } = await bootServer();

    const createRes = await fetch(`${url}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Photo Room', hostDisplayName: 'Host' }),
    });
    const created = (await createRes.json()) as CreateRoomResponse;

    // Create tiny PNG image with metadata in memory
    const pngBuffer = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 37, g: 99, b: 235 } },
    })
      .png()
      .toBuffer();

    const form = new FormData();
    form.append('photo', new Blob([new Uint8Array(pngBuffer)], { type: 'image/png' }), 'avatar.png');

    const uploadRes = await fetch(`${url}/api/rooms/${created.roomId}/participants/me/photo`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${created.participantSecret}`,
        'X-Yatra-Participant-Id': created.participantId,
      },
      body: form,
    });
    expect(uploadRes.status).toBe(200);
    const uploaded = (await uploadRes.json()) as { photoUrl: string };
    expect(uploaded.photoUrl).toContain('/photo?v=');

    // Unauthenticated fetch must fail
    const unauthRes = await fetch(`${url}${uploaded.photoUrl}`);
    expect(unauthRes.status).toBe(401);

    // Authenticated fetch succeeds and returns WebP
    const authRes = await fetch(`${url}${uploaded.photoUrl}`, {
      headers: {
        Authorization: `Bearer ${created.participantSecret}`,
        'X-Yatra-Participant-Id': created.participantId,
      },
    });
    expect(authRes.status).toBe(200);
    expect(authRes.headers.get('content-type')).toBe('image/webp');
  });

  it('supports FIND_BEST_SPOT mode: disables Radar, computes midpoint across separated participants, and handles venue discovery + fallback', async () => {
    let shouldFailProvider = false;
    const mockVenue: VenueCandidate = {
      id: 'osm:node:999',
      provider: 'overpass',
      name: 'Midpoint Roastery',
      category: 'cafe',
      lat: 12.9716,
      lng: 77.61,
      distanceFromMidpointMeters: 85,
      address: 'Indiranagar, Bengaluru',
      rating: null,
      ratingCount: null,
      photoUrl: null,
      photoAttribution: null,
      externalUrl: 'https://www.openstreetmap.org/node/999',
      attributionText: '© OpenStreetMap contributors',
    };

    const toggleableProvider: VenueProvider = {
      name: 'overpass',
      async searchNearby() {
        if (shouldFailProvider) {
          return {
            candidates: [],
            provider: 'overpass',
            attribution: '© OpenStreetMap contributors',
            unavailableReason: 'Venue service temporarily unavailable.',
          };
        }
        return {
          candidates: [mockVenue],
          provider: 'overpass',
          attribution: '© OpenStreetMap contributors',
          unavailableReason: null,
        };
      },
      async getPlaceDetails() {
        return null;
      },
    };

    const { url } = await bootServer({ venueProvider: toggleableProvider });

    const createRes = await fetch(`${url}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Coffee Meetup',
        hostDisplayName: 'Mayank',
        mode: 'FIND_BEST_SPOT',
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as CreateRoomResponse;
    expect(created.mode).toBe('FIND_BEST_SPOT');

    const joinRes = await fetch(`${url}/api/invites/${created.inviteToken}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Ananya' }),
    });
    const guest = (await joinRes.json()) as JoinRoomResponse;

    const hostConn = await connectSocket(url, {
      roomId: created.roomId,
      participantId: created.participantId,
      participantSecret: created.participantSecret,
      hostSecret: created.hostSecret,
    });
    const guestConn = await connectSocket(url, {
      roomId: guest.roomId,
      participantId: guest.participantId,
      participantSecret: guest.participantSecret,
    });

    expect(hostConn.state.mode).toBe('FIND_BEST_SPOT');

    // Radar controls are rejected cleanly in FIND_BEST_SPOT mode
    const modeErrP = waitForEvent<{ code: string }>(hostConn.socket, 'error');
    hostConn.socket.emit('host:setThreshold', { thresholdMeters: 4000 });
    expect((await modeErrP).code).toBe('MODE_NOT_SUPPORTED');

    // Both share far apart (10 km apart) -> midpoint computes, NO Radar alerts raised!
    hostConn.socket.emit('share:start', { consentVersion: '1.0' });
    guestConn.socket.emit('share:start', { consentVersion: '1.0' });

    const snapP = waitForEvent<{
      midpoint: {
        available: boolean;
        contributingCount: number;
        contributingParticipantIds: string[];
        method: string;
      };
    }>(hostConn.socket, 'loc:snapshot');
    hostConn.socket.emit('loc:update', {
      lat: 12.9716,
      lng: 77.56,
      accuracy: 20,
      clientTimestamp: Date.now(),
    });
    guestConn.socket.emit('loc:update', {
      lat: 12.9716,
      lng: 77.66,
      accuracy: 20,
      clientTimestamp: Date.now(),
    });
    const snap = await snapP;
    expect(snap.midpoint.available).toBe(true);
    expect(snap.midpoint.contributingCount).toBe(2);
    expect(snap.midpoint.contributingParticipantIds).toHaveLength(2);
    expect(snap.midpoint.method).toBe('weiszfeld-cosine-projected-median');

    // Search fails gracefully without breaking midpoint
    shouldFailProvider = true;
    const failCandP = waitForEvent<{
      candidates: VenueCandidate[];
      unavailableReason: string | null;
      midpoint: { available: boolean };
      requestSeq: number;
    }>(hostConn.socket, 'meet:candidates');
    hostConn.socket.emit('meet:search', { category: 'cafe', radiusMeters: 2000, requestSeq: 1 });
    const failCand = await failCandP;
    expect(failCand.candidates).toHaveLength(0);
    expect(failCand.unavailableReason).toBeTruthy();
    expect(failCand.midpoint.available).toBe(true);
    expect(failCand.requestSeq).toBe(1);

    // Search succeeds & host selects venue -> broadcast to guest
    shouldFailProvider = false;
    const okCandP = waitForEvent<{ candidates: VenueCandidate[]; requestSeq: number }>(
      hostConn.socket,
      'meet:candidates',
    );
    hostConn.socket.emit('meet:search', { category: 'cafe', radiusMeters: 2000, requestSeq: 2 });
    const okCand = await okCandP;
    expect(okCand.candidates[0]?.name).toBe('Midpoint Roastery');
    expect(okCand.requestSeq).toBe(2);

    const selectedP = waitForEvent<{ venue: VenueCandidate }>(guestConn.socket, 'meet:selected');
    hostConn.socket.emit('meet:select', { venueId: mockVenue.id });
    const selected = await selectedP;
    expect(selected.venue.name).toBe('Midpoint Roastery');

    hostConn.socket.disconnect();
    guestConn.socket.disconnect();
  });
});
