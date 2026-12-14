import { createYatraApp } from './app.js';
import { logEvent } from './security/logger.js';

const server = createYatraApp();

const { port } = await server.start();
logEvent('info', 'server_started', { port, nodeEnv: server.env.NODE_ENV });

const shutdown = async (signal: string) => {
  logEvent('info', 'server_shutting_down', { signal });
  await server.stop();
  process.exit(0);
};

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
