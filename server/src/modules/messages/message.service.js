const Message = require('./message.model');
const timeline = require('./timeline');
const { Conversation } = require('../conversations/conversation.model');
const conversationService = require('../conversations/conversation.service');
const fileService = require('../files/file.service');
const websiteService = require('../websites/website.service');
const events = require('../../lib/events');
const { describeDevice } = require('../../lib/device');
const { conflict, forbidden, tooMany } = require('../../lib/errors');

const PAGE = 40;
const MAX_ACTIVE_CONVERSATIONS = 5;
const DETAILS = ['sender', 'file'];

async function list(user, conversationId, before) {
  const conversation = await conversationService.getForUser(user, conversationId);
  const filter = { conversation: conversation._id };
  if (!user.isStaff) filter.kind = { $ne: 'note' };
  if (before) filter._id = { $lt: before };

  const found = await Message.find(filter).sort({ _id: -1 }).limit(PAGE + 1).populate(DETAILS);
  return { items: found.slice(0, PAGE).reverse(), hasMore: found.length > PAGE };
}

const findSent = (user, clientId) => Message.findOne({ sender: user._id, clientId }).populate(DETAILS);

async function startConversation(customer, { body, clientId, page }, userAgent) {
  if (customer.isStaff) throw forbidden('Only customers can start a conversation');
  const sent = await findSent(customer, clientId);
  if (sent) return conversationService.getForUser(customer, sent.conversation);

  const active = await Conversation.countDocuments({ customer: customer._id, status: { $ne: 'resolved' } });
  if (active >= MAX_ACTIVE_CONVERSATIONS) {
    throw tooMany('You already have several open conversations. Please continue in one of those.');
  }
  const conversation = await Conversation.create({
    company: customer.company,
    customer: customer._id,
    subject: body.replace(/\s+/g, ' ').slice(0, 120),
    ...(customer.website && {
      website: customer.website,
      page: await websiteService.pageOf(customer.website, page),
      device: describeDevice(userAgent),
    }),
    lastMessageAt: new Date(),
  });
  await send(customer, { conversationId: conversation.id, kind: 'text', body, clientId });
  return conversationService.getForUser(customer, conversation._id);
}

async function send(user, { conversationId, kind, body = '', fileId, clientId }) {
  const sent = await findSent(user, clientId);
  if (sent) return sent;

  let conversation = await conversationService.getForUser(user, conversationId);
  if (kind === 'note' && !user.isStaff) throw forbidden();
  const file = kind === 'file' ? await fileService.getUploaded(user, conversation, fileId) : undefined;
  if (kind !== 'note' && user.isStaff) conversation = await takeForReply(user, conversation);

  let message;
  try {
    message = await timeline.add({ conversation, sender: user, kind, body, file, clientId });
  } catch (error) {
    // The same message arrived twice at once and the other one was first.
    if (error.code === 11000) return findSent(user, clientId);
    throw error;
  }
  if (kind !== 'note') await updateConversation(conversation, user, message);
  return message;
}

// Answering an unassigned conversation takes it. One that a colleague is
// handling has to be taken over on purpose.
async function takeForReply(agent, conversation) {
  if (conversation.status === 'assigned' && !conversation.assignee._id.equals(agent._id)) {
    throw conflict(`${conversation.assignee.displayName} is handling this conversation. Take over to reply.`);
  }
  return conversationService.assignToSelf(agent, conversation._id);
}

async function updateConversation(conversation, sender, message) {
  const fromStaff = sender.isStaff;
  const set = {
    lastMessage: {
      body: message.kind === 'file' ? message.file.name : message.body.slice(0, 200),
      senderRole: sender.role,
    },
    lastMessageAt: message.createdAt,
  };
  if (fromStaff && !conversation.firstReplyAt) set.firstReplyAt = message.createdAt;

  let updated = await Conversation.findByIdAndUpdate(
    conversation._id,
    { $set: set, $inc: fromStaff ? { unreadByCustomer: 1 } : { unreadByStaff: 1 } },
    { returnDocument: 'after' },
  ).populate(conversationService.RELATED);
  // Looked at after the update, because an agent may have resolved it a moment ago.
  if (!fromStaff && updated.status === 'resolved') updated = (await reopen(updated, sender)) ?? updated;
  events.emit('conversation.changed', { conversation: updated });
}

async function reopen({ _id }, customer) {
  const conversation = await Conversation.findOneAndUpdate(
    { _id, status: 'resolved' },
    { $set: { status: 'open', assignee: null }, $unset: { resolvedAt: 1, resolvedBy: 1 } },
    { returnDocument: 'after' },
  ).populate(conversationService.RELATED);
  if (conversation) {
    const body = `${customer.displayName} reopened the conversation`;
    await timeline.add({ conversation, sender: customer, kind: 'event', body });
  }
  return conversation;
}

module.exports = { list, startConversation, send };
