const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const supertest = require('supertest');
const { startServer, eventually } = require('./helpers');

let app;
before(async () => {
  app = await startServer();
});
after(() => app.stop());

const post = (route, body, cookie) => {
  const call = supertest(app.url).post(`/api/v1/auth${route}`);
  return (cookie ? call.set('cookie', cookie) : call).send(body);
};
const cookieOf = (response) => response.headers['set-cookie']?.[0].split(';')[0];
const tokenIn = (email) => new URL(email.text.match(/https?:\S+/)[0]);

describe('sign up and sign in', () => {
  test('a new customer is signed in and asked to confirm the address', async () => {
    const response = await post('/register', { name: 'Asha', email: 'Asha@Example.com', password: app.PASSWORD });
    assert.equal(response.status, 201);
    assert.equal(response.body.user.role, 'customer');
    assert.equal(response.body.user.email, 'asha@example.com');
    assert.equal(response.body.user.emailVerified, false);
    assert.ok(!JSON.stringify(response.body).includes('$2b$'), 'no password hash in the answer');
    assert.match(response.headers['set-cookie'][0], /HttpOnly/);
    assert.match(response.headers['set-cookie'][0], /SameSite=Lax/);

    const link = tokenIn(app.emails.at(-1));
    assert.equal((await post('/verify-email', { token: link.searchParams.get('token') })).status, 204);
    assert.equal((await app.signIn('asha@example.com')).emailVerified, true);
    const again = await post('/verify-email', { token: link.searchParams.get('token') });
    assert.equal(again.status, 400, 'the link works once');
  });

  test('a role in the request is ignored', async () => {
    const response = await post('/register', {
      name: 'Eve',
      email: 'eve@example.com',
      password: app.PASSWORD,
      role: 'admin',
    });
    assert.equal(response.body.user.role, 'customer');
  });

  test('an email can be registered once', async () => {
    const response = await post('/register', { name: 'A', email: 'asha@example.com', password: app.PASSWORD });
    assert.equal(response.status, 409);
  });

  test('wrong password and unknown email get the same answer', async () => {
    const wrong = await post('/login', { identifier: 'asha@example.com', password: 'nope' });
    const unknown = await post('/login', { identifier: 'ghost@example.com', password: 'nope' });
    assert.equal(wrong.status, 401);
    assert.equal(unknown.status, 401);
    assert.equal(wrong.body.error.message, unknown.body.error.message);
  });

  test('query objects instead of text are refused', async () => {
    const response = await post('/login', { identifier: { $ne: null }, password: { $ne: null } });
    assert.equal(response.status, 400);
  });

  test('broken JSON is a 400, not a crash', async () => {
    const response = await supertest(app.url)
      .post('/api/v1/auth/login')
      .set('content-type', 'application/json')
      .send('{"identifier":');
    assert.equal(response.status, 400);
  });

  test('guessing is stopped per account', async () => {
    await app.createPerson('customer', { email: 'target@example.com' });
    const statuses = [];
    for (let attempt = 0; attempt < 12; attempt += 1) {
      statuses.push((await post('/login', { identifier: 'target@example.com', password: 'nope' })).status);
    }
    assert.equal(statuses.at(0), 401);
    assert.equal(statuses.at(-1), 429);
  });
});

describe('sessions', () => {
  test('without a cookie nobody is signed in', async () => {
    const response = await post('/refresh');
    assert.equal(response.status, 200);
    assert.equal(response.body.user, null);
  });

  test('refreshing replaces the cookie', async () => {
    const customer = await app.createPerson('customer');
    const response = await post('/refresh', undefined, customer.cookie);
    assert.equal(response.body.user.id, customer.id);
    assert.notEqual(cookieOf(response), customer.cookie);
  });

  test('two tabs may refresh at the same moment', async () => {
    const customer = await app.createPerson('customer');
    const [one, two] = await Promise.all([
      post('/refresh', undefined, customer.cookie),
      post('/refresh', undefined, customer.cookie),
    ]);
    assert.equal(one.body.user.id, customer.id);
    assert.equal(two.body.user.id, customer.id);
    assert.equal([one, two].filter(cookieOf).length, 1, 'only one of them sets a new cookie');
  });

  test('a stolen, already used cookie ends the session', async () => {
    const Session = require('../src/modules/auth/session.model');
    const customer = await app.createPerson('customer');
    const fresh = cookieOf(await post('/refresh', undefined, customer.cookie));
    await Session.updateMany({ user: customer.id }, { $set: { rotatedAt: new Date(Date.now() - 60_000) } });

    assert.equal((await post('/refresh', undefined, customer.cookie)).body.user, null);
    assert.equal((await post('/refresh', undefined, fresh)).body.user, null, 'the thief is out as well');
  });

  test('signing out ends the session and its sockets', async () => {
    const customer = await app.createPerson('customer');
    const socket = await customer.socket();
    const closed = socket.next('disconnect');
    assert.equal((await customer.post('/auth/logout', {})).status, 204);
    await closed;
    assert.equal((await post('/refresh', undefined, customer.cookie)).body.user, null);
  });

  test('requests and sockets without a valid token are refused', async () => {
    assert.equal((await supertest(app.url).get('/api/v1/conversations')).status, 401);
    const forged = `${(await app.createPerson('admin')).accessToken.slice(0, -4)}AAAA`;
    const response = await supertest(app.url).get('/api/v1/admin/team').set('authorization', `Bearer ${forged}`);
    assert.equal(response.status, 401);
    await assert.rejects(app.openSocket('nonsense'), /session has expired/);
  });
});

describe('passwords', () => {
  test('a forgotten password can be replaced once, which signs out everywhere', async () => {
    const customer = await app.createPerson('customer');
    assert.equal((await post('/forgot-password', { email: customer.email })).status, 204);
    const token = tokenIn(app.emails.at(-1)).searchParams.get('token');

    assert.equal((await post('/reset-password', { token, password: 'a brand new password' })).status, 204);
    assert.equal((await post('/reset-password', { token, password: 'yet another password' })).status, 400);
    assert.equal((await post('/refresh', undefined, customer.cookie)).body.user, null);
    await app.signIn(customer.email, 'a brand new password');
  });

  test('asking for an unknown address looks the same and sends nothing', async () => {
    const sent = app.emails.length;
    assert.equal((await post('/forgot-password', { email: 'ghost@example.com' })).status, 204);
    assert.equal(app.emails.length, sent);
  });

  test('changing it needs the current one', async () => {
    const customer = await app.createPerson('customer');
    const wrong = await customer.post('/auth/change-password', { currentPassword: 'nope', password: 'a new password 1' });
    assert.equal(wrong.status, 400);
    const right = await customer.post('/auth/change-password', {
      currentPassword: app.PASSWORD,
      password: 'a new password 1',
    });
    assert.equal(right.status, 204);
    assert.equal((await customer.get('/conversations')).status, 200, 'this browser stays signed in');
  });
});

describe('team invitations', () => {
  test('an invited person joins with the role the admin chose', async () => {
    const admin = await app.createPerson('admin');
    const invite = await admin.post('/admin/invites', { email: 'new@example.com', role: 'agent' });
    assert.equal(invite.status, 201);
    const token = invite.body.link.split('/').pop();

    const preview = await supertest(app.url).get(`/api/v1/auth/invites/${token}`);
    assert.deepEqual(preview.body, { email: 'new@example.com', role: 'agent' });

    const accepted = await post(`/invites/${token}/accept`, { name: 'Noor', password: app.PASSWORD, role: 'admin' });
    assert.equal(accepted.status, 201);
    assert.equal(accepted.body.user.role, 'agent');
    assert.equal((await post(`/invites/${token}/accept`, { name: 'Noor', password: app.PASSWORD })).status, 400);
  });

  test('only admins can invite', async () => {
    for (const role of ['customer', 'agent']) {
      const person = await app.createPerson(role);
      const response = await person.post('/admin/invites', { email: 'x@example.com', role: 'admin' });
      assert.equal(response.status, 403);
    }
  });

  test('switching off an agent signs them out and returns their conversations', async () => {
    const admin = await app.createPerson('admin');
    const agent = await app.createPerson('agent');
    const customer = await app.createPerson('customer');
    const started = await customer.post('/conversations', { body: 'Hello?', clientId: crypto.randomUUID() });
    await agent.post(`/conversations/${started.body.id}/assign`, {});

    assert.equal((await admin.patch(`/admin/team/${agent.id}`, { role: 'agent', disabled: true })).status, 200);
    assert.equal((await agent.get('/conversations')).status, 401);
    await eventually(async () => {
      const { body } = await admin.get(`/conversations/${started.body.id}`);
      return body.status === 'open' && body.assignee === null;
    });
    assert.equal((await admin.patch(`/admin/team/${admin.id}`, { role: 'agent', disabled: false })).status, 400);
  });
});
