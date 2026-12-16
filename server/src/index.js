const http = require('node:http');
const mongoose = require('mongoose');
const env = require('./config/env');
const logger = require('./config/logger');
const redis = require('./config/redis');
const alerts = require('./lib/alerts');
const { createApp } = require('./app');
const { createRealtime } = require('./realtime/server');
const { adoptExisting } = require('./modules/companies/adoptExisting');
const notifications = require('./modules/notifications/notification.service');

// ECS stops a container 30 seconds after asking, so finish before that.
const SHUTDOWN_LIMIT_MS = 20_000;

const OLD_VERSION_GONE_MS = 2 * 60 * 1000;

async function start() {
  await mongoose.connect(env.MONGO_URI, {
    serverSelectionTimeoutMS: 10_000,
    // In production scripts/migrate.js creates the indexes during a deploy.
    autoIndex: env.NODE_ENV !== 'production',
  });

  await adoptExisting();
  // Once more when the version that this one replaces has surely stopped.
  setTimeout(() => {
    adoptExisting().catch((error) => logger.error({ err: error }, 'could not assign old data to a company'));
  }, OLD_VERSION_GONE_MS).unref();

  let shuttingDown = false;
  const server = http.createServer(createApp({ isShuttingDown: () => shuttingDown }));
  // Longer than the load balancer keeps idle connections, or it would reuse one
  // that this server is just closing.
  server.keepAliveTimeout = 65_000;
  const realtime = createRealtime(server);
  notifications.start();
  server.listen(env.PORT, () => logger.info({ port: env.PORT }, 'server started'));

  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'shutting down');
    setTimeout(() => process.exit(1), SHUTDOWN_LIMIT_MS).unref();
    // Also closes the HTTP server once running requests are done. Clients
    // reconnect to another server by themselves.
    await realtime.close();
    await mongoose.disconnect();
    await redis?.quit();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

// Told to Slack before the process ends, which the host then starts again.
async function crash(error, message) {
  logger.fatal({ err: error }, message);
  await alerts.settled();
  process.exit(1);
}
process.on('uncaughtException', (error) => crash(error, 'crashed'));

start().catch((error) => crash(error, 'could not start'));
