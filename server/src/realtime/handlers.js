const { z } = require('zod');
const rooms = require('./rooms');
const conversationService = require('../modules/conversations/conversation.service');
const messageService = require('../modules/messages/message.service');
const messageView = require('../modules/messages/message.view');
const notificationService = require('../modules/notifications/notification.service');
const { publicUser } = require('../modules/users/user.view');
const { objectId } = require('../lib/validate');

const inConversation = z.object({ conversationId: objectId });
const typing = inConversation.extend({ typing: z.boolean() });
const text = { body: z.string().trim().min(1, 'Write a message first').max(5000, 'That message is too long') };
const base = { conversationId: objectId, clientId: z.uuid() };
const message = z.discriminatedUnion('kind', [
  z.object({ ...base, ...text, kind: z.literal('text') }),
  z.object({ ...base, ...text, kind: z.literal('note') }),
  z.object({ ...base, kind: z.literal('file'), fileId: objectId }),
]);

// Each handler gets checked input and returns what the sender is told.
// Access is checked by the services on every event, not only when joining.
module.exports = {
  'conversation:join': {
    schema: inConversation,
    async run({ conversationId }, { socket, user }) {
      await conversationService.getForUser(user, conversationId);
      await socket.join(rooms.conversation(conversationId));
      if (user.isStaff) await socket.join(rooms.conversationStaff(conversationId));
      // Whoever is looking at the conversation knows what happened in it.
      await notificationService.markRead(user._id, { conversation: conversationId });
    },
  },

  'conversation:leave': {
    schema: inConversation,
    async run({ conversationId }, { socket }) {
      await socket.leave(rooms.conversation(conversationId));
      await socket.leave(rooms.conversationStaff(conversationId));
    },
  },

  'conversation:read': {
    schema: inConversation,
    run: ({ conversationId }, { user }) => conversationService.markRead(user, conversationId),
  },

  'message:send': {
    schema: message,
    limited: true,
    run: async (input, { user }) => ({ message: messageView(await messageService.send(user, input)) }),
  },

  typing: {
    schema: typing,
    async run({ conversationId, typing: isTyping }, { socket, user }) {
      // Being in the room proves access, which saves a query per key press.
      if (!socket.rooms.has(rooms.conversation(conversationId))) return;
      socket
        .to(rooms.conversation(conversationId))
        .emit('typing', { conversationId, user: publicUser(user), typing: isTyping });
    },
  },
};
