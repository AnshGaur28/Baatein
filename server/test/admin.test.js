const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const supertest = require('supertest');
const { startServer, uuid, eventually } = require('./helpers');

let app;
let admin;
before(async () => {
  app = await startServer();
  admin = await app.createPerson('admin');
});
after(() => app.stop());

test('statistics count what really happened', async () => {
  const agent = await app.createPerson('agent');
  const customer = await app.createPerson('customer');
  const start = async () => (await customer.post('/conversations', { body: 'Hi', clientId: uuid() })).body.id;
  const [first, second] = [await start(), await start()];
  const socket = await agent.socket();
  await socket.ask('message:send', { conversationId: first, kind: 'text', body: 'Hello', clientId: uuid() });
  await agent.post(`/conversations/${first}/resolve`, {});
  await customer.post(`/conversations/${first}/rating`, { score: 4 });

  const { body } = await admin.get('/admin/stats?days=7&timezone=Asia/Kolkata');
  assert.equal(body.waiting, 1);
  assert.equal(body.active, 0);
  assert.equal(body.daily.length, 7);
  assert.equal(body.daily.at(-1).started, 2);
  assert.equal(body.daily.at(-1).resolved, 1);
  assert.deepEqual(body.rating, { average: 4, count: 1 });
  assert.ok(body.medianFirstReplySeconds >= 0);
  assert.deepEqual(body.agents, [{ id: agent.id, name: agent.name, active: 0, resolved: 1, rating: 4 }]);
  assert.ok(second);
  socket.disconnect();
});

test('without data the statistics are empty, not made up', async () => {
  const { Conversation } = require('../src/modules/conversations/conversation.model');
  await Conversation.deleteMany({});
  const { body } = await admin.get('/admin/stats');
  assert.equal(body.medianFirstReplySeconds, null);
  assert.deepEqual(body.rating, { average: null, count: 0 });
  assert.equal((await admin.get('/admin/stats?timezone=Mars/Base')).status, 400);
});

test('settings are public where needed and changed by admins only', async () => {
  const agent = await app.createPerson('agent');
  const settings = { companyName: 'Acme', welcomeMessage: 'Hi!', savedReplies: [{ title: 'Thanks', body: 'Thank you' }] };
  assert.equal((await agent.put('/settings', settings)).status, 403);
  assert.equal((await admin.put('/settings', settings)).status, 200);
  assert.deepEqual((await agent.get('/settings')).body, settings);

  const config = await supertest(app.url).get('/api/v1/public/config');
  assert.equal(config.body.companyName, 'Acme');
  assert.equal(config.body.savedReplies, undefined);
});

test('the public page knows whether the team is there', async () => {
  const teamOnline = async () => (await supertest(app.url).get('/api/v1/public/config')).body.teamOnline;
  await eventually(async () => !(await teamOnline()));
  const socket = await admin.socket();
  assert.equal(await teamOnline(), true);
  socket.disconnect();
});

test('health checks and unknown routes', async () => {
  assert.equal((await supertest(app.url).get('/healthz')).status, 200);
  const ready = await supertest(app.url).get('/readyz');
  assert.deepEqual(ready.body, { status: 'ready', checks: { mongo: true, redis: true, accepting: true } });
  const missing = await supertest(app.url).get('/api/v1/nothing');
  assert.equal(missing.status, 404);
  assert.ok(missing.body.error.requestId);
});
