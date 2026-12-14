const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, uuid, settle, eventually } = require('./helpers');

let app;
let agent;
before(async () => {
  app = await startServer();
  agent = await app.createPerson('agent');
});
after(() => app.stop());

async function startChat(fields) {
  const customer = await app.createPerson('customer', fields);
  const { body } = await customer.post('/conversations', { body: 'Hello', clientId: uuid() });
  return { customer, conversationId: body.id };
}
const say = (socket, conversationId, body) =>
  socket.ask('message:send', { conversationId, kind: 'text', body, clientId: uuid() });
const emailsTo = (customer) => app.emails.filter((email) => email.to === customer.email);

test('an offline customer gets one email until they read', async () => {
  const { customer, conversationId } = await startChat();
  const agentSocket = await agent.socket();
  await say(agentSocket, conversationId, 'Are you <b>there</b>?');
  await eventually(() => emailsTo(customer).length === 1);
  await say(agentSocket, conversationId, 'Hello?');
  await settle(300);

  const [email] = emailsTo(customer);
  assert.equal(emailsTo(customer).length, 1);
  assert.match(email.text, /Are you <b>there<\/b>\?/);
  assert.ok(!email.html.includes('<b>there'), 'the message is escaped');
  assert.match(email.text, new RegExp(`/chat/${conversationId}`));

  const { body } = await customer.get('/notifications');
  assert.equal(body.unread, 1, 'messages of one conversation share a notification');
  assert.equal(body.items[0].count, 2);

  const customerSocket = await customer.socket();
  await customerSocket.ask('conversation:join', { conversationId });
  await customerSocket.ask('conversation:read', { conversationId });
  assert.equal((await customer.get('/notifications')).body.unread, 0);
  customerSocket.disconnect();
  await settle(200);
  await say(agentSocket, conversationId, 'Any news?');
  await eventually(() => emailsTo(customer).length === 2);
  assert.equal((await customer.get('/notifications')).body.unread, 1);
});

test('nobody is emailed against their wish or at an unproven address', async () => {
  const unproven = await startChat({ emailVerified: false });
  const optedOut = await startChat();
  await optedOut.customer.put('/users/me', { name: 'Quiet', mobile: '', emailNotifications: false });
  const socket = await agent.socket();
  await say(socket, unproven.conversationId, 'Hi');
  await say(socket, optedOut.conversationId, 'Hi');
  await settle(300);
  assert.equal(emailsTo(unproven.customer).length, 0);
  assert.equal(emailsTo(optedOut.customer).length, 0);
});

test('somebody looking at the conversation is left alone', async () => {
  const { customer, conversationId } = await startChat();
  const customerSocket = await customer.socket();
  await customerSocket.ask('conversation:join', { conversationId });
  await say(await agent.socket(), conversationId, 'Hi');
  await settle(300);
  assert.equal((await customer.get('/notifications')).body.unread, 0);
  assert.equal(emailsTo(customer).length, 0);
});

test('the assigned agent hears about answers given elsewhere', async () => {
  const { customer, conversationId } = await startChat();
  const agentSocket = await agent.socket();
  await agent.post(`/conversations/${conversationId}/assign`, {});
  const notified = agentSocket.next('notification:new');
  await say(await customer.socket(), conversationId, 'One more thing');
  assert.equal((await notified).body, 'One more thing');
});
