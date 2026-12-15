const mongoose = require('mongoose');

const ROLES = ['customer', 'agent', 'admin'];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, maxlength: 80 },
    // Only staff accounts created with scripts/setAdminPassword.js have one.
    username: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    emailVerified: { type: Boolean, default: false },
    password: { type: String, select: false },
    identities: [
      {
        _id: false,
        provider: { type: String, enum: ['google', 'x'], required: true },
        providerId: { type: String, required: true },
      },
    ],
    role: { type: String, enum: ROLES, required: true, default: 'customer' },
    avatarUrl: String,
    mobile: String,
    disabledAt: Date,
    lastSeenAt: Date,
    preferences: {
      emailNotifications: { type: Boolean, default: true },
    },
  },
  { timestamps: true },
);

userSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } } });
userSchema.index(
  { 'identities.provider': 1, 'identities.providerId': 1 },
  { unique: true, partialFilterExpression: { 'identities.providerId': { $type: 'string' } } },
);
userSchema.index({ role: 1, name: 1 });

userSchema.virtual('displayName').get(function displayName() {
  return this.name || this.username || this.email || 'Unknown';
});

userSchema.virtual('isStaff').get(function isStaff() {
  return this.role === 'agent' || this.role === 'admin';
});

const User = mongoose.model('User', userSchema);

module.exports = { User, ROLES };
