import { z } from 'zod';
import {
  CONSENT_VERSION,
  RADAR_ALLOWED_THRESHOLDS_METERS,
  ROOM_ALLOWED_TTL_HOURS,
} from '../constants/index.js';

export const roomNameSchema = z
  .string()
  .trim()
  .min(2, 'Room name must be at least 2 characters')
  .max(60, 'Room name cannot exceed 60 characters');

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, 'Display name is required')
  .max(32, 'Display name cannot exceed 32 characters');

export const ttlHoursSchema = z
  .number()
  .int()
  .refine(
    (v): v is (typeof ROOM_ALLOWED_TTL_HOURS)[number] =>
      (ROOM_ALLOWED_TTL_HOURS as readonly number[]).includes(v),
    'Duration must be 4, 12, or 24 hours',
  );

export const radarThresholdSchema = z
  .number()
  .int()
  .refine(
    (v): v is (typeof RADAR_ALLOWED_THRESHOLDS_METERS)[number] =>
      (RADAR_ALLOWED_THRESHOLDS_METERS as readonly number[]).includes(v),
    'Radar threshold must be 4000 or 5000 meters',
  );

export const roomModeSchema = z.enum(['EVERYONE_TOGETHER', 'FIND_BEST_SPOT']);

export const createRoomSchema = z.object({
  name: roomNameSchema,
  hostDisplayName: displayNameSchema,
  mode: roomModeSchema.default('EVERYONE_TOGETHER'),
  ttlHours: ttlHoursSchema.default(12),
  radarThresholdMeters: radarThresholdSchema.default(5000),
});

export const joinRoomSchema = z.object({
  displayName: displayNameSchema,
});

export const shareStartSchema = z.object({
  consentVersion: z.literal(CONSENT_VERSION),
});

export const shareStopSchema = z.object({}).optional().default({});

export const locationUpdateSchema = z.object({
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  accuracy: z.number().finite().min(0).max(50_000),
  clientTimestamp: z.number().int().positive(),
  heading: z.number().finite().min(0).max(360).nullable().optional(),
  speed: z.number().finite().min(0).max(500).nullable().optional(),
});

export const radarAckSchema = z.object({
  alertId: z.string().min(1).max(128),
});

export const radarReasonSchema = z.object({
  alertId: z.string().min(1).max(128),
  reason: z.string().trim().min(1).max(200),
});

export const hostSetThresholdSchema = z.object({
  thresholdMeters: radarThresholdSchema,
});

export const hostRemoveSchema = z.object({
  participantId: z.string().min(1).max(128),
});

export const hostAnnounceSchema = z.object({
  message: z.string().trim().min(1).max(280),
});

export const venueCategoryFilterSchema = z.enum(['all', 'cafe', 'restaurant', 'park', 'transit']);

export const meetSearchSchema = z.object({
  category: venueCategoryFilterSchema.optional().default('all'),
  radiusMeters: z.number().int().min(500).max(5000).optional().default(2000),
  requestSeq: z.number().int().nonnegative().optional().default(0),
});

export const meetSelectSchema = z.object({
  venueId: z.string().min(1).max(256),
});

export const inviteTokenParamSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{16,64}$/, 'Invalid invitation token format');

export const roomIdParamSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{8,64}$/, 'Invalid room ID format');
