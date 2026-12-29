const mongoose = require('mongoose');

// Links sent by email: address verification, password reset and staff invites.
const oneTimeTokenSchema = new mongoose.Schema(
  {
    purpose: { type: String, enum: ['verify-email', 'reset-password', 'invite'], required: true },
    tokenHash: { type: String, required: true, unique: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    email: { type: String, required: true, lowercase: true },
    // Only for invites.
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'Company' },
    role: { type: String, enum: ['agent', 'admin'] },
    // Whoever opens it did not have to get the email.
    linkShown: Boolean,
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

oneTimeTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
oneTimeTokenSchema.index({ purpose: 1, email: 1 });

module.exports = mongoose.model('OneTimeToken', oneTimeTokenSchema);
