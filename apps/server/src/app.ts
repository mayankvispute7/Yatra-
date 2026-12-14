import cors from 'cors';
import express from 'express';
import { createServer, type Server as HttpServer } from 'node:http';
import { createApiRouter } from './api/routes.js';
import { loadEnv, type AppEnv } from './config/env.js';
import { startLifecycleJobs } from './jobs/lifecycle.js';
import { createVenueProvider, type VenueProvider } from './providers/index.js';
import { RoomStore } from './rooms/store.js';
import { createSecurityMiddleware } from './security/headers.js';
import { createSocketServer, type YatraIO } from './sockets/index.js';

export interface YatraServerInstance {
  app: express.Express;
  httpServer: HttpServer;
  io: YatraIO;
  store: RoomStore;
  env: AppEnv;
  start: (port?: number) => Promise<{ port: number; url: string }>;
  stop: () => Promise<void>;
}

export function createYatraApp(options?: {
  envOverrides?: Partial<Record<string, string>>;
  venueProvider?: VenueProvider;
}): YatraServerInstance {
  const env = loadEnv(options?.envOverrides);
  const app = express();
  const httpServer = createServer(app);
  const store = new RoomStore(env);
  const venueProvider = options?.venueProvider ?? createVenueProvider(env);

  if (env.TRUST_PROXY > 0) {
    app.set('trust proxy', env.TRUST_PROXY);
  }

  app.use(createSecurityMiddleware(env));
  app.use(
    cors({
      origin: env.NODE_ENV === 'production' ? env.allowedOrigins : true,
      methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-Yatra-Participant-Id',
        'X-Yatra-Host-Secret',
      ],
    }),
  );
  app.use(express.json({ limit: '64kb' }));

  const { io, stopRateLimiter } = createSocketServer({
    httpServer,
    env,
    store,
    venueProvider,
  });

  app.use('/api', createApiRouter({ env, store, io }));

  const lifecycle = startLifecycleJobs({ env, store, io });

  return {
    app,
    httpServer,
    io,
    store,
    env,
    start: (port = env.PORT) =>
      new Promise((resolve, reject) => {
        httpServer.once('error', reject);
        httpServer.listen(port, () => {
          const addr = httpServer.address();
          const actualPort = typeof addr === 'object' && addr ? addr.port : port;
          resolve({ port: actualPort, url: `http://127.0.0.1:${actualPort}` });
        });
      }),
    stop: async () => {
      lifecycle.stop();
      stopRateLimiter();
      await new Promise<void>((resolve) => {
        io.close(() => resolve());
      });
      if (httpServer.listening) {
        await new Promise<void>((resolve) => {
          httpServer.close(() => resolve());
        });
      }
    },
  };
}
