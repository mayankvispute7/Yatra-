import type {
  CreateRoomResponse,
  JoinRoomResponse,
  RoomMode,
  RoomPreview,
} from '@yatra/shared';
import type { StoredRoomCredential } from './credentials';
import { webEnv } from './env';

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function apiUrl(path: string): string {
  return `${webEnv.apiBaseUrl}${path}`;
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(
      String(data.error ?? 'REQUEST_FAILED'),
      String(data.message ?? 'Request failed.'),
      res.status,
    );
  }
  return data as T;
}

export async function createRoomApi(payload: {
  name: string;
  hostDisplayName: string;
  mode: RoomMode;
  ttlHours: 4 | 12 | 24;
  radarThresholdMeters: 4000 | 5000;
}): Promise<CreateRoomResponse> {
  const res = await fetch(apiUrl('/api/rooms'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<CreateRoomResponse>(res);
}

export async function previewInviteApi(token: string): Promise<RoomPreview> {
  const res = await fetch(apiUrl(`/api/invites/${encodeURIComponent(token)}/preview`));
  return parseJsonOrThrow<RoomPreview>(res);
}

export async function joinInviteApi(token: string, displayName: string): Promise<JoinRoomResponse> {
  const res = await fetch(apiUrl(`/api/invites/${encodeURIComponent(token)}/join`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ displayName }),
  });
  return parseJsonOrThrow<JoinRoomResponse>(res);
}

export async function uploadProfilePhotoApi(
  cred: StoredRoomCredential,
  file: File,
): Promise<{ photoUrl: string; photoId: string }> {
  const form = new FormData();
  form.append('photo', file);
  const res = await fetch(apiUrl(`/api/rooms/${cred.roomId}/participants/me/photo`), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cred.participantSecret}`,
      'X-Yatra-Participant-Id': cred.participantId,
    },
    body: form,
  });
  return parseJsonOrThrow<{ photoUrl: string; photoId: string }>(res);
}

export async function deleteProfilePhotoApi(cred: StoredRoomCredential): Promise<void> {
  const res = await fetch(apiUrl(`/api/rooms/${cred.roomId}/participants/me/photo`), {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${cred.participantSecret}`,
      'X-Yatra-Participant-Id': cred.participantId,
    },
  });
  await parseJsonOrThrow<{ ok: boolean }>(res);
}

export async function fetchAuthorizedPhotoBlobUrl(
  cred: StoredRoomCredential,
  photoPath: string,
): Promise<string | null> {
  const res = await fetch(apiUrl(photoPath), {
    headers: {
      Authorization: `Bearer ${cred.participantSecret}`,
      'X-Yatra-Participant-Id': cred.participantId,
    },
  });
  if (!res.ok) return null;
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}
