const { isHome } = require('../companies/company.model');

// What other people in a conversation may see.
const publicUser = (user) =>
  user && { id: user.id, name: user.displayName, role: user.role, avatarUrl: user.avatarUrl ?? null };

// What staff see about a customer or a colleague.
const staffUser = (user) =>
  user && {
    ...publicUser(user),
    email: user.email ?? user.contactEmail ?? null,
    emailVerified: user.emailVerified,
    mobile: user.mobile ?? null,
    createdAt: user.createdAt ?? user._id.getTimestamp(),
    lastSeenAt: user.lastSeenAt ?? null,
    disabled: Boolean(user.disabledAt),
  };

// What people see about themselves. Load the user with +password for hasPassword.
const ownUser = (user) => ({
  ...staffUser(user),
  // Admins of the company that runs Baatein also look after the other companies.
  home: user.isStaff && isHome(user.company),
  username: user.username ?? null,
  hasPassword: Boolean(user.password),
  providers: user.identities.map((identity) => identity.provider),
  preferences: { emailNotifications: user.preferences?.emailNotifications ?? true },
});

module.exports = { publicUser, staffUser, ownUser };
