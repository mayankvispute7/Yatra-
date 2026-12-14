/*
 * Portions adapted from Converge (https://github.com/Naman-Devnani/Converge),
 * commit 6cf85c4, MIT License, Copyright (c) 2026 Naman Devnani.
 * See docs/THIRD_PARTY_NOTICES.md.
 */
import type { AppEnv } from '../config/env.js';
import type { RoomStore } from '../rooms/store.js';
import { logEvent } from '../security/logger.js';
import type { YatraIO } from '../sockets/index.js';

export function startLifecycleJobs(params: {
  env: AppEnv;
  store: RoomStore;
  io: YatraIO;
}): { stop: () => void } {
  const { env, store, io } = params;

  const idleCleanupMs = env.ROOM_IDLE_CLEANUP_MINUTES * 60 * 1000;
  const reconnectWindowMs = env.PARTICIPANT_RECONNECT_WINDOW_MINUTES * 60 * 1000;

  // 1. Batched location snapshot broadcaster
  const snapshotTimer = setInterval(() => {
    const now = Date.now();
    for (const room of store.getAllRooms()) {
      if (room.status !== 'ACTIVE') continue;
      if (!room.locationDirty) continue;
      room.locationDirty = false;
      const midpoint = store.recomputeMidpoint(room, now);
      const updates = store.buildLocationSnapshot(room, now);
      io.to(room.id).emit('loc:snapshot', {
        updates,
        midpoint,
        serverTime: now,
      });
    }
  }, env.LOCATION_BROADCAST_INTERVAL_MS);
  snapshotTimer.unref();

  // 2. Radar evaluation loop (Everyone Together rooms only)
  const radarTimer = setInterval(() => {
    const now = Date.now();
    for (const room of store.getAllRooms()) {
      if (room.status !== 'ACTIVE' || room.mode !== 'EVERYONE_TOGETHER') continue;
      const prevAlertCount = room.alerts.length;
      const res = store.evaluateRoomRadar(room, now);

      for (const alert of res.raisedAlerts) {
        io.to(room.id).emit('radar:alert', alert);
      }
      for (const alert of res.recoveredAlerts) {
        io.to(room.id).emit('radar:recovered', alert);
      }
      if (
        res.raisedAlerts.length > 0 ||
        res.recoveredAlerts.length > 0 ||
        res.updatedAlerts.length > 0 ||
        res.allAlerts.length !== prevAlertCount
      ) {
        io.to(room.id).emit('radar:updated', {
          alerts: res.allAlerts,
          thresholdMeters: room.radarThresholdMeters,
          mainGroupParticipantIds: res.mainGroupParticipantIds,
        });
      }
    }
  }, env.RADAR_EVALUATION_INTERVAL_MS);
  radarTimer.unref();

  // 3. Room expiry, idle reaper, and reconnect timeout transition
  const reaperTimer = setInterval(() => {
    const now = Date.now();
    for (const room of store.getAllRooms()) {
      const hardExpired = now >= room.expiresAt;
      const idleExpired = room.emptySince !== null && now - room.emptySince >= idleCleanupMs;

      if (hardExpired || idleExpired) {
        const reason = hardExpired ? 'expired' : 'idle';
        io.to(room.id).emit('room:ended', { roomId: room.id, reason });
        io.in(room.id).disconnectSockets(true);
        store.endRoom(room.id, hardExpired ? 'EXPIRED' : 'ENDED');
        logEvent('info', 'room_reaped', { roomId: room.id, reason });
        continue;
      }

      // Transition participants past reconnect window from RECONNECTING -> OFFLINE
      for (const p of room.participants.values()) {
        if (
          p.connectionStatus === 'RECONNECTING' &&
          p.disconnectedAt !== null &&
          now - p.disconnectedAt >= reconnectWindowMs
        ) {
          p.connectionStatus = 'OFFLINE';
          io.to(room.id).emit(
            'participant:updated',
            store.toPublicParticipant(room.id, p, now),
          );
        }
      }
    }
  }, 15_000);
  reaperTimer.unref();

  return {
    stop: () => {
      clearInterval(snapshotTimer);
      clearInterval(radarTimer);
      clearInterval(reaperTimer);
    },
  };
}
