const mongoose = require('mongoose');

const DAY_SECONDS = 24 * 60 * 60;

const notificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: ['message', 'transfer', 'rating'], required: true },
    title: { type: String, required: true },
    body: String,
    conversation: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation' },
    count: { type: Number, default: 1 },
    readAt: { type: Date, default: null },
  },
  { timestamps: true },
);

notificationSchema.index({ user: 1, updatedAt: -1 });
notificationSchema.index({ user: 1, readAt: 1 });
// Several unread messages in one conversation share a single notification.
notificationSchema.index(
  { user: 1, conversation: 1, type: 1 },
  { unique: true, partialFilterExpression: { readAt: null, type: 'message' } },
);
notificationSchema.index({ updatedAt: 1 }, { expireAfterSeconds: 90 * DAY_SECONDS });

module.exports = mongoose.model('Notification', notificationSchema);
