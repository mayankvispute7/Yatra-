import type { z } from 'zod';
import type {
  hostAnnounceSchema,
  hostRemoveSchema,
  hostSetThresholdSchema,
  locationUpdateSchema,
  meetSearchSchema,
  meetSelectSchema,
  radarAckSchema,
  radarReasonSchema,
  shareStartSchema,
} from '../schemas/index.js';
import type {
  Announcement,
  LocationSnapshotEntry,
  MidpointState,
  PublicParticipant,
  RadarAlert,
  RoomSnapshot,
  VenueCandidate,
} from '../types/index.js';

export type ShareStartPayload = z.infer<typeof shareStartSchema>;
export type LocationUpdatePayload = z.infer<typeof locationUpdateSchema>;
export type RadarAckPayload = z.infer<typeof radarAckSchema>;
export type RadarReasonPayload = z.infer<typeof radarReasonSchema>;
export type HostSetThresholdPayload = z.infer<typeof hostSetThresholdSchema>;
export type HostRemovePayload = z.infer<typeof hostRemoveSchema>;
export type HostAnnouncePayload = z.infer<typeof hostAnnounceSchema>;
export type MeetSearchPayload = z.infer<typeof meetSearchSchema>;
export type MeetSelectPayload = z.infer<typeof meetSelectSchema>;

export interface SocketErrorPayload {
  code: string;
  message: string;
}

export interface ClientToServerEvents {
  'share:start': (payload: ShareStartPayload) => void;
  'share:stop': () => void;
  'loc:update': (payload: LocationUpdatePayload) => void;
  'radar:ack': (payload: RadarAckPayload) => void;
  'radar:reason': (payload: RadarReasonPayload) => void;
  'host:setThreshold': (payload: HostSetThresholdPayload) => void;
  'host:rotateInvite': () => void;
  'host:remove': (payload: HostRemovePayload) => void;
  'host:announce': (payload: HostAnnouncePayload) => void;
  'host:end': () => void;
  'meet:search': (payload: MeetSearchPayload) => void;
  'meet:select': (payload: MeetSelectPayload) => void;
  'participant:leave': () => void;
}

export interface ServerToClientEvents {
  'room:state': (snapshot: RoomSnapshot) => void;
  'participant:joined': (participant: PublicParticipant) => void;
  'participant:updated': (participant: PublicParticipant) => void;
  'participant:left': (payload: { participantId: string; reason: 'left' | 'removed' | 'expired' }) => void;
  'loc:snapshot': (payload: {
    updates: LocationSnapshotEntry[];
    midpoint: MidpointState;
    serverTime: number;
  }) => void;
  'radar:alert': (alert: RadarAlert) => void;
  'radar:updated': (payload: {
    alerts: RadarAlert[];
    thresholdMeters: number;
    mainGroupParticipantIds: string[];
  }) => void;
  'radar:recovered': (alert: RadarAlert) => void;
  'meet:candidates': (payload: {
    candidates: VenueCandidate[];
    provider: 'overpass' | 'google' | 'none';
    attribution: string;
    unavailableReason: string | null;
    midpoint: MidpointState;
    requestSeq: number;
  }) => void;
  'meet:selected': (payload: { venue: VenueCandidate | null; selectedBy: string }) => void;
  'host:announcement': (announcement: Announcement) => void;
  'invite:rotated': (payload: { inviteToken: string; invitePath: string; inviteUrl: string }) => void;
  'room:ended': (payload: { roomId: string; reason: 'host_ended' | 'expired' | 'idle' }) => void;
  'room:gone': (payload: { roomId: string; message: string }) => void;
  error: (payload: SocketErrorPayload) => void;
}
