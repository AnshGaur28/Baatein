const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const supertest = require('supertest');
const { startServer } = require('./helpers');

let app;
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'baatein-client-'));

before(async () => {
  fs.mkdirSync(path.join(directory, 'assets'));
  fs.writeFileSync(path.join(directory, 'index.html'), '<div id="root"></div>');
  fs.writeFileSync(path.join(directory, 'assets/app-1a2b.js'), 'start()');
  app = await startServer({ CLIENT_DIR: directory });
});
after(async () => {
  await app.stop();
  fs.rmSync(directory, { recursive: true });
});

test('one service can serve the client and the API', async () => {
  for (const address of ['/', '/inbox/some-conversation']) {
    const page = await supertest(app.url).get(address).expect(200).expect('cache-control', 'no-cache');
    assert.match(page.text, /id="root"/);
    assert.match(page.headers['content-security-policy'], /frame-ancestors 'none'/);
  }
  await supertest(app.url).get('/assets/app-1a2b.js').expect(200).expect('cache-control', /immutable/);
  await supertest(app.url).get('/assets/old-version.js').expect(404);
  const missing = await supertest(app.url).get('/api/v1/nothing-here').expect(404);
  assert.equal(missing.body.error.code, 'not_found');
  await supertest(app.url).get('/api/v1/public/config').expect(200);
});

test('the first admin is created once and keeps a changed password', async () => {
  const run = (password) =>
    new Promise((resolve) => {
      const env = { ...process.env, ADMIN_EMAIL: 'Boss@example.com', ADMIN_PASSWORD: password };
      spawn('node', [path.join(__dirname, '../scripts/createFirstAdmin.js')], { env }).on('close', resolve);
    });
  assert.equal(await run('short'), 1);
  assert.equal(await run('first long password'), 0);
  assert.equal(await run('another long password'), 0);
  const boss = await app.signIn('boss@example.com', 'first long password');
  assert.equal(boss.role, 'admin');
  await assert.rejects(app.signIn('boss@example.com', 'another long password'));
});
