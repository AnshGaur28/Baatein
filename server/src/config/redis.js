const { Redis } = require('ioredis');
const env = require('./env');
const logger = require('./logger');

// Null when REDIS_URL is not set: fine for a single server.
const redis = env.REDIS_URL ? new Redis(env.REDIS_URL, { maxRetriesPerRequest: 3 }) : null;
redis?.on('error', (error) => logger.error({ err: error }, 'redis connection error'));

module.exports = redis;
