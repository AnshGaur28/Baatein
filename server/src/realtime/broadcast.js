const rooms = require('./rooms');
const events = require('../lib/events');
const messageView = require('../modules/messages/message.view');
const { forCustomer, forStaff } = require('../modules/conversations/conversation.view');

// Turns what happened in the services into socket events.
function start(io) {
  events.on('message.created', ({ message }) => {
    const room = message.kind === 'note' ? rooms.conversationStaff : rooms.conversation;
    io.to(room(message.conversation)).emit('message:new', messageView(message));
  });

  events.on('conversation.changed', ({ conversation }) => {
    io.to(rooms.staff(conversation.company)).emit('conversation:updated', forStaff(conversation));
    io.to(rooms.user(conversation.customer.id)).emit('conversation:updated', forCustomer(conversation));
  });

  events.on('notification.created', ({ userId, notification }) => {
    io.to(rooms.user(userId)).emit('notification:new', notification);
  });

  events.on('session.revoked', ({ sessionId }) => {
    io.in(rooms.session(sessionId)).disconnectSockets(true);
  });
}

module.exports = { start };
