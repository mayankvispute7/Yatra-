export interface StoredRoomCredential {
  roomId: string;
  roomName: string;
  participantId: string;
  participantSecret: string;
  hostSecret?: string;
  inviteToken?: string;
  expiresAt: number;
}

const KEY_PREFIX = 'yatra:room:';

export function saveRoomCredential(cred: StoredRoomCredential): void {
  try {
    localStorage.setItem(`${KEY_PREFIX}${cred.roomId}`, JSON.stringify(cred));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadRoomCredential(roomId: string): StoredRoomCredential | null {
  try {
    const raw = localStorage.getItem(`${KEY_PREFIX}${roomId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredRoomCredential;
    if (!parsed.roomId || !parsed.participantId || !parsed.participantSecret) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function updateRoomInviteToken(roomId: string, inviteToken: string): void {
  const existing = loadRoomCredential(roomId);
  if (!existing) return;
  saveRoomCredential({ ...existing, inviteToken });
}

export function clearRoomCredential(roomId: string): void {
  try {
    localStorage.removeItem(`${KEY_PREFIX}${roomId}`);
  } catch {
    // Ignore
  }
}
