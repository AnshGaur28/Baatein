// Two real server processes that share one Redis, like two ECS tasks.
// Runs when TEST_REDIS_URL is set (CI does).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn } = require('node:child_process');
const net = require('node:net');
const supertest = require('supertest');
const { io: connect } = require('socket.io-client');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { uuid, eventually } = require('./helpers');

const skip = process.env.TEST_REDIS_URL ? false : 'TEST_REDIS_URL is not set';
// Fixed numbers can clash with other connections on the machine, so the
// system picks two free ports.
const PORTS = [];
const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = net.createServer().once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
const servers = [];
let mongo;

before(async () => {
  if (skip) return;
  mongo = await MongoMemoryServer.create();
  PORTS.push(await freePort(), await freePort());
  for (const port of PORTS) {
    servers.push(
      spawn('node', [path.join(__dirname, '../src/index.js')], {
        stdio: ['ignore', 'ignore', 'inherit'],
        env: {
          PATH: process.env.PATH,
          NODE_ENV: 'test',
          LOG_LEVEL: 'silent',
          PORT: port,
          MONGO_URI: mongo.getUri('scale'),
          REDIS_URL: process.env.TEST_REDIS_URL,
          JWT_SECRET: 'the same secret on every server, 32+',
          APP_URL: 'http://localhost',
        },
      }),
    );
    const isReady = () => fetch(`http://127.0.0.1:${port}/readyz`).then((response) => response.ok, () => false);
    await eventually(isReady, 'server did not start');
  }
});
after(async () => {
  servers.forEach((server) => server.kill('SIGKILL'));
  await mongo?.stop();
});

const on = (index) => supertest(`http://127.0.0.1:${PORTS[index]}`);
const register = async (index, name) => {
  const { body } = await on(index)
    .post('/api/v1/auth/register')
    .send({ name, email: `${name}-${uuid()}@example.com`, password: 'correct horse battery' });
  return body;
};
async function openSocket(index, token) {
  const socket = connect(`http://127.0.0.1:${PORTS[index]}`, { auth: { token }, transports: ['websocket'] });
  await new Promise((resolve, reject) => socket.once('connect', resolve).once('connect_error', reject));
  return socket;
}

test('two people on different servers talk to each other', { skip }, async () => {
  const { MongoClient, ObjectId } = require('mongoose').mongo;
  const customer = await register(0, 'cara');
  const agent = await register(1, 'abe');
  const client = await MongoClient.connect(mongo.getUri('scale'));
  await client.db().collection('users').updateOne({ _id: new ObjectId(agent.user.id) }, { $set: { role: 'agent' } });
  await client.close();

  const { body: conversation } = await on(0)
    .post('/api/v1/conversations')
    .set('authorization', `Bearer ${customer.accessToken}`)
    .send({ body: 'Anyone there?', clientId: uuid() });
  const conversationId = conversation.id;
  const customerSocket = await openSocket(0, customer.accessToken);
  const agentSocket = await openSocket(1, agent.accessToken);
  for (const socket of [customerSocket, agentSocket]) {
    assert.equal((await socket.emitWithAck('conversation:join', { conversationId })).ok, true);
  }

  const received = new Promise((resolve) => {
    customerSocket.on('message:new', (message) => message.kind === 'text' && resolve(message));
  });
  await agentSocket.emitWithAck('message:send', { conversationId, kind: 'text', body: 'Yes!', clientId: uuid() });
  assert.equal((await received).body, 'Yes!');

  const seenBy = async (index) =>
    (await on(index).get(`/api/v1/conversations/${conversationId}`).set('authorization', `Bearer ${agent.accessToken}`))
      .body.otherSideOnline;
  assert.equal(await seenBy(1), true, 'the other server knows the customer is online');

  // Signing out on one server closes the socket on the other.
  const closed = new Promise((resolve) => customerSocket.once('disconnect', resolve));
  await on(1).post('/api/v1/auth/logout').set('authorization', `Bearer ${customer.accessToken}`);
  assert.equal(await closed, 'io server disconnect');

  // Limits are counted together.
  const attempt = (index) =>
    on(index).post('/api/v1/auth/login').send({ identifier: 'target@example.com', password: 'nope' });
  const statuses = [];
  for (let index = 0; index < 12; index += 1) statuses.push((await attempt(index % 2)).status);
  assert.equal(statuses.at(-1), 429);

  agentSocket.disconnect();
});

test('a server told to stop lets go of its connections', { skip }, async () => {
  const person = await register(0, 'dan');
  const socket = await openSocket(0, person.accessToken);
  const closed = new Promise((resolve) => socket.once('disconnect', resolve));
  const exited = new Promise((resolve) => servers[0].once('exit', resolve));
  socket.io.reconnection(false);
  servers[0].kill('SIGTERM');
  await closed;
  assert.equal(await exited, 0);
});
