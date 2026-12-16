const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { SignJWT } = require('jose');
const supertest = require('supertest');
const { startServer, uuid, eventually } = require('./helpers');
const plans = require('../src/modules/websites/plan');

const SHOP = 'https://shop.example';
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'baatein-widget-'));
const form = {
  name: 'Shop',
  origins: [`${SHOP}/cart?x=1`, 'http://localhost:5173'],
  colour: '#AA3311',
  greeting: 'Hi there',
  position: 'right',
  enabled: true,
  plan: 'none',
  ownerEmail: 'owner@example.com',
};

let app;
let admin;
let agent;
let website;
let secret;

before(async () => {
  for (const file of ['index.html', 'widget.html', 'widget.js']) fs.writeFileSync(path.join(directory, file), file);
  app = await startServer({ CLIENT_DIR: directory });
  admin = await app.createPerson('admin');
  agent = await app.createPerson('agent');
  website = (await admin.post('/admin/websites', form).expect(201)).body;
  secret = (await admin.get(`/admin/websites/${website.id}/secret`).expect(200)).body.secret;
});
after(async () => {
  await app.stop();
  fs.rmSync(directory, { recursive: true });
});

const http = () => supertest(app.url);
const widget = (route, body, key = website.key) => http().post(`/api/v1/widget/${key}${route}`).send(body);
const as = ({ accessToken }, method, route) =>
  http()[method](`/api/v1${route}`).set('authorization', `Bearer ${accessToken}`);
const write = (visitor, body, page) =>
  as(visitor, 'post', '/conversations').send({ body, clientId: uuid(), page }).expect(201);

const sign = (claims, { key = secret, expires = '1h' } = {}) =>
  new SignJWT(claims)
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime(expires)
    .sign(new TextEncoder().encode(key));

async function newVisitor(body = {}) {
  return (await widget('/visitors', body).expect(201)).body;
}

test('admins manage websites', async () => {
  assert.deepEqual(website.origins, [SHOP, 'http://localhost:5173']);
  assert.equal(website.colour, '#aa3311');
  assert.equal(website.secret, undefined, 'the list never contains the secret');

  for (const origins of [[], ['http://shop.example'], ['javascript:alert(1)'], ['shop']]) {
    await admin.post('/admin/websites', { ...form, origins }).expect(400);
  }
  const { body: changed } = await admin.put(`/admin/websites/${website.id}`, { ...form, name: 'New shop' }).expect(200);
  assert.equal(changed.name, 'New shop');
  assert.equal(changed.key, website.key);
  await agent.get('/admin/websites').expect(403);
  await agent.get(`/admin/websites/${website.id}/secret`).expect(403);
});

test('only listed websites can read the settings of the bubble and show the chat', async () => {
  const config = (origin) => {
    const request = http().get(`/api/v1/widget/${website.key}`);
    return origin ? request.set('origin', origin) : request;
  };
  const allowed = await config(SHOP).expect(200).expect('access-control-allow-origin', SHOP);
  assert.equal(allowed.headers['cross-origin-resource-policy'], 'cross-origin');
  assert.equal(allowed.body.greeting, 'Hi there');
  const refused = await config('https://elsewhere.example').expect(403);
  assert.equal(refused.headers['access-control-allow-origin'], undefined);
  await config().expect(200);

  const frame = await http().get(`/widget?key=${website.key}`).expect(200);
  assert.match(frame.text, /widget\.html/);
  assert.ok(frame.headers['content-security-policy'].includes(`frame-ancestors ${SHOP} http://localhost:5173`));
  assert.equal(frame.headers['x-frame-options'], undefined);
  await http().get('/widget?key=unknown').expect(404);
  await http().get('/widget.js').expect(200).expect('cross-origin-resource-policy', 'cross-origin');

  const page = await http().get('/login').expect(200);
  assert.match(page.headers['content-security-policy'], /frame-ancestors 'none'/);
  assert.ok(page.headers['x-frame-options']);
});

test('somebody without an account can chat and come back later', async () => {
  const count = await app.User.countDocuments();
  assert.deepEqual((await widget('/session', {}).expect(200)).body, { user: null });
  assert.equal(await app.User.countDocuments(), count, 'looking around leaves nothing behind');

  const visitor = await newVisitor();
  assert.match(visitor.user.name, /^Visitor [2-9A-Z]{4}$/);
  const { body: conversation } = await write(visitor, 'Do you ship to Goa?', {
    url: `${SHOP}/products/kettle?token=private#x`,
    title: 'Kettle',
  });
  const { Conversation } = require('../src/modules/conversations/conversation.model');
  const saved = await Conversation.findById(conversation.id);
  assert.equal(String(saved.website), website.id);
  assert.equal(saved.page.url, `${SHOP}/products/kettle`);

  // Two tabs use the same token side by side.
  const tabs = await Promise.all([1, 2].map(() => widget('/session', { token: visitor.token }).expect(200)));
  for (const { body } of tabs) {
    assert.equal(body.user.id, visitor.user.id);
    assert.equal((await as(body, 'get', '/conversations')).body.items[0].id, conversation.id);
  }
  const socket = await app.openSocket(visitor.accessToken);
  await socket.ask('conversation:join', { conversationId: conversation.id });
  const answer = socket.next('message:new', (message) => message.kind === 'text');
  const agentSocket = await agent.socket();
  await agentSocket.ask('message:send', {
    conversationId: conversation.id,
    kind: 'text',
    body: 'Yes, we do',
    clientId: uuid(),
  });
  assert.equal((await answer).body, 'Yes, we do');
});

test('a token only works on its own website', async () => {
  const other = (await admin.post('/admin/websites', { ...form, name: 'Other' })).body;
  const visitor = await newVisitor();
  assert.equal((await widget('/session', { token: visitor.token }, other.key)).body.user, null);
  assert.equal((await widget('/session', { token: `${visitor.token}x` })).body.user, null);
  assert.equal((await widget('/session', { token: 'nonsense' })).body.user, null);

  await admin.put(`/admin/websites/${other.id}`, { ...form, enabled: false }).expect(200);
  await widget('/visitors', {}, other.key).expect(404);
});

test('a signed identity brings the same person back on every device', async () => {
  const identity = await sign({ sub: 'customer-1', name: 'Asha Rao', email: 'Asha@Example.com' });
  assert.equal((await widget('/session', { identity })).body.user, null, 'not saved before the first message');

  const first = await newVisitor({ identity });
  assert.equal(first.user.name, 'Asha Rao');
  assert.equal(first.user.email, 'asha@example.com');
  await write(first, 'Where is my order?');

  const renamed = await sign({ sub: 'customer-1', name: 'Asha R.' });
  const { body: second } = await widget('/session', { identity: renamed }).expect(200);
  assert.equal(second.user.id, first.user.id);
  assert.equal(second.user.name, 'Asha R.');
  assert.equal(second.user.email, 'asha@example.com');

  const { body: resumed } = await widget('/session', { identity: renamed, token: second.token });
  assert.equal(resumed.token, second.token, 'no new session for every page');

  const somebodyElse = await sign({ sub: 'customer-2' });
  const { body: next } = await widget('/session', { identity: somebodyElse, token: second.token });
  assert.equal(next.user, null, 'the next person on this computer does not see the chat');
});

test('identities that are forged, expired or incomplete are refused', async () => {
  const unsigned = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from('{"sub":"customer-1","exp":9999999999}').toString('base64url')}.`;
  const forExpiry = new SignJWT({ sub: 'customer-1' }).setProtectedHeader({ alg: 'HS256' });
  for (const identity of [
    await sign({ sub: 'customer-1' }, { key: 'x'.repeat(43) }),
    await sign({ sub: 'customer-1' }, { expires: '-1m' }),
    await sign({ name: 'No id' }),
    await forExpiry.sign(new TextEncoder().encode(secret)),
    unsigned,
  ]) {
    await widget('/session', { identity }).expect(400);
    await widget('/visitors', { identity }).expect(400);
  }
});

test('a chat from before signing in comes along', async () => {
  const visitor = await newVisitor();
  await write(visitor, 'First question');
  const identity = await sign({ sub: 'customer-3', name: 'Ravi' });
  const { body: ravi } = await widget('/session', { token: visitor.token, identity }).expect(200);
  assert.equal(ravi.user.id, visitor.user.id);
  assert.equal(ravi.user.name, 'Ravi');

  // Signed out again, and another question before the next sign-in.
  const later = await newVisitor();
  const { body: conversation } = await write(later, 'Second question');
  const { body: again } = await widget('/session', { token: later.token, identity }).expect(200);
  assert.equal(again.user.id, ravi.user.id);
  const subjects = (await as(again, 'get', '/conversations')).body.items.map((item) => item.subject);
  assert.deepEqual(subjects, ['Second question', 'First question']);
  const { body: messages } = await as(again, 'get', `/conversations/${conversation.id}/messages`);
  assert.equal(messages.items[0].sender.id, ravi.user.id);
  assert.equal((await widget('/session', { token: later.token })).body.user, null);
});

test('an answer is emailed with a link to the website', async () => {
  const visitor = await newVisitor();
  const { body: conversation } = await write(visitor, 'Any discount?', { url: `${SHOP}/sale`, title: 'Sale' });
  // Two people may enter the same address, also one that belongs to an account.
  const { body: me } = await as(visitor, 'put', '/widget/contact').send({ email: agent.email }).expect(200);
  assert.equal(me.email, agent.email);
  await agent.put('/widget/contact', { email: 'x@example.com' }).expect(403);

  const socket = await agent.socket();
  const reply = (body) =>
    socket.ask('message:send', { conversationId: conversation.id, kind: 'text', body, clientId: uuid() });
  await reply('Yes, 10%');
  const email = await eventually(() => app.emails.find((item) => item.text.includes('Yes, 10%')));
  assert.equal(email.to, agent.email);
  assert.ok(email.text.includes(`${SHOP}/sale#baatein`));
});

test('a page on another website is not used in emails', async () => {
  const visitor = await newVisitor();
  const { body: conversation } = await write(visitor, 'Hello', { url: 'https://phishing.example/', title: 'Win' });
  await as(visitor, 'put', '/widget/contact').send({ email: 'someone@example.com' }).expect(200);
  const socket = await agent.socket();
  await socket.ask('message:send', { conversationId: conversation.id, kind: 'text', body: 'Hello you', clientId: uuid() });
  const email = await eventually(() => app.emails.find((item) => item.to === 'someone@example.com'));
  assert.ok(email.text.includes(`${SHOP}#baatein`));
  assert.ok(!email.text.includes('phishing'));
});

test('the old secret stops working when it is replaced', async () => {
  const other = (await admin.post('/admin/websites', form)).body;
  const { body: before } = await admin.get(`/admin/websites/${other.id}/secret`);
  const { body: replaced } = await admin.post(`/admin/websites/${other.id}/secret`, {}).expect(200);
  assert.notEqual(before.secret, replaced.secret);
  await widget('/session', { identity: await sign({ sub: 'a' }, { key: before.secret }) }, other.key).expect(400);
  await widget('/session', { identity: await sign({ sub: 'a' }, { key: replaced.secret }) }, other.key).expect(200);
});

test('the team filters by website and sees where somebody wrote from', async () => {
  const other = (await admin.post('/admin/websites', { ...form, name: 'A second shop' })).body;
  const visitor = (await widget('/visitors', {}, other.key).expect(201)).body;
  const { body: started } = await as(visitor, 'post', '/conversations')
    .set('user-agent', 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Version/19.0 Mobile Safari/604.1')
    .send({ body: 'From my phone', clientId: uuid(), page: { url: `${SHOP}/kettle`, title: 'Kettle' } })
    .expect(201);
  assert.equal(started.device, undefined, 'only the team sees these');

  const customer = await app.createPerson('customer');
  const { body: direct } = await customer.post('/conversations', { body: 'In the app', clientId: uuid() });

  const ids = async (query) => (await agent.get(`/conversations?${query}`).expect(200)).body.items.map(({ id }) => id);
  assert.deepEqual(await ids(`websiteId=${other.id}`), [started.id]);
  assert.deepEqual(await ids('websiteId=none'), [direct.id]);
  assert.ok((await ids('')).includes(started.id));
  const { body: counts } = await agent.get(`/conversations/counts?websiteId=${other.id}`).expect(200);
  assert.deepEqual(counts, { queue: 1, mine: 0, team: 0, mineUnread: 0 });

  const { body: seen } = await agent.get(`/conversations/${started.id}`).expect(200);
  assert.deepEqual(seen.website, { id: other.id, name: 'A second shop' });
  assert.deepEqual(seen.page, { url: `${SHOP}/kettle`, title: 'Kettle' });
  assert.equal(seen.device, 'Safari on iPhone');
  assert.equal((await agent.get(`/conversations/${direct.id}`)).body.website, null);

  const { body: names } = await agent.get('/conversations/websites').expect(200);
  assert.ok(names.some((item) => item.id === other.id));
  assert.deepEqual(Object.keys(names[0]), ['id', 'name']);
  await as(visitor, 'get', '/conversations/websites').expect(403);
});

test('devices are described in two words', () => {
  const { describeDevice } = require('../src/lib/device');
  const chrome = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0';
  for (const [userAgent, expected] of [
    [`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${chrome} Safari/537.36 Edg/140.0.0.0`, 'Edge on Windows'],
    [`Mozilla/5.0 (Linux; Android 15; Pixel 9) ${chrome} Mobile Safari/537.36`, 'Chrome on Android'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/19.0 Safari/605.1.15', 'Safari on macOS'],
    ['Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0', 'Firefox on Linux'],
    ['curl/8.0', undefined],
    [undefined, undefined],
  ]) {
    assert.equal(describeDevice(userAgent), expected);
  }
});

test('the chat ends with the plan and comes back when it is extended', async () => {
  const today = plans.today();
  const { body: shop } = await admin
    .post('/admin/websites', { ...form, name: 'Paying shop', plan: 'monthly', paidUntil: today })
    .expect(201);
  assert.equal(shop.planStatus, 'active');
  const setPaidUntil = (paidUntil) =>
    admin.put(`/admin/websites/${shop.id}`, { ...form, plan: 'monthly', paidUntil }).expect(200);
  const bubble = () => http().get(`/api/v1/widget/${shop.key}`);
  const visitor = (await widget('/visitors', {}, shop.key).expect(201)).body;

  assert.equal((await setPaidUntil(plans.addDays(today, -7))).body.planStatus, 'grace');
  await bubble().expect(200);

  assert.equal((await setPaidUntil(plans.addDays(today, -8))).body.planStatus, 'expired');
  await bubble().expect(404);
  await http().get(`/widget?key=${shop.key}`).expect(404);
  await widget('/session', { token: visitor.token }, shop.key).expect(404);
  await widget('/visitors', {}, shop.key).expect(404);

  const { body: renewed } = await admin.post(`/admin/websites/${shop.id}/extend`).expect(200);
  assert.equal(renewed.planStatus, 'active');
  assert.equal(renewed.paidUntil, plans.addMonths(today, 1));
  assert.equal(renewed.key, shop.key);
  await bubble().expect(200);
  const { body: session } = await widget('/session', { token: visitor.token }, shop.key).expect(200);
  assert.equal(session.user.id, visitor.user.id, 'the chat of the visitor is still there');
});

test('plans need a date and an owner, and only admins change them', async () => {
  const tomorrow = plans.addDays(plans.today(), 1);
  await admin.post('/admin/websites', { ...form, plan: 'yearly', paidUntil: tomorrow, ownerEmail: '' }).expect(400);
  await admin.post('/admin/websites', { ...form, plan: 'yearly', paidUntil: tomorrow, ownerEmail: 'asha@' }).expect(400);
  await admin.post('/admin/websites', { ...form, plan: 'yearly' }).expect(400);
  await admin.post('/admin/websites', { ...form, plan: 'yearly', paidUntil: '2027-02-30' }).expect(400);
  await admin.post(`/admin/websites/${website.id}/extend`).expect(400);
  await agent.post(`/admin/websites/${website.id}/extend`).expect(403);
  const { body } = await admin.put(`/admin/websites/${website.id}`, { ...form, paidUntil: '2020-01-01' }).expect(200);
  assert.equal(body.paidUntil, null);
  assert.equal(body.planStatus, 'active', 'without a plan nothing ends');
});

test('periods follow the calendar', () => {
  const monthly = { plan: 'monthly', paidUntil: '2027-01-31' };
  assert.equal(plans.extended(monthly, '2027-01-10'), '2027-02-28', 'paying early loses no days');
  assert.equal(plans.extended(monthly, '2027-02-07'), '2027-02-28', 'days of grace are part of the next month');
  assert.equal(plans.extended(monthly, '2027-02-08'), '2027-03-08');
  assert.equal(plans.extended({ plan: 'yearly', paidUntil: '2028-02-29' }, '2028-02-01'), '2029-02-28');
});
