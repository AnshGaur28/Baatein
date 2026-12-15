const crypto = require('node:crypto');
const express = require('express');
const helmet = require('helmet');
const mongoose = require('mongoose');
const { pinoHttp } = require('pino-http');
const env = require('./config/env');
const logger = require('./config/logger');
const redis = require('./config/redis');
const { apiLimiter } = require('./middleware/rateLimit');
const { client, clientHeaders } = require('./middleware/client');
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');

function createApp({ isShuttingDown = () => false } = {}) {
  const app = express();
  app.set('trust proxy', env.TRUST_PROXY_HOPS);
  app.use(env.CLIENT_DIR ? clientHeaders() : helmet());
  app.use(
    pinoHttp({
      logger,
      genReqId: (_req, res) => {
        const id = crypto.randomUUID();
        res.setHeader('x-request-id', id);
        return id;
      },
      autoLogging: { ignore: (req) => req.url === '/healthz' || req.url === '/readyz' },
      customLogLevel: (_req, res, error) => (error || res.statusCode >= 500 ? 'error' : 'info'),
      serializers: {
        // Without the query string, which can hold tokens of signed links.
        req: (req) => ({ id: req.id, method: req.method, path: req.url.split('?')[0] }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
    }),
  );

  // healthz: the process runs. readyz: it can take traffic.
  app.get('/healthz', (_req, res) => res.json({ status: 'ok' }));
  app.get('/readyz', async (_req, res) => {
    const checks = {
      mongo: mongoose.connection.readyState === mongoose.ConnectionStates.connected,
      redis: !redis || (await redis.ping().then(() => true, () => false)),
      accepting: !isShuttingDown(),
    };
    const ready = Object.values(checks).every(Boolean);
    res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'not ready', checks });
  });

  const api = express.Router();
  api.use(apiLimiter);
  // Uploads are streams and must not be read by the JSON parser.
  api.use('/files', require('./modules/files/file.routes').content);
  api.use(express.json({ limit: '100kb' }));
  api.use('/auth', require('./modules/auth/auth.routes'));
  api.use('/users', require('./modules/users/user.routes'));
  api.use('/conversations', require('./modules/conversations/conversation.routes'));
  api.use('/files', require('./modules/files/file.routes').files);
  api.use('/notifications', require('./modules/notifications/notification.routes'));
  api.use('/admin', require('./modules/admin/admin.routes'));
  api.use('/jobs', require('./modules/jobs/job.routes'));
  api.use('/widget', require('./modules/websites/widget.routes'));
  api.use('/', require('./modules/settings/settings.routes'));

  app.use('/api/v1', (_req, res, next) => {
    res.set('cache-control', 'no-store');
    next();
  }, api);
  if (env.CLIENT_DIR) app.use(client(env.CLIENT_DIR));
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
