const mongoose = require('mongoose');
const { companyField } = require('../companies/company.model');

const STATUSES = ['open', 'assigned', 'resolved'];
const { ObjectId } = mongoose.Schema.Types;

const conversationSchema = new mongoose.Schema(
  {
    company: companyField,
    customer: { type: ObjectId, ref: 'User', required: true },
    assignee: { type: ObjectId, ref: 'User', default: null },
    status: { type: String, enum: STATUSES, default: 'open', required: true },
    subject: { type: String, required: true },
    // Set when it started in the chat bubble of a website, with the page and the device.
    website: { type: ObjectId, ref: 'Website' },
    page: { _id: false, type: { url: String, title: String } },
    device: String,

    // Copied from the newest message, so lists need no second query.
    lastMessage: { _id: false, body: String, senderRole: String },
    lastMessageAt: { type: Date, required: true },

    unreadByCustomer: { type: Number, default: 0 },
    unreadByStaff: { type: Number, default: 0 },
    customerReadAt: Date,
    staffReadAt: Date,
    customerEmailedAt: { type: Date, default: null },

    firstReplyAt: Date,
    resolvedAt: Date,
    resolvedBy: { type: ObjectId, ref: 'User' },
    rating: { _id: false, type: { score: Number, comment: String, at: Date } },
  },
  { timestamps: true },
);

conversationSchema.index({ customer: 1, lastMessageAt: -1, _id: -1 });
conversationSchema.index({ company: 1, status: 1, lastMessageAt: -1, _id: -1 });
conversationSchema.index({ assignee: 1, status: 1, lastMessageAt: -1, _id: -1 });
conversationSchema.index({ company: 1, lastMessageAt: -1, _id: -1 });
conversationSchema.index({ website: 1, lastMessageAt: -1, _id: -1 });
conversationSchema.index({ company: 1, createdAt: 1 });

module.exports = { Conversation: mongoose.model('Conversation', conversationSchema), STATUSES };
