import express, { type Request, type Response, type Router } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import {
  createRoomSchema,
  inviteTokenParamSchema,
  joinRoomSchema,
  PHOTO_LIMITS,
  roomIdParamSchema,
} from '@yatra/shared';
import type { Server } from 'socket.io';
import type { AppEnv } from '../config/env.js';
import type { RoomStore } from '../rooms/store.js';
import { logEvent } from '../security/logger.js';
import { createRestLimiters } from '../security/rateLimit.js';

function getHeaderString(req: Request, name: string): string | undefined {
  const val = req.header(name);
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : undefined;
}

function getBearerSecret(req: Request): string | undefined {
  const auth = getHeaderString(req, 'authorization');
  if (!auth) return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(auth);
  return match?.[1]?.trim();
}

export function createApiRouter(params: {
  env: AppEnv;
  store: RoomStore;
  io: Server;
}): Router {
  const { env, store, io } = params;
  const router = express.Router();
  const { standardLimit, inviteAndJoinLimit } = createRestLimiters();

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: PHOTO_LIMITS.maxBytes,
      files: 1,
    },
  });

  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'yatra-server',
      uptimeSeconds: Math.round(process.uptime()),
      activeRooms: store.getAllRooms().length,
      venueProvider: env.VENUE_PROVIDER,
    });
  });

  router.post('/rooms', inviteAndJoinLimit, (req: Request, res: Response) => {
    const parsed = createRoomSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message ?? 'Invalid room payload',
      });
      return;
    }

    const created = store.createRoom({
      name: parsed.data.name,
      hostDisplayName: parsed.data.hostDisplayName,
      mode: parsed.data.mode,
      ttlHours: parsed.data.ttlHours,
      radarThresholdMeters: parsed.data.radarThresholdMeters,
    });

    logEvent('info', 'room_created', { roomId: created.roomId, mode: created.mode });
    res.status(201).json(created);
  });

  router.get('/invites/:token/preview', inviteAndJoinLimit, (req: Request, res: Response) => {
    const tokenParsed = inviteTokenParamSchema.safeParse(req.params.token);
    if (!tokenParsed.success) {
      res.status(400).json({ error: 'INVALID_INVITE', message: 'Invalid invitation link.' });
      return;
    }

    const preview = store.getRoomPreviewByInviteToken(tokenParsed.data);
    if (!preview) {
      res.status(404).json({
        error: 'INVITE_NOT_FOUND',
        message: 'Invitation link is invalid, expired, or rotated.',
      });
      return;
    }

    res.json(preview);
  });

  router.post('/invites/:token/join', inviteAndJoinLimit, (req: Request, res: Response) => {
    const tokenParsed = inviteTokenParamSchema.safeParse(req.params.token);
    if (!tokenParsed.success) {
      res.status(400).json({ error: 'INVALID_INVITE', message: 'Invalid invitation link.' });
      return;
    }

    const bodyParsed = joinRoomSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: bodyParsed.error.issues[0]?.message ?? 'Invalid display name',
      });
      return;
    }

    const joined = store.joinRoomByInviteToken(tokenParsed.data, bodyParsed.data.displayName);
    if (!joined.ok) {
      const status = joined.code === 'ROOM_FULL' ? 409 : joined.code === 'ROOM_ENDED' ? 410 : 404;
      res.status(status).json({ error: joined.code, message: joined.message });
      return;
    }

    const room = store.getRoom(joined.data.roomId);
    const participant = room?.participants.get(joined.data.participantId);
    if (room && participant) {
      io.to(room.id).emit(
        'participant:joined',
        store.toPublicParticipant(room.id, participant, Date.now()),
      );
    }

    logEvent('info', 'participant_joined', {
      roomId: joined.data.roomId,
      participantId: joined.data.participantId,
    });

    res.status(201).json(joined.data);
  });

  router.post('/rooms/:roomId/end', standardLimit, (req: Request, res: Response) => {
    const roomIdParsed = roomIdParamSchema.safeParse(req.params.roomId);
    if (!roomIdParsed.success) {
      res.status(400).json({ error: 'INVALID_ROOM_ID', message: 'Invalid room ID.' });
      return;
    }

    const hostSecret = getHeaderString(req, 'x-yatra-host-secret') ?? getBearerSecret(req);
    const auth = store.authenticateHost(roomIdParsed.data, hostSecret);
    if (!auth.ok) {
      res.status(auth.code === 'FORBIDDEN' ? 403 : 404).json({
        error: auth.code,
        message: auth.message,
      });
      return;
    }

    io.to(auth.room.id).emit('room:ended', { roomId: auth.room.id, reason: 'host_ended' });
    io.in(auth.room.id).disconnectSockets(true);
    store.endRoom(auth.room.id, 'ENDED');

    logEvent('info', 'room_ended', { roomId: auth.room.id, reason: 'host_ended' });
    res.json({ ok: true });
  });

  router.post('/rooms/:roomId/invite/rotate', standardLimit, (req: Request, res: Response) => {
    const roomIdParsed = roomIdParamSchema.safeParse(req.params.roomId);
    if (!roomIdParsed.success) {
      res.status(400).json({ error: 'INVALID_ROOM_ID', message: 'Invalid room ID.' });
      return;
    }

    const hostSecret = getHeaderString(req, 'x-yatra-host-secret') ?? getBearerSecret(req);
    const auth = store.authenticateHost(roomIdParsed.data, hostSecret);
    if (!auth.ok) {
      res.status(auth.code === 'FORBIDDEN' ? 403 : 404).json({
        error: auth.code,
        message: auth.message,
      });
      return;
    }

    const rotated = store.rotateInviteToken(auth.room);
    logEvent('info', 'invite_rotated', { roomId: auth.room.id });
    res.json(rotated);
  });

  router.post(
    '/rooms/:roomId/participants/me/photo',
    standardLimit,
    upload.single('photo'),
    async (req: Request, res: Response) => {
      const roomIdParsed = roomIdParamSchema.safeParse(req.params.roomId);
      if (!roomIdParsed.success) {
        res.status(400).json({ error: 'INVALID_ROOM_ID', message: 'Invalid room ID.' });
        return;
      }

      const participantId = getHeaderString(req, 'x-yatra-participant-id');
      const participantSecret = getBearerSecret(req);
      if (!participantId || !participantSecret) {
        res.status(401).json({ error: 'UNAUTHORIZED', message: 'Missing participant credentials.' });
        return;
      }

      const auth = store.authenticateParticipant(
        roomIdParsed.data,
        participantId,
        participantSecret,
      );
      if (!auth.ok) {
        res.status(401).json({ error: auth.code, message: auth.message });
        return;
      }

      if (!req.file?.buffer) {
        res.status(400).json({ error: 'MISSING_FILE', message: 'Please attach an image file.' });
        return;
      }

      try {
        const image = sharp(req.file.buffer, { failOn: 'error', limitInputPixels: 16_777_216 });
        const meta = await image.metadata();
        const allowedFormats = new Set(['jpeg', 'png', 'webp', 'avif', 'gif']);
        if (!meta.format || !allowedFormats.has(meta.format)) {
          res.status(400).json({
            error: 'UNSUPPORTED_IMAGE',
            message: 'Supported formats are JPEG, PNG, WebP, GIF, or AVIF.',
          });
          return;
        }
        if (
          (meta.width && meta.width > PHOTO_LIMITS.maxInputDimensionPx) ||
          (meta.height && meta.height > PHOTO_LIMITS.maxInputDimensionPx)
        ) {
          res.status(400).json({
            error: 'IMAGE_TOO_LARGE',
            message: `Image dimensions must be at most ${PHOTO_LIMITS.maxInputDimensionPx}px.`,
          });
          return;
        }

        // Re-encode and strip EXIF/metadata
        const processed = await image
          .rotate()
          .resize(PHOTO_LIMITS.outputSizePx, PHOTO_LIMITS.outputSizePx, {
            fit: 'cover',
            position: 'centre',
          })
          .webp({ quality: 82 })
          .toBuffer();

        const stored = store.setParticipantPhoto(auth.participant, processed);
        const pub = store.toPublicParticipant(auth.room.id, auth.participant, Date.now());
        io.to(auth.room.id).emit('participant:updated', pub);

        res.json({
          photoUrl: pub.photoUrl,
          photoId: stored.id,
        });
      } catch {
        res.status(400).json({
          error: 'INVALID_IMAGE',
          message: 'Could not decode uploaded image.',
        });
      }
    },
  );

  router.delete(
    '/rooms/:roomId/participants/me/photo',
    standardLimit,
    (req: Request, res: Response) => {
      const roomIdParsed = roomIdParamSchema.safeParse(req.params.roomId);
      if (!roomIdParsed.success) {
        res.status(400).json({ error: 'INVALID_ROOM_ID', message: 'Invalid room ID.' });
        return;
      }
      const participantId = getHeaderString(req, 'x-yatra-participant-id');
      const participantSecret = getBearerSecret(req);
      if (!participantId || !participantSecret) {
        res.status(401).json({ error: 'UNAUTHORIZED', message: 'Missing participant credentials.' });
        return;
      }

      const auth = store.authenticateParticipant(
        roomIdParsed.data,
        participantId,
        participantSecret,
      );
      if (!auth.ok) {
        res.status(401).json({ error: auth.code, message: auth.message });
        return;
      }

      store.clearParticipantPhoto(auth.participant);
      io.to(auth.room.id).emit(
        'participant:updated',
        store.toPublicParticipant(auth.room.id, auth.participant, Date.now()),
      );
      res.json({ ok: true });
    },
  );

  router.get(
    '/rooms/:roomId/participants/:targetId/photo',
    standardLimit,
    (req: Request, res: Response) => {
      const roomIdParsed = roomIdParamSchema.safeParse(req.params.roomId);
      if (!roomIdParsed.success) {
        res.status(400).json({ error: 'INVALID_ROOM_ID', message: 'Invalid room ID.' });
        return;
      }

      const participantId = getHeaderString(req, 'x-yatra-participant-id');
      const participantSecret = getBearerSecret(req);
      if (!participantId || !participantSecret) {
        res.status(401).json({ error: 'UNAUTHORIZED', message: 'Authentication required.' });
        return;
      }

      const auth = store.authenticateParticipant(
        roomIdParsed.data,
        participantId,
        participantSecret,
      );
      if (!auth.ok) {
        res.status(401).json({ error: auth.code, message: auth.message });
        return;
      }

      const targetId = String(req.params.targetId ?? '');
      const target = auth.room.participants.get(targetId);
      if (!target || !target.photo) {
        res.status(404).json({ error: 'PHOTO_NOT_FOUND', message: 'Profile photo not found.' });
        return;
      }

      res.setHeader('Content-Type', target.photo.mimeType);
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(target.photo.buffer);
    },
  );

  return router;
}
