const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const supertest = require('supertest');
const { startServer, startFakeS3, uuid } = require('./helpers');

// files-bucket.test.js runs these tests again with the files in a bucket.
let bucket;
async function settings() {
  if (!process.env.TEST_FILES_IN_BUCKET) return {};
  bucket = await startFakeS3();
  return {
    UPLOADS_BUCKET: 'chat-files',
    UPLOADS_THROUGH_SERVER: 'true',
    AWS_ENDPOINT_URL: bucket.url,
    AWS_REGION: 'us-west-004',
    AWS_ACCESS_KEY_ID: 'key-id',
    AWS_SECRET_ACCESS_KEY: 'key',
  };
}

let app;
let customer;
let agent;
let conversationId;
before(async () => {
  app = await startServer(await settings());
  customer = await app.createPerson('customer');
  agent = await app.createPerson('agent');
  const { body } = await customer.post('/conversations', { body: 'See the photo', clientId: uuid() });
  conversationId = body.id;
});
after(() => app.stop());

const content = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x00, 0xff, 0x80, 0x0a]);
const announce = (fields) =>
  customer.post('/files', { conversationId, name: 'bill.pdf', type: 'application/pdf', size: content.length, ...fields });
const put = (upload, data) => supertest(app.url).put(upload.url).set(upload.headers).send(data);
const sendFile = async (person, fileId) =>
  (await person.socket()).ask('message:send', { conversationId, kind: 'file', fileId, clientId: uuid() });

test('a file arrives byte for byte', async () => {
  const { body } = await announce();
  assert.equal((await put(body.upload, content)).status, 204);
  const sent = await sendFile(customer, body.fileId);
  assert.equal(sent.message.file.name, 'bill.pdf');

  const { body: link } = await agent.get(`/files/${body.fileId}/link`);
  const download = await supertest(app.url).get(link.url).buffer(true).parse((response, done) => {
    const chunks = [];
    response.on('data', (chunk) => chunks.push(chunk));
    response.on('end', () => done(null, Buffer.concat(chunks)));
  });
  assert.deepEqual(download.body, content);
  if (bucket) assert.ok([...bucket.objects.values()].some((object) => object.body.equals(content)));
  assert.match(download.headers['content-disposition'], /^attachment; filename\*=UTF-8''bill\.pdf$/);
  assert.equal(download.headers['x-content-type-options'], 'nosniff');
});

test('other types, large and empty files are refused', async () => {
  assert.equal((await announce({ type: 'text/html' })).status, 400);
  assert.equal((await announce({ type: 'image/svg+xml' })).status, 400);
  assert.equal((await announce({ size: 11 * 1024 * 1024 })).status, 400);
  assert.equal((await announce({ size: 0 })).status, 400);
});

test('more data than announced is refused', async () => {
  const { body } = await announce({ size: 4 });
  assert.equal((await put(body.upload, content)).status, 413);
  assert.equal((await sendFile(customer, body.fileId)).ok, false);
});

test('an upload that never happened cannot be sent', async () => {
  const { body } = await announce();
  assert.match((await sendFile(customer, body.fileId)).error.message, /did not finish/);
});

test('strangers cannot upload to, link to or open the files of others', async () => {
  const stranger = await app.createPerson('customer');
  const { body } = await announce();
  await put(body.upload, content);
  const upload = await stranger.post('/files', { conversationId, name: 'a.txt', type: 'text/plain', size: 1 });
  assert.equal(upload.status, 404);
  assert.equal((await stranger.get(`/files/${body.fileId}/link`)).status, 404);
  assert.equal((await sendFile(agent, body.fileId)).ok, false, 'only the owner can send it');
  assert.equal((await supertest(app.url).get('/api/v1/files/content?token=wrong')).status, 403);
  const uploadLink = body.upload.url;
  assert.equal((await supertest(app.url).get(uploadLink)).status, 403, 'an upload link cannot download');
});

test('a path in the name is dropped', async () => {
  const { body } = await announce({ name: '../../etc/passwd' });
  await put(body.upload, content);
  assert.equal((await sendFile(customer, body.fileId)).message.file.name, 'passwd');
});
