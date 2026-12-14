const Message = require('./message.model');
const events = require('../../lib/events');

// Writes one entry to a conversation and announces it. What the entry means for
// the conversation itself is up to the caller.
async function add({ conversation, sender, kind, body, file, clientId }) {
  const message = new Message({
    conversation: conversation._id,
    sender: sender._id,
    kind,
    body,
    file: file?._id,
    clientId,
  });
  await message.save();
  message.$set({ sender, file });
  events.emit('message.created', { conversation, message, sender });
  return message;
}

module.exports = { add };
