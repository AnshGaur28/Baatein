const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const supertest = require('supertest');
const { startServer, uuid, settle } = require('./helpers');
const plans = require('../src/modules/websites/plan');

const website = {
  name: 'Shop',
  origins: ['https://shop.example'],
  colour: '#aa3311',
  greeting: 'Hi',
  position: 'right',
  enabled: true,
};
const NOBODY = '0123456789abcdef01234567';

let app;
let home;
// Two customers of Baatein: each with an admin, an agent, a website and a visitor.
let asha;
let ravi;

const http = () => supertest(app.url);
const tokenOf = (link) => link.split('/').pop();
const accept = (link, name) =>
  http().post(`/api/v1/auth/invites/${tokenOf(link)}/accept`).send({ name, password: app.PASSWORD });

async function newCompany(name) {
  const adminEmail = `${name.toLowerCase()}@example.com`;
  const { body: company } = await home.post('/admin/companies', { name, adminEmail }).expect(201);
  await accept(company.invite.link, name).expect(201);
  const admin = await app.signIn(adminEmail);
  const agent = await app.createPerson('agent', { company: company.id });
  const { body: shop } = await admin.post('/admin/websites', { ...website, name: `${name} shop` }).expect(201);
  const { body: visitor } = await http().post(`/api/v1/widget/${shop.key}/visitors`).send({}).expect(201);
  const { body: chat } = await http()
    .post('/api/v1/conversations')
    .set('authorization', `Bearer ${visitor.accessToken}`)
    .send({ body: `Question for ${name}`, clientId: uuid() })
    .expect(201);
  return { id: company.id, name, admin, agent, shop, visitor, chat };
}

before(async () => {
  app = await startServer();
  home = await app.createPerson('admin');
  asha = await newCompany('Asha');
  ravi = await newCompany('Ravi');
});
after(() => app.stop());

test('a company only sees its own chats, people, websites and numbers', async () => {
  const { body: inbox } = await asha.agent.get('/conversations').expect(200);
  assert.deepEqual(inbox.items.map((item) => item.id), [asha.chat.id]);
  assert.deepEqual((await asha.agent.get('/conversations?search=Question')).body.items.length, 1);
  assert.deepEqual((await asha.agent.get('/conversations?search=Visitor')).body.items.length, 1);
  assert.deepEqual((await asha.agent.get(`/conversations?websiteId=${ravi.shop.id}`)).body.items, []);
  assert.deepEqual((await asha.agent.get(`/conversations?customerId=${ravi.visitor.user.id}`)).body.items, []);
  assert.equal((await asha.agent.get('/conversations/counts')).body.queue, 1);
  assert.deepEqual((await asha.agent.get('/conversations/websites')).body, [{ id: asha.shop.id, name: 'Asha shop' }]);
  assert.deepEqual(
    (await asha.agent.get('/users/team')).body.map((person) => person.id).sort(),
    [asha.admin.id, asha.agent.id].sort(),
  );
  assert.equal((await asha.admin.get('/admin/team')).body.members.length, 2);
  assert.deepEqual((await asha.admin.get('/admin/websites')).body.map((item) => item.id), [asha.shop.id]);

  const { body: stats } = await asha.admin.get('/admin/stats').expect(200);
  assert.equal(stats.waiting, 1);
  assert.equal(stats.daily.at(-1).started, 1);

  // Not even the company that runs Baatein reads what others write.
  assert.deepEqual((await home.get('/conversations')).body.items, []);
  await home.get(`/conversations/${asha.chat.id}`).expect(404);
});

test('knowing an id of another company does not help', async () => {
  const chat = `/conversations/${ravi.chat.id}`;
  const shop = `/admin/websites/${ravi.shop.id}`;
  const file = { conversationId: ravi.chat.id, name: 'a.png', type: 'image/png', size: 10 };
  await asha.admin.get(chat).expect(404);
  await asha.admin.get(`${chat}/messages`).expect(404);
  await asha.admin.post(`${chat}/assign`).expect(404);
  await asha.admin.post(`${chat}/resolve`).expect(404);
  await asha.admin.post(`${chat}/transfer`, { agentId: asha.agent.id }).expect(404);
  await asha.admin.post('/files', file).expect(404);
  await asha.admin.put(shop, website).expect(404);
  await asha.admin.get(`${shop}/secret`).expect(404);
  await asha.admin.post(`${shop}/secret`).expect(404);
  await asha.admin.patch(`/admin/team/${ravi.agent.id}`, { role: 'admin', disabled: false }).expect(404);
  await asha.agent.post(`/conversations/${asha.chat.id}/transfer`, { agentId: ravi.agent.id }).expect(400);

  const { body: upload } = await ravi.agent.post('/files', file).expect(201);
  await asha.admin.get(`/files/${upload.fileId}/link`).expect(404);

  const { body: invite } = await ravi.admin.post('/admin/invites', { email: 'x@example.com', role: 'agent' }).expect(201);
  assert.deepEqual((await asha.admin.get('/admin/team')).body.invites, []);
  await asha.admin.delete(`/admin/invites/${invite.id}`).expect(404);
});

test('live events and presence stay inside the company', async () => {
  const [ours, theirs] = await Promise.all([asha.agent.socket(), ravi.agent.socket()]);
  const overheard = [];
  theirs.onAny((event, payload) => {
    // Their own arrival may still be on its way to them.
    if (event !== 'presence' || payload.userId !== ravi.agent.id) overheard.push([event, payload]);
  });
  const visitor = await app.openSocket(asha.visitor.accessToken);
  const updated = ours.next('conversation:updated');
  const sent = await visitor.ask('message:send', {
    conversationId: asha.chat.id,
    clientId: uuid(),
    kind: 'text',
    body: 'Are you there?',
  });
  assert.ok(sent.ok);
  assert.equal((await updated).id, asha.chat.id);
  assert.equal((await theirs.ask('conversation:join', { conversationId: asha.chat.id })).ok, false);
  const reply = { conversationId: asha.chat.id, clientId: uuid(), kind: 'text', body: 'Hello from elsewhere' };
  assert.equal((await theirs.ask('message:send', reply)).ok, false);
  await settle();
  assert.deepEqual(overheard, []);

  const teamOnline = async ({ shop }) => (await http().get(`/api/v1/widget/${shop.key}`)).body.teamOnline;
  assert.equal(await teamOnline(ravi), true);
  theirs.disconnect();
  await settle();
  assert.equal(await teamOnline(ravi), false, 'the team of another company does not count');
  assert.equal(await teamOnline(asha), true);
});

test('every company has its own name and saved replies', async () => {
  const settings = { companyName: 'Asha Sarees', welcomeMessage: 'Hello', savedReplies: [{ title: 'Hi', body: 'Hi!' }] };
  await asha.admin.put('/settings', settings).expect(200);
  assert.deepEqual((await asha.agent.get('/settings')).body, settings);
  assert.equal((await ravi.agent.get('/settings')).body.companyName, 'Ravi');
  assert.equal((await http().get('/api/v1/public/config')).body.companyName, 'Baatein');
  app.emails.length = 0;
  await asha.admin.post('/admin/invites', { email: 'new@example.com', role: 'agent' }).expect(201);
  assert.equal(app.emails[0].fromName, 'Asha Sarees');
});

test('only the company that runs Baatein sees the others and changes plans', async () => {
  const { body: companies } = await home.get('/admin/companies').expect(200);
  const row = companies.find((company) => company.id === asha.id);
  assert.deepEqual([row.members, row.conversations, row.websites.length, row.home], [2, 1, 1, false]);
  assert.equal(JSON.stringify(companies).includes('Question'), false);

  const plan = { plan: 'monthly', paidUntil: plans.addDays(plans.today(), 3), ownerEmail: 'owner@example.com' };
  const shop = `/admin/websites/${asha.shop.id}`;
  await asha.admin.get('/admin/companies').expect(403);
  await asha.admin.post('/admin/companies', { name: 'Mine', adminEmail: 'mine@example.com' }).expect(403);
  await asha.admin.put(`${shop}/plan`, plan).expect(403);
  await asha.admin.post(`${shop}/extend`).expect(403);
  await home.put(`${shop}/plan`, plan).expect(200);
  const { body } = await asha.admin.put(shop, { ...website, plan: 'none', paidUntil: null }).expect(200);
  assert.equal(body.plan, 'monthly', 'saving the website leaves the plan alone');
  await home.put(`/admin/websites/${NOBODY}/plan`, plan).expect(404);
});

test('a lost invitation is sent again, but only while a company has no admin', async () => {
  const { body: company } = await home.post('/admin/companies', { name: 'Late', adminEmail: 'lost@example.com' }).expect(201);
  const again = `/admin/companies/${company.id}/invite`;
  await asha.admin.post(again, { adminEmail: 'late@example.com' }).expect(403);
  await home.post(`/admin/companies/${NOBODY}/invite`, { adminEmail: 'late@example.com' }).expect(404);
  const { body: invite } = await home.post(again, { adminEmail: 'late@example.com' }).expect(201);
  await accept(invite.link, 'Late').expect(201);
  await home.post(again, { adminEmail: 'me@example.com' }).expect(409);
  await home.post(`/admin/companies/${asha.id}/invite`, { adminEmail: 'me@example.com' }).expect(409);
  // The first link still lets its owner in, and the new admin can see and cancel it.
  const late = await app.signIn('late@example.com');
  assert.deepEqual((await late.get('/admin/team')).body.invites.map(({ email }) => email), ['lost@example.com']);
});

test('an invitation cannot be used to get into the account of somebody else', async () => {
  const person = await app.createPerson('customer');
  const { body: invite } = await asha.admin.post('/admin/invites', { email: person.email, role: 'agent' }).expect(201);
  assert.equal(invite.link, null, 'who has an account gets the link by email only');

  // Invited first and signed up later: the admin still knows the link.
  const { body: early } = await asha.admin.post('/admin/invites', { email: 'later@example.com', role: 'agent' }).expect(201);
  await app.createPerson('customer', { email: 'later@example.com' });
  await accept(early.link, 'Not me').expect(400);
  assert.equal((await app.User.findOne({ email: 'later@example.com' })).role, 'customer');

  await asha.admin.post('/admin/invites', { email: ravi.agent.email, role: 'agent' }).expect(409);
  await home.post('/admin/companies', { name: 'Again', adminEmail: ravi.admin.email }).expect(409);
  assert.equal((await home.get('/admin/companies')).body.some(({ name }) => name === 'Again'), false, 'no company without an admin is left behind');

  // Invited by two companies: the first one they join wins.
  const byAsha = (await asha.admin.post('/admin/invites', { email: 'two@example.com', role: 'agent' })).body;
  const byRavi = (await ravi.admin.post('/admin/invites', { email: 'two@example.com', role: 'agent' })).body;
  await accept(byAsha.link, 'Two').expect(201);
  await accept(byRavi.link, 'Two').expect(400);
  assert.equal(String((await app.User.findOne({ email: 'two@example.com' })).company), asha.id);
});
