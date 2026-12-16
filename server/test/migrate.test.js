const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { MongoClient } = require('mongoose').mongo;

test('a version 1 database is converted, twice without harm', async () => {
  const mongo = await MongoMemoryServer.create();
  const uri = mongo.getUri('legacy');
  const client = await MongoClient.connect(uri);
  const users = client.db().collection('users');
  await users.insertMany([
    { username: 'boss', role: 'admin', password: '$2b$hash', SID: 'abc', closed: true },
    { username: 'cara', role: 'client', email: 'Cara@Example.com', mobile: 9876543210, SID: 'x', messages: [], closed: false },
    { username: 'cara again', role: 'client', email: 'cara@example.com ', mobile: 9876543211 },
  ]);
  await client.db().collection('settings').insertOne({
    _id: 'workspace',
    companyName: 'Chatapp',
    savedReplies: [{ title: 'Hi', body: 'Hello' }],
  });
  await client.db().collection('websites').insertOne({ name: 'Dukaan', key: 'public', secret: 'kept' });

  const env = { PATH: process.env.PATH, MONGO_URI: uri, JWT_SECRET: 'x'.repeat(32), APP_URL: 'http://localhost' };
  // Not spawnSync: the database runs in this process and would be blocked.
  const run = (script, args = [], input = '') =>
    new Promise((resolve) => {
      const child = spawn('node', [path.join(__dirname, '../scripts', script), ...args], { env });
      let stderr = '';
      child.stderr.on('data', (chunk) => {
        stderr += chunk;
      });
      child.on('close', (status) => resolve({ status, stderr }));
      child.stdin.end(input);
    });
  for (let round = 0; round < 2; round += 1) {
    const result = await run('migrate.js');
    assert.equal(result.status, 0, result.stderr);
  }

  const [boss, cara, again] = await users.find().sort({ _id: 1 }).toArray();
  assert.equal(boss.role, 'admin');
  assert.equal(boss.password, '$2b$hash');
  assert.equal(boss.SID, undefined);
  assert.equal(cara.role, 'customer');
  assert.equal(cara.name, 'cara');
  assert.equal(cara.mobile, '9876543210');
  assert.equal(cara.email, undefined);
  assert.equal(cara.legacyEmail, 'cara@example.com');
  assert.equal(again.email, 'cara@example.com');

  // Everything from before there were companies belongs to the first one.
  const companies = await client.db().collection('companies').find().toArray();
  assert.equal(companies.length, 1);
  assert.equal(companies[0].name, 'Baatein');
  assert.deepEqual(companies[0].savedReplies, [{ title: 'Hi', body: 'Hello' }]);
  const website = await client.db().collection('websites').findOne();
  for (const { company } of [boss, cara, again, website]) assert.deepEqual(company, companies[0]._id);
  assert.equal(website.secret, 'kept');

  const byName = await run('setAdminPassword.js', ['boss'], 'long enough password\n');
  assert.equal(byName.status, 0, byName.stderr);
  const byEmail = await run('setAdminPassword.js', ['First@Example.com'], 'long enough password\n');
  assert.equal(byEmail.status, 0, byEmail.stderr);
  assert.equal((await run('setAdminPassword.js', ['boss'], 'short\n')).status, 1);
  assert.equal((await users.findOne({ email: 'first@example.com' })).role, 'admin');
  assert.match((await users.findOne({ username: 'boss' })).password, /^\$2b\$12\$/);

  await client.close();
  await mongo.stop();
});
