const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, uuid, settle, eventually } = require('./helpers');

let app;
let agent;
let admin;
before(async () => {
  app = await startServer();
  agent = await app.createPerson('agent');
  admin = await app.createPerson('admin');
});
after(() => app.stop());

async function startChat(body = 'My order never arrived') {
  const customer = await app.createPerson('customer');
  const { body: conversation } = await customer.post('/conversations', { body, clientId: uuid() });
  return { customer, conversation, id: conversation.id };
}

async function join(person, conversationId) {
  const socket = await person.socket();
  assert.deepEqual(await socket.ask('conversation:join', { conversationId }), { ok: true });
  return socket;
}

const say = (socket, conversationId, body, extra) =>
  socket.ask('message:send', { conversationId, kind: 'text', body, clientId: uuid(), ...extra });

describe('a conversation from start to finish', () => {
  test('customer asks, agent answers, resolves and gets rated', async () => {
    const team = await agent.socket();
    const arrived = team.next('conversation:updated');
    const { customer, id } = await startChat();
    assert.equal((await arrived).subject, 'My order never arrived');

    const customerSocket = await join(customer, id);
    const agentSocket = await join(agent, id);

    const received = customerSocket.next('message:new', (message) => message.kind === 'text');
    const sent = await say(agentSocket, id, 'Let me look that up');
    assert.equal(sent.ok, true);
    assert.equal((await received).body, 'Let me look that up');

    const { body: taken } = await agent.get(`/conversations/${id}`);
    assert.equal(taken.status, 'assigned');
    assert.equal(taken.assignee.id, agent.id, 'answering takes the conversation');

    assert.equal((await customer.post(`/conversations/${id}/rating`, { score: 5 })).status, 409, 'not resolved yet');
    assert.equal((await agent.post(`/conversations/${id}/resolve`, {})).body.status, 'resolved');
    const rated = await customer.post(`/conversations/${id}/rating`, { score: 4, comment: 'Quick' });
    assert.deepEqual(rated.body.rating, { score: 4, comment: 'Quick' });
    assert.equal((await customer.post(`/conversations/${id}/rating`, { score: 1 })).status, 409, 'rated once');

    const { body: history } = await customer.get(`/conversations/${id}/messages`);
    assert.deepEqual(
      history.items.map((message) => message.body),
      ['My order never arrived', 'Agent 1 joined', 'Let me look that up', 'Agent 1 marked this as resolved'],
    );
  });

  test('writing again reopens a resolved conversation', async () => {
    const { customer, id } = await startChat();
    await agent.post(`/conversations/${id}/resolve`, {});
    await say(await join(customer, id), id, 'It still does not work');
    const { body } = await agent.get(`/conversations/${id}`);
    assert.equal(body.status, 'open');
    assert.equal(body.assignee, null);
    assert.equal(body.resolvedAt, null);
  });
});

describe('who may do what', () => {
  test("a customer cannot reach somebody else's conversation", async () => {
    const { id } = await startChat();
    const stranger = await app.createPerson('customer');
    const socket = await stranger.socket();

    assert.equal((await stranger.get(`/conversations/${id}`)).status, 404);
    assert.equal((await stranger.get(`/conversations/${id}/messages`)).status, 404);
    assert.equal((await stranger.post(`/conversations/${id}/resolve`, {})).status, 403);
    assert.equal((await socket.ask('conversation:join', { conversationId: id })).error.code, 'not_found');
    assert.equal((await say(socket, id, 'hi')).error.code, 'not_found');
    assert.equal((await stranger.get('/conversations?view=all')).body.items.length, 0);

    const owner = await join(agent, id);
    let leaked = false;
    owner.on('typing', () => {
      leaked = true;
    });
    await socket.ask('typing', { conversationId: id, typing: true });
    await settle();
    assert.equal(leaked, false);
  });

  test('notes never reach the customer', async () => {
    const { customer, id } = await startChat();
    const customerSocket = await join(customer, id);
    const agentSocket = await join(agent, id);
    const seen = [];
    customerSocket.on('message:new', (message) => seen.push(message));

    const note = await say(agentSocket, id, 'Sounds like a refund', { kind: 'note' });
    assert.equal(note.message.kind, 'note');
    assert.equal((await say(customerSocket, id, 'sneaky', { kind: 'note' })).error.code, 'forbidden');
    await settle();

    assert.deepEqual(seen, []);
    const fromCustomer = (await customer.get(`/conversations/${id}/messages`)).body.items;
    const fromAgent = (await agent.get(`/conversations/${id}/messages`)).body.items;
    assert.ok(!fromCustomer.some((message) => message.kind === 'note'));
    assert.ok(fromAgent.some((message) => message.kind === 'note'));
    assert.equal((await customer.get(`/conversations/${id}`)).body.lastMessage.body, 'My order never arrived');
  });

  test('a colleague has to take over before answering', async () => {
    const { id } = await startChat();
    await agent.post(`/conversations/${id}/assign`, {});
    const socket = await join(admin, id);
    const refused = await say(socket, id, 'Me too');
    assert.equal(refused.ok, false);
    assert.match(refused.error.message, /Agent 1 is handling/);

    await admin.post(`/conversations/${id}/assign`, {});
    assert.equal((await say(socket, id, 'I have it now')).ok, true);
  });

  test('when two agents grab a conversation, one gets it', async () => {
    const { id } = await startChat();
    const results = await Promise.all([agent, admin].map((person) => person.post(`/conversations/${id}/assign`, {})));
    const winners = results.filter((result) => result.status === 200);
    // Both can succeed only one after the other, which is an ordinary take-over.
    assert.ok(winners.length >= 1);
    const { body } = await agent.get(`/conversations/${id}`);
    assert.equal(body.status, 'assigned');
    const { body: history } = await agent.get(`/conversations/${id}/messages`);
    const joined = history.items.filter((message) => message.kind === 'event');
    assert.equal(joined.length, winners.length);
    assert.match(joined.at(-1).body, new RegExp(body.assignee.name));
  });

  test('a conversation can be passed on with a note', async () => {
    const { customer, id } = await startChat();
    await agent.post(`/conversations/${id}/assign`, {});
    const moved = await agent.post(`/conversations/${id}/transfer`, { agentId: admin.id, note: 'VIP' });
    assert.equal(moved.body.assignee.id, admin.id);
    assert.equal((await agent.post(`/conversations/${id}/transfer`, { agentId: customer.id })).status, 400);

    await eventually(async () =>
      (await admin.get('/notifications')).body.items.some((item) => item.type === 'transfer'),
    );
  });
});

describe('messages', () => {
  test('sending the same message again does not post it twice', async () => {
    const { customer, id } = await startChat();
    const socket = await join(customer, id);
    const clientId = uuid();
    const results = await Promise.all([1, 2, 3].map(() => say(socket, id, 'only once', { clientId })));
    assert.equal(new Set(results.map((result) => result.message.id)).size, 1);
    const { body } = await customer.get(`/conversations/${id}/messages`);
    assert.equal(body.items.filter((message) => message.body === 'only once').length, 1);
    assert.equal((await agent.get(`/conversations/${id}`)).body.unread, 2);
  });

  test('starting a conversation twice by accident opens one', async () => {
    const customer = await app.createPerson('customer');
    const request = { body: 'Hello', clientId: uuid() };
    const first = await customer.post('/conversations', request);
    const second = await customer.post('/conversations', request);
    assert.equal(first.body.id, second.body.id);
  });

  test('invalid input is refused without closing the connection', async () => {
    const { customer, id } = await startChat();
    const socket = await join(customer, id);
    for (const payload of [null, {}, { conversationId: { $ne: null }, kind: 'text', body: 'x', clientId: uuid() }]) {
      assert.equal((await socket.ask('message:send', payload)).error.code, 'bad_request');
    }
    assert.equal((await say(socket, id, '   ')).ok, false);
    assert.equal((await say(socket, id, 'x'.repeat(5001))).ok, false);
    assert.equal((await say(socket, id, 'still works')).ok, true);
  });

  test('flooding is slowed down', async () => {
    const { customer, id } = await startChat();
    const socket = await join(customer, id);
    const results = await Promise.all(Array.from({ length: 25 }, (_, index) => say(socket, id, `message ${index}`)));
    assert.equal(results.filter((result) => result.ok).length, 20);
    assert.equal(results.at(-1).error.code, 'rate_limited');
  });

  test('older messages are loaded page by page', async () => {
    const Message = require('../src/modules/messages/message.model');
    const { customer, id } = await startChat('first');
    await Message.insertMany(
      Array.from({ length: 90 }, (_, index) => ({
        conversation: id,
        sender: customer.id,
        kind: 'text',
        body: `number ${index}`,
      })),
    );
    const all = [];
    let before = '';
    let pages = 0;
    do {
      const { body } = await customer.get(`/conversations/${id}/messages${before && `?before=${before}`}`);
      all.unshift(...body.items);
      before = body.hasMore ? body.items[0].id : null;
      pages += 1;
    } while (before);
    assert.equal(pages, 3);
    assert.equal(all.length, 91);
    assert.equal(all[0].body, 'first');
    assert.equal(new Set(all.map((message) => message.id)).size, 91);
  });

  test('unread counts and read receipts follow along', async () => {
    const { customer, id } = await startChat();
    const customerSocket = await join(customer, id);
    const agentSocket = await join(agent, id);
    assert.equal((await agent.get(`/conversations/${id}`)).body.unread, 1);

    await say(agentSocket, id, 'Hello');
    const read = customerSocket.next('conversation:updated', (update) => update.staffReadAt);
    await agentSocket.ask('conversation:read', { conversationId: id });
    await read;
    assert.equal((await agent.get(`/conversations/${id}`)).body.unread, 0);
    assert.equal((await customer.get(`/conversations/${id}`)).body.unread, 1);

    await customerSocket.ask('conversation:read', { conversationId: id });
    const { body } = await agent.get(`/conversations/${id}`);
    assert.ok(new Date(body.customerReadAt) >= new Date(body.lastMessageAt));
  });

  test('typing is shown to the other side', async () => {
    const { customer, id } = await startChat();
    const customerSocket = await join(customer, id);
    const agentSocket = await join(agent, id);
    const shown = agentSocket.next('typing');
    await customerSocket.ask('typing', { conversationId: id, typing: true });
    assert.equal((await shown).user.id, customer.id);
  });
});

describe('the inbox', () => {
  test('views, search and counts', async () => {
    const { customer, id } = await startChat('Broken (zipper) on jacket');
    const inView = async (query) =>
      (await agent.get(`/conversations?${query}`)).body.items.some((conversation) => conversation.id === id);

    assert.equal(await inView('view=queue'), true);
    assert.equal(await inView('view=mine'), false);
    assert.equal(await inView('search=(ZIPPER)'), true, 'special characters are only text');
    assert.equal(await inView(`search=${encodeURIComponent(customer.email)}`), true);
    assert.equal(await inView('search=.*nothing'), false);

    const before = (await agent.get('/conversations/counts')).body;
    await agent.post(`/conversations/${id}/assign`, {});
    const now = (await agent.get('/conversations/counts')).body;
    assert.equal(now.queue, before.queue - 1);
    assert.equal(now.mine, before.mine + 1);
    assert.equal(await inView('view=mine'), true);
  });

  test('the list continues where the last page stopped', async () => {
    const { Conversation } = require('../src/modules/conversations/conversation.model');
    const { HOME } = require('../src/modules/companies/company.model');
    const customer = await app.createPerson('customer');
    const sameMoment = new Date('2026-01-01T00:00:00Z');
    await Conversation.insertMany(
      Array.from({ length: 65 }, (_, index) => ({
        company: HOME,
        customer: customer.id,
        subject: `chat ${index}`,
        lastMessageAt: sameMoment,
      })),
    );
    const ids = [];
    let cursor = '';
    do {
      const { body } = await agent.get(`/conversations?customerId=${customer.id}&cursor=${cursor}`);
      ids.push(...body.items.map((conversation) => conversation.id));
      cursor = body.nextCursor;
    } while (cursor);
    assert.equal(ids.length, 65);
    assert.equal(new Set(ids).size, 65);
    assert.equal((await agent.get('/conversations?cursor=garbage')).status, 400);
  });
});

test('people come online and go offline', async () => {
  const team = await agent.socket();
  const customer = await app.createPerson('customer');
  const cameOnline = team.next('presence', (update) => update.userId === customer.id && update.online);
  const socket = await customer.socket();
  await cameOnline;
  const { body } = await customer.post('/conversations', { body: 'Hi', clientId: uuid() });
  assert.equal((await agent.get(`/conversations/${body.id}`)).body.otherSideOnline, true);
  socket.disconnect();
  await eventually(async () => !(await agent.get(`/conversations/${body.id}`)).body.otherSideOnline);
});
