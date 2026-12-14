/*
 * Portions adapted from Converge (https://github.com/Naman-Devnani/Converge),
 * commit 6cf85c4, MIT License, Copyright (c) 2026 Naman Devnani.
 * See docs/THIRD_PARTY_NOTICES.md.
 */
import {
  classifyFreshness,
  computeGeometricMedian,
  CONSENT_VERSION,
  createInitialRadarState,
  DEFAULT_RADAR_CONFIG,
  evaluateRadarStep,
  isPlausibleMove,
  PARTICIPANT_COLORS,
  ROOM_MAX_PARTICIPANTS,
  ROOM_MIN_PARTICIPANTS,
  type Announcement,
  type CreateRoomResponse,
  type JoinRoomResponse,
  type LocationFix,
  type LocationSnapshotEntry,
  type MidpointExcludedParticipant,
  type MidpointState,
  type PublicParticipant,
  type RadarAlert,
  type RadarConfig,
  type RadarParticipantInput,
  type RoomMode,
  type RoomPreview,
  type RoomSnapshot,
} from '@yatra/shared';
import type { AppEnv } from '../config/env.js';
import {
  generateHostSecret,
  generateInviteToken,
  generateParticipantSecret,
  generateRandomId,
  hashSecret,
  hashSecretHex,
  verifySecretDigest,
} from '../security/tokens.js';
import type { InternalParticipant, InternalRoom, StoredPhoto } from './types.js';

const MIDPOINT_METHOD = 'weiszfeld-cosine-projected-median' as const;
const MIDPOINT_ASSUMPTIONS =
  'Straight-line geometric median in cosine-scaled local coordinates; minimizes sum of straight-line distances, not road travel time.';

const HOUR_MS = 60 * 60 * 1000;

export class RoomStore {
  private readonly rooms = new Map<string, InternalRoom>();
  private readonly inviteIndex = new Map<string, string>(); // inviteDigestHex -> roomId
  private readonly env: AppEnv;

  constructor(env: AppEnv) {
    this.env = env;
  }

  private getRadarConfig(room: InternalRoom): RadarConfig {
    return {
      ...DEFAULT_RADAR_CONFIG,
      thresholdMeters: room.radarThresholdMeters,
      raiseDwellMs: this.env.RADAR_RAISE_DWELL_SECONDS * 1000,
      clearDwellMs: this.env.RADAR_CLEAR_DWELL_SECONDS * 1000,
      maxAccuracyMeters: this.env.RADAR_MAX_ACCURACY_METERS,
      maxFixAgeMs: this.env.RADAR_MAX_FIX_AGE_SECONDS * 1000,
    };
  }

  private nextColor(room: InternalRoom): string {
    const used = new Set(Array.from(room.participants.values()).map((p) => p.color));
    return (
      PARTICIPANT_COLORS.find((c) => !used.has(c)) ??
      PARTICIPANT_COLORS[room.participants.size % PARTICIPANT_COLORS.length]!
    );
  }

  public toPublicParticipant(
    roomId: string,
    p: InternalParticipant,
    now: number,
  ): PublicParticipant {
    const freshness = classifyFreshness(
      p.location?.receivedAt ?? null,
      now,
      p.sharingConsent,
    );

    return {
      id: p.id,
      displayName: p.displayName,
      isHost: p.isHost,
      color: p.color,
      hasPhoto: p.photo !== null,
      photoUrl: p.photo
        ? `/api/rooms/${roomId}/participants/${p.id}/photo?v=${p.photo.id}`
        : null,
      connectionStatus: p.connectionStatus,
      sharingConsent: p.sharingConsent,
      consentUpdatedAt: p.consentUpdatedAt,
      freshness,
      location:
        p.sharingConsent && p.location
          ? {
              lat: p.location.lat,
              lng: p.location.lng,
              accuracy: p.location.accuracy,
              receivedAt: p.location.receivedAt,
              heading: p.location.heading ?? null,
              speed: p.location.speed ?? null,
            }
          : null,
      joinedAt: p.joinedAt,
      lastSeenAt: p.lastSeenAt,
    };
  }

  public createRoom(params: {
    name: string;
    hostDisplayName: string;
    mode?: RoomMode;
    ttlHours?: number;
    radarThresholdMeters?: number;
    now?: number;
  }): CreateRoomResponse {
    const now = params.now ?? Date.now();
    const roomId = generateRandomId(12);
    const mode: RoomMode = params.mode ?? 'EVERYONE_TOGETHER';
    const inviteToken = generateInviteToken();
    const inviteTokenDigestHex = hashSecretHex(inviteToken);
    const hostSecret = generateHostSecret();
    const hostParticipantId = generateRandomId(10);
    const hostParticipantSecret = generateParticipantSecret();

    const rawTtl = Number(params.ttlHours ?? this.env.ROOM_DEFAULT_TTL_HOURS);
    const ttlHours = Number.isFinite(rawTtl)
      ? Math.min(Math.max(rawTtl, 4), 24)
      : this.env.ROOM_DEFAULT_TTL_HOURS;

    const maxParticipants = Math.min(
      Math.max(this.env.ROOM_MAX_PARTICIPANTS, ROOM_MIN_PARTICIPANTS),
      ROOM_MAX_PARTICIPANTS,
    );

    const radarThresholdMeters = params.radarThresholdMeters ?? this.env.RADAR_DEFAULT_THRESHOLD_METERS;

    const hostParticipant: InternalParticipant = {
      id: hostParticipantId,
      displayName: params.hostDisplayName.trim().slice(0, 32),
      isHost: true,
      color: PARTICIPANT_COLORS[0]!,
      participantSecretDigest: hashSecret(hostParticipantSecret),
      connectionStatus: 'RECONNECTING',
      socketId: null,
      disconnectedAt: null,
      sharingConsent: false,
      consentVersion: null,
      consentUpdatedAt: null,
      location: null,
      qualifyingFixesCount: 0,
      lastLocationAcceptAt: 0,
      photo: null,
      joinedAt: now,
      lastSeenAt: now,
    };

    const room: InternalRoom = {
      id: roomId,
      name: params.name.trim().slice(0, 60),
      mode,
      status: 'ACTIVE',
      createdAt: now,
      expiresAt: now + ttlHours * HOUR_MS,
      maxParticipants,
      radarThresholdMeters,
      hostParticipantId,
      hostSecretDigest: hashSecret(hostSecret),
      inviteTokenDigestHex,
      participants: new Map([[hostParticipantId, hostParticipant]]),
      removedReasons: new Map(),
      radarState: createInitialRadarState(),
      mainGroupParticipantIds: [],
      alerts: [],
      midpoint: {
        available: false,
        lat: null,
        lng: null,
        contributingCount: 0,
        contributingParticipantIds: [],
        excludedCount: 1,
        excludedParticipants: [
          {
            participantId: hostParticipantId,
            displayName: hostParticipant.displayName,
            reason: 'NOT_SHARING',
          },
        ],
        updatedAt: null,
        method: MIDPOINT_METHOD,
        assumptions: MIDPOINT_ASSUMPTIONS,
        unavailableReason:
          'At least 2 participants sharing recent locations are needed to calculate a geographic meeting point.',
      },
      venueCandidates: new Map(),
      selectedVenue: null,
      latestSearchSeq: 0,
      announcements: [],
      emptySince: null,
      locationDirty: false,
    };

    this.rooms.set(roomId, room);
    this.inviteIndex.set(inviteTokenDigestHex, roomId);

    const invitePath = `/join/${inviteToken}`;
    return {
      roomId,
      name: room.name,
      mode: room.mode,
      inviteToken,
      invitePath,
      inviteUrl: `${this.env.publicWebUrl}${invitePath}`,
      hostSecret,
      participantId: hostParticipantId,
      participantSecret: hostParticipantSecret,
      expiresAt: room.expiresAt,
      radarThresholdMeters: room.radarThresholdMeters,
    };
  }

  public getRoom(roomId: string): InternalRoom | undefined {
    return this.rooms.get(roomId);
  }

  public getAllRooms(): InternalRoom[] {
    return Array.from(this.rooms.values());
  }

  public getRoomByInviteToken(inviteToken: string): InternalRoom | undefined {
    const digestHex = hashSecretHex(inviteToken);
    const roomId = this.inviteIndex.get(digestHex);
    if (!roomId) return undefined;
    return this.rooms.get(roomId);
  }

  public getRoomPreviewByInviteToken(inviteToken: string, now = Date.now()): RoomPreview | null {
    const room = this.getRoomByInviteToken(inviteToken);
    if (!room) return null;
    if (now >= room.expiresAt) {
      room.status = 'EXPIRED';
    }
    return {
      roomId: room.id,
      name: room.name,
      mode: room.mode,
      status: room.status,
      participantCount: room.participants.size,
      maxParticipants: room.maxParticipants,
      expiresAt: room.expiresAt,
      radarThresholdMeters: room.radarThresholdMeters,
    };
  }

  public joinRoomByInviteToken(
    inviteToken: string,
    displayName: string,
    now = Date.now(),
  ): { ok: true; data: JoinRoomResponse } | { ok: false; code: string; message: string } {
    const room = this.getRoomByInviteToken(inviteToken);
    if (!room) {
      return { ok: false, code: 'INVITE_NOT_FOUND', message: 'Invitation link is invalid or revoked.' };
    }
    if (now >= room.expiresAt) {
      room.status = 'EXPIRED';
    }
    if (room.status !== 'ACTIVE') {
      return { ok: false, code: 'ROOM_ENDED', message: 'This hangout has ended or expired.' };
    }
    if (room.participants.size >= room.maxParticipants) {
      return { ok: false, code: 'ROOM_FULL', message: 'This hangout has reached its participant limit.' };
    }

    const participantId = generateRandomId(10);
    const participantSecret = generateParticipantSecret();

    const participant: InternalParticipant = {
      id: participantId,
      displayName: displayName.trim().slice(0, 32),
      isHost: false,
      color: this.nextColor(room),
      participantSecretDigest: hashSecret(participantSecret),
      connectionStatus: 'RECONNECTING',
      socketId: null,
      disconnectedAt: null,
      sharingConsent: false,
      consentVersion: null,
      consentUpdatedAt: null,
      location: null,
      qualifyingFixesCount: 0,
      lastLocationAcceptAt: 0,
      photo: null,
      joinedAt: now,
      lastSeenAt: now,
    };

    room.participants.set(participantId, participant);
    room.emptySince = null;

    return {
      ok: true,
      data: {
        roomId: room.id,
        name: room.name,
        mode: room.mode,
        participantId,
        participantSecret,
        expiresAt: room.expiresAt,
        radarThresholdMeters: room.radarThresholdMeters,
      },
    };
  }

  public authenticateParticipant(
    roomId: string,
    participantId: string,
    participantSecret: string | undefined | null,
    hostSecret?: string | undefined | null,
    now = Date.now(),
  ):
    | { ok: true; room: InternalRoom; participant: InternalParticipant; isVerifiedHost: boolean }
    | { ok: false; code: string; message: string } {
    const room = this.rooms.get(roomId);
    if (!room) {
      return { ok: false, code: 'ROOM_NOT_FOUND', message: 'Hangout not found or already closed.' };
    }
    if (now >= room.expiresAt) {
      room.status = 'EXPIRED';
    }
    if (room.status !== 'ACTIVE') {
      return { ok: false, code: 'ROOM_ENDED', message: 'This hangout has ended or expired.' };
    }

    const participant = room.participants.get(participantId);
    if (!participant) {
      return { ok: false, code: 'UNAUTHORIZED', message: 'Participant is not a member of this room.' };
    }

    if (!verifySecretDigest(participantSecret, participant.participantSecretDigest)) {
      return { ok: false, code: 'UNAUTHORIZED', message: 'Invalid participant credential.' };
    }

    const isVerifiedHost =
      participant.isHost &&
      participant.id === room.hostParticipantId &&
      verifySecretDigest(hostSecret, room.hostSecretDigest);

    return { ok: true, room, participant, isVerifiedHost };
  }

  public authenticateHost(
    roomId: string,
    hostSecret: string | undefined | null,
    now = Date.now(),
  ): { ok: true; room: InternalRoom } | { ok: false; code: string; message: string } {
    const room = this.rooms.get(roomId);
    if (!room) {
      return { ok: false, code: 'ROOM_NOT_FOUND', message: 'Hangout not found or already closed.' };
    }
    if (now >= room.expiresAt) {
      room.status = 'EXPIRED';
    }
    if (room.status !== 'ACTIVE') {
      return { ok: false, code: 'ROOM_ENDED', message: 'This hangout has ended or expired.' };
    }
    if (!verifySecretDigest(hostSecret, room.hostSecretDigest)) {
      return { ok: false, code: 'FORBIDDEN', message: 'Host authorization failed.' };
    }
    return { ok: true, room };
  }

  public rotateInviteToken(room: InternalRoom): {
    inviteToken: string;
    invitePath: string;
    inviteUrl: string;
  } {
    this.inviteIndex.delete(room.inviteTokenDigestHex);
    const inviteToken = generateInviteToken();
    const inviteTokenDigestHex = hashSecretHex(inviteToken);
    room.inviteTokenDigestHex = inviteTokenDigestHex;
    this.inviteIndex.set(inviteTokenDigestHex, room.id);
    const invitePath = `/join/${inviteToken}`;
    return {
      inviteToken,
      invitePath,
      inviteUrl: `${this.env.publicWebUrl}${invitePath}`,
    };
  }

  public endRoom(roomId: string, reason: 'ENDED' | 'EXPIRED' = 'ENDED'): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    room.status = reason;
    this.inviteIndex.delete(room.inviteTokenDigestHex);
    for (const p of room.participants.values()) {
      p.location = null;
      p.sharingConsent = false;
      if (p.photo) {
        p.photo.buffer.fill(0);
        p.photo = null;
      }
    }
    room.participants.clear();
    room.venueCandidates.clear();
    room.alerts = [];
    this.rooms.delete(roomId);
  }

  public markSocketConnected(
    room: InternalRoom,
    participant: InternalParticipant,
    socketId: string,
    now = Date.now(),
  ): void {
    participant.socketId = socketId;
    participant.connectionStatus = 'CONNECTED';
    participant.disconnectedAt = null;
    participant.lastSeenAt = now;
    room.emptySince = null;
  }

  public markSocketDisconnected(
    room: InternalRoom,
    participant: InternalParticipant,
    now = Date.now(),
  ): void {
    participant.socketId = null;
    participant.connectionStatus = 'RECONNECTING';
    participant.disconnectedAt = now;
    participant.lastSeenAt = now;

    const anyConnected = Array.from(room.participants.values()).some(
      (p) => p.connectionStatus === 'CONNECTED',
    );
    if (!anyConnected) {
      room.emptySince = now;
    }
  }

  public removeOrLeaveParticipant(
    room: InternalRoom,
    participantId: string,
    reason: 'LEFT_ROOM' | 'REMOVED',
    now = Date.now(),
  ): boolean {
    const participant = room.participants.get(participantId);
    if (!participant) return false;
    participant.location = null;
    participant.sharingConsent = false;
    if (participant.photo) {
      participant.photo.buffer.fill(0);
      participant.photo = null;
    }
    room.participants.delete(participantId);
    room.removedReasons.set(participantId, reason);
    room.locationDirty = true;

    const anyConnected = Array.from(room.participants.values()).some(
      (p) => p.connectionStatus === 'CONNECTED',
    );
    if (!anyConnected) {
      room.emptySince = now;
    }

    this.recomputeMidpoint(room, now);
    this.evaluateRoomRadar(room, now);
    return true;
  }

  public grantLocationConsent(
    room: InternalRoom,
    participant: InternalParticipant,
    now = Date.now(),
  ): void {
    participant.sharingConsent = true;
    participant.consentVersion = CONSENT_VERSION;
    participant.consentUpdatedAt = now;
    participant.lastSeenAt = now;
  }

  public revokeLocationConsent(
    room: InternalRoom,
    participant: InternalParticipant,
    now = Date.now(),
  ): void {
    participant.sharingConsent = false;
    participant.consentUpdatedAt = now;
    participant.location = null;
    participant.qualifyingFixesCount = 0;
    participant.lastSeenAt = now;
    room.locationDirty = true;
    this.recomputeMidpoint(room, now);
    this.evaluateRoomRadar(room, now);
  }

  public processLocationUpdate(
    room: InternalRoom,
    participant: InternalParticipant,
    payload: {
      lat: number;
      lng: number;
      accuracy: number;
      clientTimestamp: number;
      heading?: number | null;
      speed?: number | null;
    },
    now = Date.now(),
  ): { ok: true } | { ok: false; code: string; message: string } {
    if (!participant.sharingConsent) {
      return {
        ok: false,
        code: 'CONSENT_REQUIRED',
        message: 'Location sharing consent is not active.',
      };
    }

    // Enforce server-side update throttle (2500ms floor for 3s policy)
    if (now - participant.lastLocationAcceptAt < 2500) {
      return {
        ok: false,
        code: 'RATE_LIMITED',
        message: 'Location updates sent too frequently.',
      };
    }

    // Reject implausible client timestamps (>60s in future or >5m old)
    if (payload.clientTimestamp > now + 60_000 || now - payload.clientTimestamp > 300_000) {
      return {
        ok: false,
        code: 'INVALID_TIMESTAMP',
        message: 'Location fix timestamp is stale or implausible.',
      };
    }

    const nextFix: LocationFix = {
      lat: payload.lat,
      lng: payload.lng,
      accuracy: payload.accuracy,
      clientTimestamp: payload.clientTimestamp,
      receivedAt: now,
      heading: payload.heading ?? null,
      speed: payload.speed ?? null,
    };

    if (
      participant.location &&
      !isPlausibleMove(participant.location, nextFix, this.env.RADAR_MAX_SPEED_KMH)
    ) {
      return {
        ok: false,
        code: 'IMPLAUSIBLE_MOVE',
        message: 'Location jump exceeded plausibility threshold.',
      };
    }

    participant.location = nextFix;
    participant.lastLocationAcceptAt = now;
    participant.lastSeenAt = now;
    if (nextFix.accuracy <= this.env.RADAR_MAX_ACCURACY_METERS) {
      participant.qualifyingFixesCount++;
    }
    room.locationDirty = true;

    this.recomputeMidpoint(room, now);
    return { ok: true };
  }

  public setParticipantPhoto(
    participant: InternalParticipant,
    buffer: Buffer,
    now = Date.now(),
  ): StoredPhoto {
    if (participant.photo) {
      participant.photo.buffer.fill(0);
    }
    const photo: StoredPhoto = {
      id: generateRandomId(8),
      buffer,
      mimeType: 'image/webp',
      updatedAt: now,
    };
    participant.photo = photo;
    return photo;
  }

  public clearParticipantPhoto(participant: InternalParticipant): void {
    if (participant.photo) {
      participant.photo.buffer.fill(0);
      participant.photo = null;
    }
  }

  public recomputeMidpoint(room: InternalRoom, now = Date.now()): MidpointState {
    const eligiblePoints: Array<{ lat: number; lng: number }> = [];
    const contributingParticipantIds: string[] = [];
    const excludedParticipants: MidpointExcludedParticipant[] = [];
    const seen = new Set<string>();

    for (const p of room.participants.values()) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);

      if (!p.sharingConsent) {
        excludedParticipants.push({
          participantId: p.id,
          displayName: p.displayName,
          reason: 'NOT_SHARING',
        });
        continue;
      }
      if (p.connectionStatus === 'OFFLINE') {
        excludedParticipants.push({
          participantId: p.id,
          displayName: p.displayName,
          reason: 'OFFLINE',
        });
        continue;
      }
      if (!p.location) {
        excludedParticipants.push({
          participantId: p.id,
          displayName: p.displayName,
          reason: 'NO_FIX_YET',
        });
        continue;
      }
      if (p.location.accuracy > this.env.RADAR_MAX_ACCURACY_METERS) {
        excludedParticipants.push({
          participantId: p.id,
          displayName: p.displayName,
          reason: 'LOW_ACCURACY',
        });
        continue;
      }

      const freshness = classifyFreshness(p.location.receivedAt, now, p.sharingConsent);
      if (freshness === 'LIVE' || freshness === 'RECENT') {
        eligiblePoints.push({ lat: p.location.lat, lng: p.location.lng });
        contributingParticipantIds.push(p.id);
      } else {
        excludedParticipants.push({
          participantId: p.id,
          displayName: p.displayName,
          reason: 'STALE_OR_LOST',
        });
      }
    }

    if (eligiblePoints.length < 2) {
      room.midpoint = {
        available: false,
        lat: null,
        lng: null,
        contributingCount: eligiblePoints.length,
        contributingParticipantIds,
        excludedCount: excludedParticipants.length,
        excludedParticipants,
        updatedAt: now,
        method: MIDPOINT_METHOD,
        assumptions: MIDPOINT_ASSUMPTIONS,
        unavailableReason:
          'At least 2 participants sharing recent locations are needed to calculate a geographic meeting point.',
      };
      return room.midpoint;
    }

    const median = computeGeometricMedian(eligiblePoints);
    if (!median) {
      room.midpoint = {
        available: false,
        lat: null,
        lng: null,
        contributingCount: 0,
        contributingParticipantIds: [],
        excludedCount: room.participants.size,
        excludedParticipants,
        updatedAt: now,
        method: MIDPOINT_METHOD,
        assumptions: MIDPOINT_ASSUMPTIONS,
        unavailableReason: 'Could not compute meeting point from current coordinates.',
      };
      return room.midpoint;
    }

    room.midpoint = {
      available: true,
      lat: median.lat,
      lng: median.lng,
      contributingCount: eligiblePoints.length,
      contributingParticipantIds,
      excludedCount: excludedParticipants.length,
      excludedParticipants,
      updatedAt: now,
      method: median.method,
      assumptions: MIDPOINT_ASSUMPTIONS,
      unavailableReason: null,
    };
    return room.midpoint;
  }

  public evaluateRoomRadar(room: InternalRoom, now = Date.now()) {
    if (room.mode !== 'EVERYONE_TOGETHER') {
      room.alerts = [];
      room.mainGroupParticipantIds = [];
      room.removedReasons.clear();
      return {
        state: room.radarState,
        mainGroupParticipantIds: [],
        eligibleParticipantIds: [],
        clusters: [],
        raisedAlerts: [],
        recoveredAlerts: [],
        updatedAlerts: [],
        allAlerts: [],
      };
    }

    const inputs: RadarParticipantInput[] = [];

    for (const p of room.participants.values()) {
      inputs.push({
        id: p.id,
        displayName: p.displayName,
        isHost: p.isHost,
        joinedAt: p.joinedAt,
        connectionStatus: p.connectionStatus,
        sharingConsent: p.sharingConsent,
        qualifyingFixesCount: p.qualifyingFixesCount,
        location: p.location,
      });
    }

    for (const [removedId, reason] of room.removedReasons.entries()) {
      if (room.radarState.alerts[removedId]) {
        inputs.push({
          id: removedId,
          displayName: room.radarState.alerts[removedId]!.participantName,
          isHost: false,
          joinedAt: now,
          connectionStatus: 'OFFLINE',
          sharingConsent: false,
          qualifyingFixesCount: 0,
          location: null,
          removedOrLeftReason: reason,
        });
      }
    }

    const result = evaluateRadarStep(inputs, room.radarState, now, this.getRadarConfig(room));
    room.radarState = result.state;
    room.mainGroupParticipantIds = result.mainGroupParticipantIds;
    room.alerts = result.allAlerts;
    room.removedReasons.clear();

    return result;
  }

  public acknowledgeAlert(
    room: InternalRoom,
    participant: InternalParticipant,
    alertId: string,
    now = Date.now(),
  ): { ok: true; alert: RadarAlert } | { ok: false; code: string; message: string } {
    const alert = room.radarState.alerts[participant.id];
    const targetAlert =
      alert && alert.id === alertId
        ? alert
        : participant.isHost
          ? Object.values(room.radarState.alerts).find((a) => a.id === alertId)
          : undefined;

    if (!targetAlert || targetAlert.status === 'RESOLVED' || targetAlert.status === 'PENDING') {
      return { ok: false, code: 'ALERT_NOT_FOUND', message: 'Active Radar alert not found.' };
    }

    targetAlert.acknowledgedAt = now;
    targetAlert.acknowledgedBy = participant.displayName;
    targetAlert.updatedAt = now;
    if (targetAlert.status === 'ACTIVE') {
      targetAlert.status = 'ACKNOWLEDGED';
    }
    room.alerts = Object.values(room.radarState.alerts)
      .filter((a) => a.status !== 'PENDING')
      .sort((a, b) => b.updatedAt - a.updatedAt);

    return { ok: true, alert: { ...targetAlert } };
  }

  public setAlertReason(
    room: InternalRoom,
    participant: InternalParticipant,
    alertId: string,
    reason: string,
    now = Date.now(),
  ): { ok: true; alert: RadarAlert } | { ok: false; code: string; message: string } {
    const alert = room.radarState.alerts[participant.id];
    if (!alert || alert.id !== alertId || alert.status === 'RESOLVED' || alert.status === 'PENDING') {
      return {
        ok: false,
        code: 'ALERT_NOT_FOUND',
        message: 'Only the affected participant can attach a reason to an active alert.',
      };
    }

    alert.reason = reason.trim().slice(0, 200);
    alert.updatedAt = now;
    if (!alert.acknowledgedAt) {
      alert.acknowledgedAt = now;
      alert.acknowledgedBy = participant.displayName;
    }
    if (alert.status === 'ACTIVE') {
      alert.status = 'ACKNOWLEDGED';
    }
    room.alerts = Object.values(room.radarState.alerts)
      .filter((a) => a.status !== 'PENDING')
      .sort((a, b) => b.updatedAt - a.updatedAt);

    return { ok: true, alert: { ...alert } };
  }

  public addAnnouncement(
    room: InternalRoom,
    authorName: string,
    message: string,
    now = Date.now(),
  ): Announcement {
    const announcement: Announcement = {
      id: generateRandomId(8),
      message: message.trim().slice(0, 280),
      createdAt: now,
      authorName,
    };
    room.announcements.unshift(announcement);
    if (room.announcements.length > 25) {
      room.announcements.length = 25;
    }
    return announcement;
  }

  public buildLocationSnapshot(room: InternalRoom, now = Date.now()): LocationSnapshotEntry[] {
    return Array.from(room.participants.values()).map((p) => ({
      participantId: p.id,
      sharingConsent: p.sharingConsent,
      freshness: classifyFreshness(p.location?.receivedAt ?? null, now, p.sharingConsent),
      location:
        p.sharingConsent && p.location
          ? {
              lat: p.location.lat,
              lng: p.location.lng,
              accuracy: p.location.accuracy,
              receivedAt: p.location.receivedAt,
              heading: p.location.heading ?? null,
              speed: p.location.speed ?? null,
            }
          : null,
    }));
  }

  public buildRoomSnapshot(
    room: InternalRoom,
    forParticipantId: string,
    now = Date.now(),
  ): RoomSnapshot {
    const me = room.participants.get(forParticipantId);
    return {
      roomId: room.id,
      name: room.name,
      mode: room.mode,
      status: room.status,
      createdAt: room.createdAt,
      expiresAt: room.expiresAt,
      maxParticipants: room.maxParticipants,
      radarThresholdMeters: room.radarThresholdMeters,
      participants: Array.from(room.participants.values()).map((p) =>
        this.toPublicParticipant(room.id, p, now),
      ),
      alerts: room.alerts,
      midpoint: room.midpoint,
      selectedVenue: room.selectedVenue,
      announcements: room.announcements,
      me: {
        participantId: forParticipantId,
        isHost: me?.isHost ?? false,
      },
    };
  }
}
