const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const pino = require('pino');

const posts = [];
const slack = http.createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  posts.push(JSON.parse(body).text);
  res.end('ok');
});

test('errors reach Slack once, without what people typed', async (t) => {
  slack.listen(0, '127.0.0.1');
  await once(slack, 'listening');
  t.after(() => slack.close());
  Object.assign(process.env, {
    NODE_ENV: 'test',
    MONGO_URI: 'mongodb://127.0.0.1/unused',
    JWT_SECRET: 'x'.repeat(32),
    APP_URL: 'http://localhost',
    SLACK_WEBHOOK_URL: `http://127.0.0.1:${slack.address().port}`,
  });
  const alerts = require('../src/lib/alerts');
  const lines = [];
  const logger = pino({ hooks: alerts.hooks }, { write: (line) => lines.push(line) });

  const error = new TypeError('asha@example.com is <wrong>');
  error.stack = `${error}\n    at find (/app/node_modules/x/src/a.js:1:1)\n    at load (/app/src/modules/b.js:12:3)`;
  logger.info('all is well');
  logger.error({ err: error }, 'request failed');
  logger.child({ req: {} }).error({ err: error }, 'request failed');
  logger.error({ res: {}, err: error }, 'request errored');
  logger.fatal('could <not> start');
  await alerts.settled();

  assert.deepEqual(posts.sort(), [
    ':rotating_light: *Baatein* could &lt;not&gt; start',
    ':rotating_light: *Baatein* request failed · TypeError · src/modules/b.js:12',
  ]);
  assert.equal(lines.length, 5, 'the log still gets everything');
});

test('the app goes on when Slack does not answer', async (t) => {
  t.mock.method(console, 'warn', () => {});
  t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('offline');
  });
  const alerts = require('../src/lib/alerts');
  pino({ hooks: alerts.hooks }, { write() {} }).error('something new');
  await alerts.settled();
  assert.equal(console.warn.mock.callCount(), 1);
});
