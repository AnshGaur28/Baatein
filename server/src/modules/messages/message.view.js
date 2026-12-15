const { publicUser } = require('../users/user.view');

module.exports = (message) => ({
  id: message.id,
  conversationId: String(message.conversation),
  kind: message.kind,
  body: message.body,
  sender: publicUser(message.sender) ?? { id: null, name: 'Deleted user', role: 'customer', avatarUrl: null },
  file: message.file
    ? { id: message.file.id, name: message.file.name, type: message.file.type, size: message.file.size }
    : null,
  clientId: message.clientId ?? null,
  createdAt: message.createdAt,
});
