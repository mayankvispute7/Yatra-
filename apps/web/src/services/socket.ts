import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@yatra/shared';
import type { StoredRoomCredential } from './credentials';
import { webEnv } from './env';

export type YatraClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export function connectRoomSocket(cred: StoredRoomCredential): YatraClientSocket {
  const baseUrl = webEnv.apiBaseUrl || window.location.origin;
  return io(baseUrl, {
    path: webEnv.socketPath,
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10_000,
    auth: {
      roomId: cred.roomId,
      participantId: cred.participantId,
      participantSecret: cred.participantSecret,
      ...(cred.hostSecret ? { hostSecret: cred.hostSecret } : {}),
    },
  });
}
