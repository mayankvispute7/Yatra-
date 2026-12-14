import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import {
  hostAnnounceSchema,
  hostRemoveSchema,
  hostSetThresholdSchema,
  locationUpdateSchema,
  meetSearchSchema,
  meetSelectSchema,
  radarAckSchema,
  radarReasonSchema,
  shareStartSchema,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@yatra/shared';
import type { AppEnv } from '../config/env.js';
import type { VenueProvider } from '../providers/index.js';
import type { RoomStore } from '../rooms/store.js';
import { isOriginAllowed } from '../security/headers.js';
import { logEvent } from '../security/logger.js';
import { createSocketRateLimiter } from '../security/rateLimit.js';

interface SocketData {
  roomId: string;
  participantId: string;
  isVerifiedHost: boolean;
}

type YatraSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
export type YatraIO = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

export function createSocketServer(params: {
  httpServer: HttpServer;
  env: AppEnv;
  store: RoomStore;
  venueProvider: VenueProvider;
}): { io: YatraIO; stopRateLimiter: () => void } {
  const { httpServer, env, store, venueProvider } = params;
  const rateLimiter = createSocketRateLimiter(60_000);
  const eventBucket = rateLimiter.createBucket();
  const venueSearchBucket = rateLimiter.createBucket();

  const io: YatraIO = new Server(httpServer, {
    path: env.SOCKET_PATH,
    maxHttpBufferSize: 64 * 1024, // 64 KB cap per message
    cors: {
      origin: env.NODE_ENV === 'production' ? env.allowedOrigins : true,
      methods: ['GET', 'POST'],
    },
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;
      if (env.NODE_ENV === 'production') {
        if (!origin || !env.allowedOrigins.includes(origin)) {
          logEvent('warn', 'socket_origin_rejected', { origin: origin ?? 'missing' });
          callback('Origin not allowed', false);
          return;
        }
      } else if (origin && !isOriginAllowed(origin, env)) {
        logEvent('warn', 'socket_origin_rejected', { origin });
        callback('Origin not allowed', false);
        return;
      }
      callback(null, true);
    },
  });

  io.use((socket, next) => {
    const auth = socket.handshake.auth as Record<string, unknown> | undefined;
    const roomId = typeof auth?.roomId === 'string' ? auth.roomId : '';
    const participantId = typeof auth?.participantId === 'string' ? auth.participantId : '';
    const participantSecret =
      typeof auth?.participantSecret === 'string' ? auth.participantSecret : '';
    const hostSecret = typeof auth?.hostSecret === 'string' ? auth.hostSecret : undefined;

    if (!roomId || !participantId || !participantSecret) {
      next(new Error('UNAUTHORIZED'));
      return;
    }

    const result = store.authenticateParticipant(
      roomId,
      participantId,
      participantSecret,
      hostSecret,
    );
    if (!result.ok) {
      next(new Error(result.code));
      return;
    }

    socket.data = {
      roomId: result.room.id,
      participantId: result.participant.id,
      isVerifiedHost: result.isVerifiedHost,
    };
    next();
  });

  io.on('connection', (socket: YatraSocket) => {
    const { roomId, participantId, isVerifiedHost } = socket.data;
    const room = store.getRoom(roomId);
    const participant = room?.participants.get(participantId);

    if (!room || !participant) {
      socket.emit('room:gone', { roomId, message: 'Hangout is no longer active.' });
      socket.disconnect(true);
      return;
    }

    // Enforce single active socket per participant identity
    if (participant.socketId && participant.socketId !== socket.id) {
      const prevSocket = io.sockets.sockets.get(participant.socketId);
      if (prevSocket) {
        prevSocket.emit('error', {
          code: 'SESSION_REPLACED',
          message: 'Replaced by a newer connection.',
        });
        prevSocket.disconnect(true);
      }
    }

    const wasReconnecting = participant.connectionStatus !== 'CONNECTED';
    const now = Date.now();
    store.markSocketConnected(room, participant, socket.id, now);
    void socket.join(roomId);

    socket.emit('room:state', store.buildRoomSnapshot(room, participantId, now));
    if (wasReconnecting) {
      socket.to(roomId).emit(
        'participant:updated',
        store.toPublicParticipant(roomId, participant, now),
      );
    }

    const clientRateKey = `${socket.handshake.address}:${participantId}`;
    const checkRate = (maxPerMin = 120) => {
      if (!rateLimiter.allow(eventBucket, clientRateKey, maxPerMin)) {
        socket.emit('error', { code: 'RATE_LIMITED', message: 'Too many events.' });
        return false;
      }
      return true;
    };

    const getAuthContext = () => {
      const currentRoom = store.getRoom(roomId);
      const currentParticipant = currentRoom?.participants.get(participantId);
      if (!currentRoom || !currentParticipant || currentRoom.status !== 'ACTIVE') {
        socket.emit('room:gone', { roomId, message: 'Hangout has ended.' });
        return null;
      }
      return { room: currentRoom, participant: currentParticipant };
    };

    socket.on('share:start', (payload) => {
      if (!checkRate(30)) return;
      const parsed = shareStartSchema.safeParse(payload);
      if (!parsed.success) {
        socket.emit('error', { code: 'VALIDATION_ERROR', message: 'Invalid consent payload.' });
        return;
      }
      const ctx = getAuthContext();
      if (!ctx) return;
      const ts = Date.now();
      store.grantLocationConsent(ctx.room, ctx.participant, ts);
      io.to(roomId).emit(
        'participant:updated',
        store.toPublicParticipant(roomId, ctx.participant, ts),
      );
    });

    socket.on('share:stop', () => {
      if (!checkRate(30)) return;
      const ctx = getAuthContext();
      if (!ctx) return;
      const ts = Date.now();
      store.revokeLocationConsent(ctx.room, ctx.participant, ts);
      io.to(roomId).emit(
        'participant:updated',
        store.toPublicParticipant(roomId, ctx.participant, ts),
      );
      io.to(roomId).emit('loc:snapshot', {
        updates: store.buildLocationSnapshot(ctx.room, ts),
        midpoint: ctx.room.midpoint,
        serverTime: ts,
      });
      io.to(roomId).emit('radar:updated', {
        alerts: ctx.room.alerts,
        thresholdMeters: ctx.room.radarThresholdMeters,
        mainGroupParticipantIds: ctx.room.mainGroupParticipantIds,
      });
    });

    socket.on('loc:update', (payload) => {
      if (!checkRate(60)) return;
      const parsed = locationUpdateSchema.safeParse(payload);
      if (!parsed.success) {
        socket.emit('error', { code: 'VALIDATION_ERROR', message: 'Invalid location fix.' });
        return;
      }
      const ctx = getAuthContext();
      if (!ctx) return;
      const res = store.processLocationUpdate(ctx.room, ctx.participant, parsed.data, Date.now());
      if (!res.ok) {
        socket.emit('error', { code: res.code, message: res.message });
      }
    });

    socket.on('radar:ack', (payload) => {
      if (!checkRate(30)) return;
      const parsed = radarAckSchema.safeParse(payload);
      if (!parsed.success) {
        socket.emit('error', { code: 'VALIDATION_ERROR', message: 'Invalid acknowledgement.' });
        return;
      }
      const ctx = getAuthContext();
      if (!ctx) return;
      if (ctx.room.mode !== 'EVERYONE_TOGETHER') {
        socket.emit('error', {
          code: 'MODE_NOT_SUPPORTED',
          message: 'Radar is only active in Everyone Together rooms.',
        });
        return;
      }
      const res = store.acknowledgeAlert(ctx.room, ctx.participant, parsed.data.alertId);
      if (!res.ok) {
        socket.emit('error', { code: res.code, message: res.message });
        return;
      }
      io.to(roomId).emit('radar:updated', {
        alerts: ctx.room.alerts,
        thresholdMeters: ctx.room.radarThresholdMeters,
        mainGroupParticipantIds: ctx.room.mainGroupParticipantIds,
      });
    });

    socket.on('radar:reason', (payload) => {
      if (!checkRate(20)) return;
      const parsed = radarReasonSchema.safeParse(payload);
      if (!parsed.success) {
        socket.emit('error', { code: 'VALIDATION_ERROR', message: 'Invalid reason text.' });
        return;
      }
      const ctx = getAuthContext();
      if (!ctx) return;
      if (ctx.room.mode !== 'EVERYONE_TOGETHER') {
        socket.emit('error', {
          code: 'MODE_NOT_SUPPORTED',
          message: 'Radar is only active in Everyone Together rooms.',
        });
        return;
      }
      const res = store.setAlertReason(
        ctx.room,
        ctx.participant,
        parsed.data.alertId,
        parsed.data.reason,
      );
      if (!res.ok) {
        socket.emit('error', { code: res.code, message: res.message });
        return;
      }
      io.to(roomId).emit('radar:updated', {
        alerts: ctx.room.alerts,
        thresholdMeters: ctx.room.radarThresholdMeters,
        mainGroupParticipantIds: ctx.room.mainGroupParticipantIds,
      });
    });

    socket.on('host:setThreshold', (payload) => {
      if (!checkRate(20)) return;
      if (!isVerifiedHost) {
        socket.emit('error', { code: 'FORBIDDEN', message: 'Only the host can configure Radar.' });
        return;
      }
      const parsed = hostSetThresholdSchema.safeParse(payload);
      if (!parsed.success) {
        socket.emit('error', { code: 'VALIDATION_ERROR', message: 'Unsupported threshold.' });
        return;
      }
      const ctx = getAuthContext();
      if (!ctx || !ctx.participant.isHost) return;
      if (ctx.room.mode !== 'EVERYONE_TOGETHER') {
        socket.emit('error', {
          code: 'MODE_NOT_SUPPORTED',
          message: 'Radar threshold only applies to Everyone Together rooms.',
        });
        return;
      }
      ctx.room.radarThresholdMeters = parsed.data.thresholdMeters;
      const radarRes = store.evaluateRoomRadar(ctx.room, Date.now());
      io.to(roomId).emit('radar:updated', {
        alerts: radarRes.allAlerts,
        thresholdMeters: ctx.room.radarThresholdMeters,
        mainGroupParticipantIds: radarRes.mainGroupParticipantIds,
      });
    });

    socket.on('host:rotateInvite', () => {
      if (!checkRate(10)) return;
      if (!isVerifiedHost) {
        socket.emit('error', { code: 'FORBIDDEN', message: 'Host permission required.' });
        return;
      }
      const ctx = getAuthContext();
      if (!ctx || !ctx.participant.isHost) return;
      const rotated = store.rotateInviteToken(ctx.room);
      socket.emit('invite:rotated', rotated);
    });

    socket.on('host:remove', (payload) => {
      if (!checkRate(20)) return;
      if (!isVerifiedHost) {
        socket.emit('error', { code: 'FORBIDDEN', message: 'Host permission required.' });
        return;
      }
      const parsed = hostRemoveSchema.safeParse(payload);
      if (!parsed.success) {
        socket.emit('error', { code: 'VALIDATION_ERROR', message: 'Invalid participant ID.' });
        return;
      }
      const ctx = getAuthContext();
      if (!ctx || !ctx.participant.isHost) return;
      if (parsed.data.participantId === ctx.participant.id) {
        socket.emit('error', { code: 'INVALID_ACTION', message: 'Host cannot remove themselves.' });
        return;
      }

      const target = ctx.room.participants.get(parsed.data.participantId);
      if (!target) return;
      const targetSocketId = target.socketId;
      store.removeOrLeaveParticipant(ctx.room, target.id, 'REMOVED', Date.now());

      if (targetSocketId) {
        const targetSocket = io.sockets.sockets.get(targetSocketId);
        if (targetSocket) {
          targetSocket.emit('room:gone', {
            roomId,
            message: 'You were removed from this hangout by the host.',
          });
          targetSocket.disconnect(true);
        }
      }

      io.to(roomId).emit('participant:left', { participantId: target.id, reason: 'removed' });
      io.to(roomId).emit('radar:updated', {
        alerts: ctx.room.alerts,
        thresholdMeters: ctx.room.radarThresholdMeters,
        mainGroupParticipantIds: ctx.room.mainGroupParticipantIds,
      });
    });

    socket.on('host:announce', (payload) => {
      if (!checkRate(20)) return;
      if (!isVerifiedHost) {
        socket.emit('error', { code: 'FORBIDDEN', message: 'Host permission required.' });
        return;
      }
      const parsed = hostAnnounceSchema.safeParse(payload);
      if (!parsed.success) {
        socket.emit('error', { code: 'VALIDATION_ERROR', message: 'Announcement text required.' });
        return;
      }
      const ctx = getAuthContext();
      if (!ctx || !ctx.participant.isHost) return;
      const ann = store.addAnnouncement(ctx.room, ctx.participant.displayName, parsed.data.message);
      io.to(roomId).emit('host:announcement', ann);
    });

    socket.on('host:end', () => {
      if (!checkRate(10)) return;
      if (!isVerifiedHost) {
        socket.emit('error', { code: 'FORBIDDEN', message: 'Host permission required.' });
        return;
      }
      const ctx = getAuthContext();
      if (!ctx || !ctx.participant.isHost) return;
      io.to(roomId).emit('room:ended', { roomId, reason: 'host_ended' });
      io.in(roomId).disconnectSockets(true);
      store.endRoom(roomId, 'ENDED');
      logEvent('info', 'room_ended', { roomId, reason: 'host_ended' });
    });

    socket.on('meet:search', async (payload) => {
      if (!rateLimiter.allow(venueSearchBucket, clientRateKey, 12)) {
        socket.emit('error', {
          code: 'RATE_LIMITED',
          message: 'Please wait a moment before searching venues again.',
        });
        return;
      }
      const parsed = meetSearchSchema.safeParse(payload ?? {});
      if (!parsed.success) {
        socket.emit('error', { code: 'VALIDATION_ERROR', message: 'Invalid venue search query.' });
        return;
      }
      const ctx = getAuthContext();
      if (!ctx) return;

      const reqSeq = parsed.data.requestSeq ?? 0;
      ctx.room.latestSearchSeq = Math.max(ctx.room.latestSearchSeq + 1, reqSeq);
      const activeSeq = ctx.room.latestSearchSeq;

      const now = Date.now();
      const midpoint = store.recomputeMidpoint(ctx.room, now);
      io.to(roomId).emit('loc:snapshot', {
        updates: store.buildLocationSnapshot(ctx.room, now),
        midpoint,
        serverTime: now,
      });

      if (!midpoint.available || midpoint.lat === null || midpoint.lng === null) {
        socket.emit('meet:candidates', {
          candidates: [],
          provider: venueProvider.name,
          attribution: '',
          unavailableReason: midpoint.unavailableReason,
          midpoint,
          requestSeq: activeSeq,
        });
        return;
      }

      const result = await venueProvider.searchNearby({
        lat: midpoint.lat,
        lng: midpoint.lng,
        radiusMeters: parsed.data.radiusMeters,
        category: parsed.data.category,
      });

      // Drop stale response if a newer search superseded this one
      const latestRoom = store.getRoom(roomId);
      if (!latestRoom || latestRoom.status !== 'ACTIVE' || latestRoom.latestSearchSeq !== activeSeq) {
        return;
      }

      latestRoom.venueCandidates.clear();
      for (const c of result.candidates) {
        latestRoom.venueCandidates.set(c.id, c);
      }

      io.to(roomId).emit('meet:candidates', {
        ...result,
        midpoint,
        requestSeq: activeSeq,
      });
    });

    socket.on('meet:select', (payload) => {
      if (!checkRate(20)) return;
      if (!isVerifiedHost) {
        socket.emit('error', {
          code: 'FORBIDDEN',
          message: 'Only the host can select the group meeting venue.',
        });
        return;
      }
      const parsed = meetSelectSchema.safeParse(payload);
      if (!parsed.success) {
        socket.emit('error', { code: 'VALIDATION_ERROR', message: 'Invalid venue selection.' });
        return;
      }
      const ctx = getAuthContext();
      if (!ctx || !ctx.participant.isHost) return;

      const venue = ctx.room.venueCandidates.get(parsed.data.venueId);
      if (!venue) {
        socket.emit('error', {
          code: 'VENUE_NOT_FOUND',
          message: 'Selected venue is not in recent search results.',
        });
        return;
      }

      ctx.room.selectedVenue = venue;
      io.to(roomId).emit('meet:selected', {
        venue,
        selectedBy: ctx.participant.displayName,
      });
    });

    socket.on('participant:leave', () => {
      const ctx = getAuthContext();
      if (!ctx) return;
      if (ctx.participant.isHost) {
        socket.emit('error', {
          code: 'HOST_CANNOT_LEAVE',
          message: 'As host, end the hangout instead of leaving.',
        });
        return;
      }
      store.removeOrLeaveParticipant(ctx.room, participantId, 'LEFT_ROOM', Date.now());
      io.to(roomId).emit('participant:left', { participantId, reason: 'left' });
      io.to(roomId).emit('radar:updated', {
        alerts: ctx.room.alerts,
        thresholdMeters: ctx.room.radarThresholdMeters,
        mainGroupParticipantIds: ctx.room.mainGroupParticipantIds,
      });
      socket.disconnect(true);
    });

    socket.on('disconnect', () => {
      const currentRoom = store.getRoom(roomId);
      const currentParticipant = currentRoom?.participants.get(participantId);
      if (!currentRoom || !currentParticipant) return;
      // Ignore disconnect of an older replaced socket
      if (currentParticipant.socketId !== socket.id) return;

      const ts = Date.now();
      store.markSocketDisconnected(currentRoom, currentParticipant, ts);
      io.to(roomId).emit(
        'participant:updated',
        store.toPublicParticipant(roomId, currentParticipant, ts),
      );
    });
  });

  return {
    io,
    stopRateLimiter: rateLimiter.stop,
  };
}
