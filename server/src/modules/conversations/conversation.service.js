const mongoose = require('mongoose');
const { Conversation } = require('./conversation.model');
const { User } = require('../users/user.model');
const timeline = require('../messages/timeline');
const events = require('../../lib/events');
const { badRequest, conflict, forbidden, notFound } = require('../../lib/errors');

const PAGE = 30;
const RELATED = ['customer', 'assignee', 'website'];

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Staff can open every conversation of their company, customers only their own. Others get the
// same answer as for a conversation that does not exist.
async function getForUser(user, conversationId) {
  const conversation = await Conversation.findById(conversationId).populate(RELATED);
  const allowed =
    conversation &&
    (user.isStaff ? conversation.company.equals(user.company) : conversation.customer._id.equals(user._id));
  if (!allowed) throw notFound('Conversation not found');
  return conversation;
}

const encodeCursor = (conversation) =>
  Buffer.from(`${conversation.lastMessageAt.getTime()}.${conversation.id}`).toString('base64url');

function cursorFilter(cursor) {
  const [time, id] = Buffer.from(cursor, 'base64url').toString().split('.');
  if (!Number(time) || !mongoose.isObjectIdOrHexString(id)) throw badRequest('Invalid cursor');
  const at = new Date(Number(time));
  return {
    $or: [{ lastMessageAt: { $lt: at } }, { lastMessageAt: at, _id: { $lt: new mongoose.Types.ObjectId(id) } }],
  };
}

const VIEWS = {
  queue: () => ({ status: 'open' }),
  mine: (user) => ({ status: 'assigned', assignee: user._id }),
  team: (user) => ({ status: 'assigned', assignee: { $ne: user._id } }),
  resolved: () => ({ status: 'resolved' }),
  all: () => ({}),
};

async function searchFilter(company, text) {
  const pattern = new RegExp(escapeRegex(text), 'i');
  const customers = await User.find({
    company,
    role: 'customer',
    $or: [{ name: pattern }, { email: pattern }, { contactEmail: pattern }],
  })
    .select('_id')
    .limit(100);
  return { $or: [{ subject: pattern }, { customer: { $in: customers.map((customer) => customer._id) } }] };
}

// "none" is for conversations that started in the app itself.
const websiteFilter = (websiteId) => (websiteId ? { website: websiteId === 'none' ? null : websiteId } : {});

async function list(user, { view, search, customerId, websiteId, cursor }) {
  const filters = [];
  if (user.isStaff) {
    filters.push({ company: user.company }, VIEWS[view](user), websiteFilter(websiteId));
    if (customerId) filters.push({ customer: customerId });
    if (search) filters.push(await searchFilter(user.company, search));
  } else {
    filters.push({ customer: user._id });
  }
  if (cursor) filters.push(cursorFilter(cursor));

  const found = await Conversation.find({ $and: filters })
    .sort({ lastMessageAt: -1, _id: -1 })
    .limit(PAGE + 1)
    .populate(RELATED);
  const items = found.slice(0, PAGE);
  return { items, nextCursor: found.length > PAGE ? encodeCursor(items.at(-1)) : null };
}

async function counts(user, { websiteId }) {
  const scope = { company: user.company, ...websiteFilter(websiteId) };
  const [queue, mine, team, mineUnread] = await Promise.all([
    ...['queue', 'mine', 'team'].map((view) => Conversation.countDocuments({ ...VIEWS[view](user), ...scope })),
    Conversation.countDocuments({ ...VIEWS.mine(user), ...scope, unreadByStaff: { $gt: 0 } }),
  ]);
  return { queue, mine, team, mineUnread };
}

// Applies the change only while the conversation is still in the expected
// state, so two agents can never both take it.
async function change(conversationId, expected, update) {
  const conversation = await Conversation.findOneAndUpdate({ _id: conversationId, ...expected }, update, {
    returnDocument: 'after',
  }).populate(RELATED);
  if (!conversation) throw conflict('Somebody else just changed this conversation');
  return conversation;
}

const asItWas = (conversation) => ({
  status: conversation.status,
  assignee: conversation.assignee?._id ?? null,
});

const assignTo = (agent, conversation) =>
  change(conversation._id, asItWas(conversation), {
    $set: { status: 'assigned', assignee: agent._id },
    $unset: { resolvedAt: 1, resolvedBy: 1 },
  });

async function assignToSelf(agent, conversationId) {
  const conversation = await getForUser(agent, conversationId);
  if (conversation.status === 'assigned' && conversation.assignee?._id.equals(agent._id)) return conversation;
  const assigned = await assignTo(agent, conversation);
  await timeline.add({ conversation: assigned, sender: agent, kind: 'event', body: `${agent.displayName} joined` });
  events.emit('conversation.changed', { conversation: assigned });
  return assigned;
}

async function transfer(agent, conversationId, { agentId, note }) {
  const conversation = await getForUser(agent, conversationId);
  const target = await User.findOne({
    _id: agentId,
    company: agent.company,
    role: { $in: ['agent', 'admin'] },
    disabledAt: null,
  });
  if (!target) throw badRequest('That colleague is not available');
  if (conversation.status === 'assigned' && conversation.assignee?._id.equals(target._id)) {
    throw conflict(`${target.displayName} already has this conversation`);
  }
  const moved = await assignTo(target, conversation);
  if (note) await timeline.add({ conversation: moved, sender: agent, kind: 'note', body: note });
  await timeline.add({
    conversation: moved,
    sender: agent,
    kind: 'event',
    body: `${agent.displayName} passed the conversation to ${target.displayName}`,
  });
  events.emit('conversation.changed', { conversation: moved });
  if (!target._id.equals(agent._id)) {
    events.emit('conversation.transferred', { conversation: moved, from: agent, to: target });
  }
  return moved;
}

async function resolve(agent, conversationId) {
  const conversation = await getForUser(agent, conversationId);
  if (conversation.status === 'resolved') throw conflict('This conversation is already resolved');
  const resolved = await change(conversation._id, asItWas(conversation), {
    $set: {
      status: 'resolved',
      assignee: conversation.assignee?._id ?? agent._id,
      resolvedAt: new Date(),
      resolvedBy: agent._id,
      unreadByStaff: 0,
    },
    $unset: { rating: 1 },
  });
  await timeline.add({
    conversation: resolved,
    sender: agent,
    kind: 'event',
    body: `${agent.displayName} marked this as resolved`,
  });
  events.emit('conversation.changed', { conversation: resolved });
  return resolved;
}

async function rate(customer, conversationId, { score, comment }) {
  const conversation = await getForUser(customer, conversationId);
  if (customer.isStaff) throw forbidden('Only the customer can rate a conversation');
  if (conversation.status !== 'resolved') throw conflict('You can rate a conversation once it is resolved');
  if (conversation.rating) throw conflict('You already rated this conversation');
  const rated = await change(
    conversation._id,
    { status: 'resolved', rating: null },
    { $set: { rating: { score, comment, at: new Date() } } },
  );
  events.emit('conversation.changed', { conversation: rated });
  events.emit('conversation.rated', { conversation: rated });
  return rated;
}

async function markRead(user, conversationId) {
  const conversation = await getForUser(user, conversationId);
  const unread = user.isStaff ? 'unreadByStaff' : 'unreadByCustomer';
  const readAt = user.isStaff ? 'staffReadAt' : 'customerReadAt';
  // A colleague looking along must not hide new messages from the assignee.
  const isReader = !user.isStaff || conversation.assignee?._id.equals(user._id);
  if (!isReader || conversation[unread] === 0) return;

  const update = { [unread]: 0, [readAt]: new Date() };
  if (!user.isStaff) update.customerEmailedAt = null;
  const updated = await Conversation.findByIdAndUpdate(
    conversation._id,
    { $set: update },
    { returnDocument: 'after', timestamps: false },
  ).populate(RELATED);
  events.emit('conversation.changed', { conversation: updated });
}

// Puts the conversations of somebody who left back in the queue.
async function releaseAll(agentId) {
  const conversations = await Conversation.find({ assignee: agentId, status: 'assigned' }).select('_id');
  for (const { _id } of conversations) {
    const conversation = await Conversation.findOneAndUpdate(
      { _id, assignee: agentId, status: 'assigned' },
      { $set: { status: 'open', assignee: null } },
      { returnDocument: 'after' },
    ).populate(RELATED);
    if (conversation) events.emit('conversation.changed', { conversation });
  }
}

module.exports = {
  RELATED,
  getForUser,
  list,
  counts,
  assignToSelf,
  transfer,
  resolve,
  rate,
  markRead,
  releaseAll,
};
