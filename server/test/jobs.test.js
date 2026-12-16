const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const supertest = require('supertest');
const { startServer } = require('./helpers');
const plans = require('../src/modules/websites/plan');

const JOBS_SECRET = 'a-secret-that-only-the-scheduler-knows';
const DAY = plans.today();
let app;
let admin;

before(async () => {
  app = await startServer({ JOBS_SECRET });
  admin = await app.createPerson('admin');
  await app.createPerson('agent');
});
after(() => app.stop());

const run = (secret = JOBS_SECRET) =>
  supertest(app.url).post('/api/v1/jobs/plan-check').set('authorization', `Bearer ${secret}`);
const plan = (daysLeft) => ({
  plan: 'monthly',
  ownerEmail: 'Asha@Example.com',
  paidUntil: plans.addDays(DAY, daysLeft),
});
async function add(name, daysLeft, changes) {
  const form = { origins: ['https://shop.example'], colour: '#aa3311', greeting: 'Hi', position: 'right', enabled: true };
  const { body } = await admin.post('/admin/websites', { ...form, name, ...changes }).expect(201);
  if (daysLeft !== null) await admin.put(`/admin/websites/${body.id}/plan`, plan(daysLeft)).expect(200);
  return body;
}

async function subjects() {
  app.emails.length = 0;
  const { body } = await run().expect(200);
  assert.equal(body.notices, app.emails.length);
  assert.ok(app.emails.every(({ to }) => to === 'asha@example.com'), 'only the owner hears about the plan');
  return app.emails.map(({ subject }) => subject).sort();
}

test('only the scheduler can start the check', async () => {
  await run('something else').expect(401);
  await supertest(app.url).post('/api/v1/jobs/plan-check').expect(401);
  await admin.post('/jobs/plan-check').expect(401);
});

test('the owner gets one email before a plan ends, one when it has ended and one when the chat is off', async () => {
  const shop = await add('Ends soon', 7);
  await add('In its extra days', -1);
  await add('Over', -8);
  await add('Has time', 8);
  await add('Never ends', null);
  await add('Switched off', 0, { enabled: false });

  assert.deepEqual(await subjects(), [
    'The chat on Over is switched off',
    'The plan of Ends soon ends soon',
    'The plan of In its extra days has ended',
  ]);
  assert.deepEqual(await subjects(), [], 'the next run repeats nothing');

  await admin.put(`/admin/websites/${shop.id}/plan`, plan(-1)).expect(200);
  assert.deepEqual(await subjects(), ['The plan of Ends soon has ended']);
  await admin.post(`/admin/websites/${shop.id}/extend`).expect(200);
  assert.deepEqual(await subjects(), []);
});

test('the owner can answer the email and gets no links to the admin area', async () => {
  await add('Asha Sarees', 3);
  app.emails.length = 0;
  await run().expect(200, { notices: 1 });
  const [{ text }] = app.emails;
  assert.ok(text.includes('answer this email'));
  assert.ok(text.includes('https://shop.example'));
  assert.ok(!text.includes('/admin'));
});

test('an email that could not be sent is tried again by the next run', async (t) => {
  await add('Unlucky', 1);
  const queue = require('../src/modules/notifications/emailQueue');
  const failing = t.mock.method(queue, 'send', async () => {
    throw new Error('mail service is down');
  });
  await run().expect(200, { notices: 0 });
  failing.mock.restore();
  assert.deepEqual(await subjects(), ['The plan of Unlucky ends soon']);
});
