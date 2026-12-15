const Notification = require('./notification.model');
const mailer = require('./mailer');
const events = require('../../lib/events');
const presence = require('../../realtime/presence');
const { User } = require('../users/user.model');
const { Conversation } = require('../conversations/conversation.model');

const PAGE = 30;

const view = (notification) => ({
  id: notification.id,
  type: notification.type,
  title: notification.title,
  body: notification.body ?? null,
  conversationId: notification.conversation ? String(notification.conversation) : null,
  count: notification.count,
  read: Boolean(notification.readAt),
  at: notification.updatedAt,
});

async function notify(userId, { type, title, body, conversationId }) {
  const notification =
    type === 'message'
      ? await Notification.findOneAndUpdate(
          { user: userId, conversation: conversationId, type, readAt: null },
          { $set: { title, body }, $inc: { count: 1 } },
          { upsert: true, returnDocument: 'after', setDefaultsOnInsert: false },
        )
      : await Notification.create({ user: userId, conversation: conversationId, type, title, body });
  events.emit('notification.created', { userId: String(userId), notification: view(notification) });
}

async function list(userId) {
  const [items, unread] = await Promise.all([
    Notification.find({ user: userId }).sort({ updatedAt: -1 }).limit(PAGE),
    Notification.countDocuments({ user: userId, readAt: null }),
  ]);
  return { items: items.map(view), unread };
}

const markRead = (userId, filter = {}) =>
  Notification.updateMany({ user: userId, readAt: null, ...filter }, { $set: { readAt: new Date() } });

async function onMessage({ conversation, message, sender }) {
  if (message.kind !== 'text' && message.kind !== 'file') return;
  const fromCustomer = sender.role === 'customer';
  const recipientId = fromCustomer ? conversation.assignee?._id : conversation.customer._id;
  if (!recipientId || (await presence.isViewing(recipientId, conversation.id))) return;

  const preview = message.kind === 'file' ? `Sent a file: ${message.file.name}` : message.body.slice(0, 200);
  await notify(recipientId, {
    type: 'message',
    title: sender.displayName,
    body: preview,
    conversationId: conversation._id,
  });
  if (!fromCustomer) await emailMissedReply(conversation, sender, preview);
}

async function emailMissedReply(conversation, sender, preview) {
  if (await presence.isOnline(conversation.customer._id)) return;
  const customer = await User.findById(conversation.customer._id).populate('website');
  const { website } = customer;
  const wantsEmail = customer.preferences?.emailNotifications !== false;
  // In the chat bubble people enter an address for this one purpose.
  const to = website ? customer.contactEmail : customer.emailVerified && customer.email;
  if (!to || !wantsEmail) return;

  // One email until they read the conversation, however many replies follow.
  const claimed = await Conversation.updateOne(
    { _id: conversation._id, customerEmailedAt: null },
    { $set: { customerEmailedAt: new Date() } },
  );
  if (claimed.modifiedCount === 0) return;
  const reply = { agentName: sender.displayName, preview };
  if (website) {
    // The chat is in the browser they used there. The end of the address opens it.
    const link = `${conversation.page?.url ?? website.origins[0]}#baatein`;
    await mailer.sendMissedWebsiteReply(to, customer, { ...reply, websiteName: website.name, link });
  } else {
    await mailer.sendMissedReply(customer, { ...reply, conversationId: conversation.id });
  }
}

function start() {
  events.on('message.created', onMessage);
  events.on('conversation.transferred', ({ conversation, from, to }) =>
    notify(to._id, {
      type: 'transfer',
      title: `${from.displayName} passed you a conversation`,
      body: `${conversation.customer.displayName}: ${conversation.subject}`,
      conversationId: conversation._id,
    }),
  );
  events.on('conversation.rated', ({ conversation }) => {
    if (!conversation.assignee) return null;
    return notify(conversation.assignee._id, {
      type: 'rating',
      title: `${conversation.customer.displayName} gave you ${conversation.rating.score} out of 5`,
      body: conversation.rating.comment,
      conversationId: conversation._id,
    });
  });
}

module.exports = { start, list, markRead };
