export type RoomMode = 'EVERYONE_TOGETHER' | 'FIND_BEST_SPOT';

export type RoomStatus = 'ACTIVE' | 'ENDING' | 'ENDED' | 'EXPIRED';

export type ParticipantConnectionStatus = 'CONNECTED' | 'RECONNECTING' | 'OFFLINE';

export type LocationFreshness = 'LIVE' | 'RECENT' | 'STALE' | 'LOST' | 'NONE';

export type RadarAlertStatus =
  | 'PENDING'
  | 'ACTIVE'
  | 'ACKNOWLEDGED'
  | 'RECOVERING'
  | 'RESOLVED'
  | 'UNAVAILABLE';

export type RadarResolutionReason =
  | 'RETURNED'
  | 'STOPPED_SHARING'
  | 'LEFT_ROOM'
  | 'REMOVED'
  | null;

export interface LocationFix {
  lat: number;
  lng: number;
  accuracy: number;
  clientTimestamp: number;
  receivedAt: number;
  heading?: number | null;
  speed?: number | null;
}

export interface PublicLocation {
  lat: number;
  lng: number;
  accuracy: number;
  receivedAt: number;
  heading?: number | null;
  speed?: number | null;
}

export interface PublicParticipant {
  id: string;
  displayName: string;
  isHost: boolean;
  color: string;
  hasPhoto: boolean;
  photoUrl: string | null;
  connectionStatus: ParticipantConnectionStatus;
  sharingConsent: boolean;
  consentUpdatedAt: number | null;
  freshness: LocationFreshness;
  location: PublicLocation | null;
  joinedAt: number;
  lastSeenAt: number;
}

export interface LocationSnapshotEntry {
  participantId: string;
  sharingConsent: boolean;
  freshness: LocationFreshness;
  location: PublicLocation | null;
}

export interface RadarAlert {
  id: string;
  participantId: string;
  participantName: string;
  clusterId: string;
  status: RadarAlertStatus;
  distanceFromMainGroupMeters: number;
  reason: string | null;
  acknowledgedAt: number | null;
  acknowledgedBy: string | null;
  raisedAt: number;
  updatedAt: number;
  resolvedAt: number | null;
  resolutionReason: RadarResolutionReason;
}

export type MidpointExcludedReason =
  | 'NOT_SHARING'
  | 'NO_FIX_YET'
  | 'STALE_OR_LOST'
  | 'LOW_ACCURACY'
  | 'OFFLINE';

export interface MidpointExcludedParticipant {
  participantId: string;
  displayName: string;
  reason: MidpointExcludedReason;
}

export interface MidpointState {
  available: boolean;
  lat: number | null;
  lng: number | null;
  contributingCount: number;
  contributingParticipantIds: string[];
  excludedCount: number;
  excludedParticipants: MidpointExcludedParticipant[];
  updatedAt: number | null;
  method: 'weiszfeld-cosine-projected-median';
  assumptions: string;
  unavailableReason: string | null;
}

export type VenueCategoryFilter = 'all' | 'cafe' | 'restaurant' | 'park' | 'transit';

export interface VenueCandidate {
  id: string;
  provider: 'overpass' | 'google' | 'none';
  name: string;
  category: string;
  lat: number;
  lng: number;
  distanceFromMidpointMeters: number;
  address: string | null;
  rating: number | null;
  ratingCount: number | null;
  photoUrl: string | null;
  photoAttribution: string | null;
  externalUrl: string | null;
  attributionText: string;
  openingHours?: string | null;
  website?: string | null;
  phone?: string | null;
  rankScore?: number;
}

export interface Announcement {
  id: string;
  message: string;
  createdAt: number;
  authorName: string;
}

export interface RoomPreview {
  roomId: string;
  name: string;
  mode: RoomMode;
  status: RoomStatus;
  participantCount: number;
  maxParticipants: number;
  expiresAt: number;
  radarThresholdMeters: number;
}

export interface CreateRoomResponse {
  roomId: string;
  name: string;
  mode: RoomMode;
  inviteToken: string;
  invitePath: string;
  inviteUrl: string;
  hostSecret: string;
  participantId: string;
  participantSecret: string;
  expiresAt: number;
  radarThresholdMeters: number;
}

export interface JoinRoomResponse {
  roomId: string;
  name: string;
  mode: RoomMode;
  participantId: string;
  participantSecret: string;
  expiresAt: number;
  radarThresholdMeters: number;
}

export interface RoomSnapshot {
  roomId: string;
  name: string;
  mode: RoomMode;
  status: RoomStatus;
  createdAt: number;
  expiresAt: number;
  maxParticipants: number;
  radarThresholdMeters: number;
  participants: PublicParticipant[];
  alerts: RadarAlert[];
  midpoint: MidpointState;
  selectedVenue: VenueCandidate | null;
  announcements: Announcement[];
  me: {
    participantId: string;
    isHost: boolean;
  };
}
