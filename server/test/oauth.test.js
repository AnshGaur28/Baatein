const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const supertest = require('supertest');
const { generateKeyPair, exportJWK, SignJWT } = require('jose');
const { startServer } = require('./helpers');

// Stands in for Google and X. It checks the PKCE proof like they do.
let provider;
let app;

async function startProvider() {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const logins = new Map();
  const state = { profile: null, nonceOverride: undefined };
  const server = http.createServer(async (req, res) => {
    const base = `http://127.0.0.1:${server.address().port}`;
    const url = new URL(req.url, base);
    const json = (body, status = 200) =>
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const fields = new URLSearchParams(Buffer.concat(chunks).toString());

    if (url.pathname === '/.well-known/openid-configuration') {
      return json({
        issuer: base,
        authorization_endpoint: `${base}/authorize`,
        token_endpoint: `${base}/token`,
        jwks_uri: `${base}/keys`,
      });
    }
    if (url.pathname === '/keys') return json({ keys: [{ ...(await exportJWK(publicKey)), alg: 'RS256', kid: 'one' }] });
    if (url.pathname === '/authorize') {
      const code = crypto.randomUUID();
      logins.set(code, Object.fromEntries(url.searchParams));
      const back = new URL(url.searchParams.get('redirect_uri'));
      back.search = new URLSearchParams({ code, state: url.searchParams.get('state') });
      return res.writeHead(302, { location: String(back) }).end();
    }
    if (url.pathname === '/token' || url.pathname === '/2/oauth2/token') {
      const login = logins.get(fields.get('code'));
      const proof = crypto.createHash('sha256').update(fields.get('code_verifier') ?? '').digest('base64url');
      if (!login || proof !== login.code_challenge) return json({ error: 'invalid_grant' }, 400);
      logins.delete(fields.get('code'));
      if (url.pathname === '/2/oauth2/token') return json({ access_token: 'x-token' });
      const idToken = await new SignJWT({ ...state.profile, nonce: state.nonceOverride ?? login.nonce })
        .setProtectedHeader({ alg: 'RS256', kid: 'one' })
        .setIssuer(base)
        .setAudience(login.client_id)
        .setExpirationTime('5m')
        .sign(privateKey);
      return json({ id_token: idToken });
    }
    if (url.pathname === '/2/users/me') return json({ data: state.profile });
    return json({}, 404);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { state, server, url: `http://127.0.0.1:${server.address().port}` };
}

before(async () => {
  provider = await startProvider();
  app = await startServer({
    GOOGLE_CLIENT_ID: 'google-client',
    GOOGLE_CLIENT_SECRET: 'google-secret',
    GOOGLE_ISSUER: provider.url,
    X_CLIENT_ID: 'x-client',
    X_CLIENT_SECRET: 'x-secret',
    X_AUTHORIZE_URL: `${provider.url}/authorize`,
    X_API_URL: provider.url,
  });
});
after(async () => {
  await app.stop();
  provider.server.close();
});

// Follows the redirects like a browser: app, provider, back to the app.
async function socialLogin(name, profile, { dropCookie = false } = {}) {
  provider.state.profile = profile;
  const started = await supertest(app.url).get(`/api/v1/auth/oauth/${name}`);
  assert.equal(started.status, 302);
  const back = await fetch(started.headers.location, { redirect: 'manual' });
  const callback = new URL(back.headers.get('location'));
  const request = supertest(app.url).get(callback.pathname + callback.search);
  if (!dropCookie) request.set('cookie', started.headers['set-cookie'][0].split(';')[0]);
  const finished = await request;
  const refresh = finished.headers['set-cookie']?.find((cookie) => cookie.startsWith('chat_refresh'));
  const me = refresh && (await supertest(app.url).post('/api/v1/auth/refresh').set('cookie', refresh.split(';')[0]));
  return { location: new URL(finished.headers.location), user: me?.body.user };
}

const google = (fields) => ({ sub: 'g-1', name: 'Asha', email: 'asha@example.com', email_verified: true, ...fields });

test('the app lists the providers that are set up', async () => {
  const { body } = await supertest(app.url).get('/api/v1/public/config');
  assert.deepEqual(body.socialLogins, ['google', 'x']);
});

test('Google creates a customer once and recognises them afterwards', async () => {
  const first = await socialLogin('google', google());
  assert.equal(first.location.pathname, '/auth/callback');
  assert.equal(first.user.emailVerified, true);
  assert.equal(first.user.role, 'customer');
  const second = await socialLogin('google', google({ email: 'changed@example.com' }));
  assert.equal(second.user.id, first.user.id);
});

test('X works with and without an email address', async () => {
  const withEmail = await socialLogin('x', { id: 'x-1', name: 'Ravi', confirmed_email: 'ravi@example.com' });
  assert.equal(withEmail.user.email, 'ravi@example.com');
  const without = await socialLogin('x', { id: 'x-2', name: 'Mina' });
  assert.equal(without.user.email, null);
  assert.equal(without.user.name, 'Mina');
});

test('a verified email joins the existing account', async () => {
  const customer = await app.createPerson('customer', { email: 'both@example.com' });
  const { user } = await socialLogin('google', google({ sub: 'g-2', email: 'both@example.com' }));
  assert.equal(user.id, customer.id);
  assert.equal(user.hasPassword, true);
});

test('a password set by somebody who never proved the address stops working', async () => {
  const attacker = await app.createPerson('customer', { email: 'victim@example.com', emailVerified: false });
  const { user } = await socialLogin('google', google({ sub: 'g-3', email: 'victim@example.com' }));
  assert.equal(user.id, attacker.id);
  assert.equal(user.hasPassword, false);
  await assert.rejects(app.signIn('victim@example.com'), /login failed/);
  const refresh = await supertest(app.url).post('/api/v1/auth/refresh').set('cookie', attacker.cookie);
  assert.equal(refresh.body.user, null);
});

test('an email Google has not verified is not trusted', async () => {
  const customer = await app.createPerson('customer', { email: 'careful@example.com' });
  const { user } = await socialLogin('google', google({ sub: 'g-4', email: customer.email, email_verified: false }));
  assert.notEqual(user.id, customer.id);
  assert.equal(user.email, null);
});

test('a callback without the cookie of the same browser is refused', async () => {
  const { location, user } = await socialLogin('google', google(), { dropCookie: true });
  assert.equal(location.pathname, '/login');
  assert.match(location.searchParams.get('error'), /interrupted/);
  assert.equal(user, undefined);
});

test('an id token for another login is refused', async () => {
  provider.state.nonceOverride = 'other';
  const { location, user } = await socialLogin('google', google());
  provider.state.nonceOverride = undefined;
  assert.equal(location.pathname, '/login');
  assert.equal(user, undefined);
});
