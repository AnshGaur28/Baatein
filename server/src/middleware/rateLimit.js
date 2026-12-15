const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { RedisStore } = require('rate-limit-redis');
const redis = require('../config/redis');
const { tooMany } = require('../lib/errors');

// Counters live in Redis when there is one, so the limit holds across servers.
const limiter = (name, { windowMs, limit, key, skipSuccessfulRequests = false }) =>
  rateLimit({
    windowMs,
    limit,
    skipSuccessfulRequests,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    passOnStoreError: true,
    keyGenerator: (req) => key?.(req) || ipKeyGenerator(req.ip),
    store: redis
      ? new RedisStore({ prefix: `rl:${name}:`, sendCommand: (command, ...args) => redis.call(command, ...args) })
      : undefined,
    handler: (_req, _res, next) => next(tooMany()),
  });

const accountKey = (req) =>
  `account:${String(req.body?.identifier ?? req.body?.email ?? req.user?.id ?? '').trim().toLowerCase()}`;
const minutes = (count) => count * 60 * 1000;

const apiLimiter = limiter('api', { windowMs: minutes(1), limit: 300 });
const authLimiter = limiter('auth', { windowMs: minutes(15), limit: 50 });
// Per account as well, so one account cannot be attacked from many addresses.
const loginLimiter = limiter('login', {
  windowMs: minutes(15),
  limit: 10,
  skipSuccessfulRequests: true,
  key: accountKey,
});

// Keeps anyone from flooding a mailbox with links.
const emailLimiter = limiter('email', { windowMs: minutes(60), limit: 5, key: accountKey });

// A person needs this once, but an office can share one address.
const visitorLimiter = limiter('visitor', { windowMs: minutes(15), limit: 30 });

module.exports = { apiLimiter, authLimiter, loginLimiter, emailLimiter, visitorLimiter };
