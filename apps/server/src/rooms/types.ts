import type {
  Announcement,
  LocationFix,
  MidpointState,
  ParticipantConnectionStatus,
  RadarAlert,
  RadarEngineState,
  RoomMode,
  RoomStatus,
  VenueCandidate,
} from '@yatra/shared';

export interface StoredPhoto {
  id: string;
  buffer: Buffer;
  mimeType: 'image/webp';
  updatedAt: number;
}

export interface InternalParticipant {
  id: string;
  displayName: string;
  isHost: boolean;
  color: string;
  participantSecretDigest: Buffer;
  connectionStatus: ParticipantConnectionStatus;
  socketId: string | null;
  disconnectedAt: number | null;
  sharingConsent: boolean;
  consentVersion: string | null;
  consentUpdatedAt: number | null;
  location: LocationFix | null;
  qualifyingFixesCount: number;
  lastLocationAcceptAt: number;
  photo: StoredPhoto | null;
  joinedAt: number;
  lastSeenAt: number;
}

export interface InternalRoom {
  id: string;
  name: string;
  mode: RoomMode;
  status: RoomStatus;
  createdAt: number;
  expiresAt: number;
  maxParticipants: number;
  radarThresholdMeters: number;
  hostParticipantId: string;
  hostSecretDigest: Buffer;
  inviteTokenDigestHex: string;
  participants: Map<string, InternalParticipant>;
  removedReasons: Map<string, 'LEFT_ROOM' | 'REMOVED'>;
  radarState: RadarEngineState;
  mainGroupParticipantIds: string[];
  alerts: RadarAlert[];
  midpoint: MidpointState;
  venueCandidates: Map<string, VenueCandidate>;
  selectedVenue: VenueCandidate | null;
  latestSearchSeq: number;
  announcements: Announcement[];
  emptySince: number | null;
  locationDirty: boolean;
}
