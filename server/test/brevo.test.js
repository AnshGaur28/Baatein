const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const supertest = require('supertest');
const { startServer, startFakeBrevo } = require('./helpers');

let app;
let brevo;
before(async () => {
  brevo = await startFakeBrevo();
  app = await startServer({ BREVO_API_KEY: 'brevo-key', BREVO_API_URL: brevo.url, EMAIL_FROM: 'support@example.com' });
});
after(() => app.stop());

const signUp = (email) =>
  supertest(app.url).post('/api/v1/auth/register').send({ name: 'Asha Rao', email, password: 'correct horse battery' });

test('emails go to Brevo from the company, and a failed attempt is tried again', async () => {
  brevo.failNext = 1;
  assert.equal((await signUp('asha@example.com')).status, 201);
  const message = await waitFor(() => brevo.sent.find((item) => item.to[0].email === 'asha@example.com'));
  assert.deepEqual(message.sender, { email: 'support@example.com', name: 'Baatein' });
  assert.match(message.htmlContent, /\/verify-email\?token=/);
  assert.ok(message.textContent);
});

test('a failing mail service does not stop a sign-up', async () => {
  brevo.failNext = 2;
  assert.equal((await signUp('ravi@example.com')).status, 201);
});

async function waitFor(find) {
  for (let tries = 0; tries < 50; tries += 1) {
    const found = find();
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('nothing arrived');
}
