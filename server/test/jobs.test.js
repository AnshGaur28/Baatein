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
const form = (name, daysLeft, changes) => ({
  name,
  origins: ['https://shop.example'],
  colour: '#aa3311',
  greeting: 'Hi',
  position: 'right',
  enabled: true,
  plan: 'monthly',
  paidUntil: plans.addDays(DAY, daysLeft),
  ...changes,
});
const add = async (...args) => (await admin.post('/admin/websites', form(...args)).expect(201)).body;

async function subjects() {
  app.emails.length = 0;
  const { body } = await run().expect(200);
  assert.equal(body.notices, app.emails.length);
  assert.ok(app.emails.every(({ to }) => to === admin.email), 'only admins hear about plans');
  return app.emails.map(({ subject }) => subject).sort();
}

test('only the scheduler can start the check', async () => {
  await run('something else').expect(401);
  await supertest(app.url).post('/api/v1/jobs/plan-check').expect(401);
  await admin.post('/jobs/plan-check').expect(401);
});

test('admins get one email before a plan ends, one when it has ended and one when the chat is off', async () => {
  const shop = await add('Ends soon', 7);
  await add('In its extra days', -1);
  await add('Over', -8);
  await add('Has time', 8);
  await add('Never ends', 0, { plan: 'none' });
  await add('Switched off', 0, { enabled: false });

  assert.deepEqual(await subjects(), [
    'The chat on Over is switched off',
    'The plan of Ends soon ends soon',
    'The plan of In its extra days has ended',
  ]);
  assert.deepEqual(await subjects(), [], 'the next run repeats nothing');

  await admin.put(`/admin/websites/${shop.id}`, form('Ends soon', -1)).expect(200);
  assert.deepEqual(await subjects(), ['The plan of Ends soon has ended']);
  await admin.post(`/admin/websites/${shop.id}/extend`).expect(200);
  assert.deepEqual(await subjects(), []);
});

test('the owner of the website is told too', async () => {
  app.emails.length = 0;
  await add('Asha Sarees', 3, { ownerEmail: 'Asha@Example.com' });
  await add('My own shop', 3, { ownerEmail: admin.email });
  await run().expect(200, { notices: 2 });
  const to = (address) => app.emails.filter((email) => email.to === address);
  assert.equal(to(admin.email).length, 2, 'an admin who owns a website gets one email about it');
  const [email] = to('asha@example.com');
  assert.equal(email.subject, 'The plan of Asha Sarees ends soon');
  assert.ok(email.text.includes('answer this email'));
  assert.ok(!email.text.includes('/admin'), 'the owner cannot open the admin area');

  await admin.post('/admin/websites', form('Typo', 3, { ownerEmail: 'asha@' })).expect(400);
  assert.equal((await add('No address', 30, { ownerEmail: '' })).ownerEmail, null);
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
