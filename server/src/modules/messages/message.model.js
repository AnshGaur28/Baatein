const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

const messageSchema = new mongoose.Schema(
  {
    conversation: { type: ObjectId, ref: 'Conversation', required: true },
    sender: { type: ObjectId, ref: 'User', required: true },
    // text and file: part of the chat. note: staff only. event: "Asha joined".
    kind: { type: String, enum: ['text', 'file', 'note', 'event'], required: true },
    body: { type: String, default: '' },
    file: { type: ObjectId, ref: 'File' },
    // Chosen by the sender's app, so a retry never posts a message twice.
    clientId: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

messageSchema.index({ conversation: 1, _id: -1 });
messageSchema.index(
  { sender: 1, clientId: 1 },
  { unique: true, partialFilterExpression: { clientId: { $type: 'string' } } },
);

module.exports = mongoose.model('Message', messageSchema);
