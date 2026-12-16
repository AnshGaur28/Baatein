const pino = require('pino');
const env = require('./env');
const { hooks } = require('../lib/alerts');

module.exports = pino({
  level: env.LOG_LEVEL,
  hooks,
  base: { service: 'baatein-server' },
  redact: {
    paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
    censor: '[hidden]',
  },
});
