// Starts the real server against a throwaway database. Every test file runs in
// its own process, so each one has its own server and data.
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const supertest = require('supertest');
const { io: connect } = require('socket.io-client');

const PASSWORD = 'correct horse battery';

async function startServer(overrides = {}) {
  const mongo = process.env.TEST_MONGO_URI ? null : await MongoMemoryServer.create();
  const uploads = fs.mkdtempSync(path.join(os.tmpdir(), 'chatapp-test-'));
  const server = http.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;

  Object.assign(process.env, {
    NODE_ENV: 'test',
    LOG_LEVEL: process.env.TEST_LOG_LEVEL ?? 'silent',
    MONGO_URI: process.env.TEST_MONGO_URI
      ? `${process.env.TEST_MONGO_URI}/test-${crypto.randomUUID().slice(0, 8)}`
      : mongo.getUri('test'),
    JWT_SECRET: crypto.randomBytes(48).toString('hex'),
    APP_URL: url,
    LOCAL_UPLOADS_DIR: uploads,
    ...overrides,
  });

  // Loaded only now, because the configuration is read when they load.
  const env = require('../src/config/env');
  const { createApp } = require('../src/app');
  const { createRealtime } = require('../src/realtime/server');
  const emailQueue = require('../src/modules/notifications/emailQueue');
  const { User } = require('../src/modules/users/user.model');
  const { hashPassword } = require('../src/modules/auth/auth.service');

  const emails = [];
  emailQueue.send = async (email) => emails.push(email);

  await mongoose.connect(env.MONGO_URI);
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  server.on('request', createApp());
  const realtime = createRealtime(server);
  require('../src/modules/notifications/notification.service').start();

  const sockets = [];
  const stop = async () => {
    sockets.forEach((socket) => socket.disconnect());
    await realtime.close();
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    await mongo?.stop();
    await require('../src/config/redis')?.quit();
    fs.rmSync(uploads, { recursive: true, force: true });
  };

  let people = 0;

  async function signIn(identifier, password = PASSWORD) {
    const response = await supertest(url).post('/api/v1/auth/login').send({ identifier, password });
    if (response.status !== 200) throw new Error(`login failed: ${response.text}`);
    return person(response);
  }

  function person(response) {
    const { accessToken, user } = response.body;
    const request = (method) => (route, body) => {
      const call = supertest(url)[method](`/api/v1${route}`).set('authorization', `Bearer ${accessToken}`);
      return body === undefined ? call : call.send(body);
    };
    return {
      ...user,
      accessToken,
      cookie: response.headers['set-cookie']?.[0].split(';')[0],
      get: request('get'),
      post: request('post'),
      put: request('put'),
      patch: request('patch'),
      delete: request('delete'),
      socket: () => openSocket(accessToken),
    };
  }

  async function createPerson(role, fields = {}) {
    people += 1;
    const email = `${role}${people}@example.com`;
    await User.create({
      name: `${role[0].toUpperCase()}${role.slice(1)} ${people}`,
      email,
      emailVerified: true,
      role,
      password: await hashPassword(PASSWORD),
      ...fields,
    });
    return signIn(fields.email ?? email);
  }

  async function openSocket(token, target = url) {
    const socket = connect(target, { auth: { token }, transports: ['websocket'], forceNew: true, reconnection: false });
    sockets.push(socket);
    await new Promise((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('connect_error', reject);
    });
    socket.ask = (event, payload) => socket.timeout(5000).emitWithAck(event, payload);
    socket.next = (event, matches = () => true) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`no ${event} event arrived`)), 5000);
        const listener = (payload) => {
          if (!matches(payload)) return;
          clearTimeout(timer);
          socket.off(event, listener);
          resolve(payload);
        };
        socket.on(event, listener);
      });
    return socket;
  }

  return { url, stop, emails, User, signIn, createPerson, openSocket, PASSWORD };
}

const uuid = () => crypto.randomUUID();
const settle = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));

async function eventually(check, message = 'condition was never met') {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const value = await check();
    if (value) return value;
    await settle(50);
  }
  throw new Error(message);
}

module.exports = { startServer, uuid, settle, eventually };
