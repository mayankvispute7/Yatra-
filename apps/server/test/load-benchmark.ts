import { performance } from 'node:perf_hooks';
import { io as ioClient, type Socket } from 'socket.io-client';
import type {
  ClientToServerEvents,
  CreateRoomResponse,
  JoinRoomResponse,
  ServerToClientEvents,
} from '@yatra/shared';
import { createYatraApp } from '../src/app.js';

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

async function runBenchmark() {
  const server = createYatraApp({
    envOverrides: {
      NODE_ENV: 'test',
      PORT: '0',
      LOCATION_BROADCAST_INTERVAL_MS: '3000',
      RADAR_EVALUATION_INTERVAL_MS: '5000',
    },
  });

  const { url } = await server.start(0);
  const startMem = process.memoryUsage();
  const t0 = performance.now();

  const createRes = await fetch(`${url}/api/rooms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Load Test 50', hostDisplayName: 'Host' }),
  });
  const created = (await createRes.json()) as CreateRoomResponse;

  const sockets: ClientSocket[] = [];
  let snapshotsReceived = 0;
  let updatesSent = 0;

  const connectOne = (auth: {
    roomId: string;
    participantId: string;
    participantSecret: string;
    hostSecret?: string;
  }) =>
    new Promise<ClientSocket>((resolve, reject) => {
      const s: ClientSocket = ioClient(url, {
        path: '/socket.io',
        transports: ['websocket'],
        autoConnect: false,
        reconnection: false,
        auth,
      });
      s.once('room:state', () => resolve(s));
      s.once('connect_error', reject);
      s.on('loc:snapshot', () => {
        snapshotsReceived++;
      });
      s.connect();
    });

  sockets.push(
    await connectOne({
      roomId: created.roomId,
      participantId: created.participantId,
      participantSecret: created.participantSecret,
      hostSecret: created.hostSecret,
    }),
  );

  // Join 49 additional participants (total = 50)
  for (let i = 2; i <= 50; i++) {
    const jRes = await fetch(`${url}/api/invites/${created.inviteToken}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: `Member ${i}` }),
    });
    if (!jRes.ok) {
      throw new Error(`Join ${i} failed with HTTP ${jRes.status}`);
    }
    const joined = (await jRes.json()) as JoinRoomResponse;
    const sock = await connectOne({
      roomId: joined.roomId,
      participantId: joined.participantId,
      participantSecret: joined.participantSecret,
    });
    sockets.push(sock);
  }

  for (const s of sockets) {
    s.emit('share:start', { consentVersion: '1.0' });
  }
  await new Promise((r) => setTimeout(r, 200));

  // Simulate 2 rounds of 50 simultaneous location fixes spaced 3.1s apart
  for (let round = 0; round < 2; round++) {
    const now = Date.now();
    sockets.forEach((s, idx) => {
      s.emit('loc:update', {
        lat: 12.9716 + (idx % 10) * 0.001 + round * 0.0002,
        lng: 77.5946 + Math.floor(idx / 10) * 0.001,
        accuracy: 18,
        clientTimestamp: now,
      });
      updatesSent++;
    });
    await new Promise((r) => setTimeout(r, 3200));
  }

  const endMem = process.memoryUsage();
  const elapsedMs = Math.round(performance.now() - t0);

  console.log(
    JSON.stringify(
      {
        participantsConnected: sockets.length,
        updatesSent,
        outboundSnapshotsReceived: snapshotsReceived,
        elapsedMs,
        heapUsedMB: Number((endMem.heapUsed / 1024 / 1024).toFixed(2)),
        rssMB: Number((endMem.rss / 1024 / 1024).toFixed(2)),
        heapDeltaMB: Number(((endMem.heapUsed - startMem.heapUsed) / 1024 / 1024).toFixed(2)),
      },
      null,
      2,
    ),
  );

  for (const s of sockets) s.disconnect();
  await server.stop();
}

void runBenchmark();
