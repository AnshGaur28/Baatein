const bcrypt = require('bcrypt');
const { User } = require('../users/user.model');
const { HOME } = require('../companies/company.model');
const oneTimeTokens = require('./oneTimeToken.service');
const tokenService = require('./token.service');
const mailer = require('../notifications/mailer');
const { badRequest, unauthorized, conflict } = require('../../lib/errors');

const BCRYPT_ROUNDS = 12;
// Compared against when there is no such user, so that a wrong password and an
// unknown email take equally long.
const DUMMY_HASH = bcrypt.hashSync('no such user', BCRYPT_ROUNDS);

const hashPassword = (password) => bcrypt.hash(password, BCRYPT_ROUNDS);

async function sendVerification(user) {
  const { token } = await oneTimeTokens.issue('verify-email', { user: user._id, email: user.email });
  await mailer.sendVerifyEmail(user, token);
}

async function register({ name, email, password }) {
  const existing = await User.findOne({ email }).select('+password');
  // Customers from version 1 have an email but no password, so they can claim
  // their account by signing up. Nothing private is attached to those accounts.
  const canClaim =
    existing?.role === 'customer' && !existing.password && !existing.identities.length && !existing.emailVerified;
  if (existing && !canClaim) throw conflict('There is already an account with this email. Please sign in.');

  const user = existing ?? new User({ email, role: 'customer', company: HOME });
  user.set({ name, password: await hashPassword(password) });
  try {
    await user.save();
  } catch (error) {
    if (error.code === 11000) throw conflict('There is already an account with this email. Please sign in.');
    throw error;
  }
  await sendVerification(user);
  return user;
}

async function login({ identifier, password }) {
  const query = identifier.includes('@') ? { email: identifier.toLowerCase() } : { username: identifier };
  const user = await User.findOne(query).select('+password');
  const matches = await bcrypt.compare(password, user?.password || DUMMY_HASH);
  if (!user?.password || !matches || user.disabledAt) {
    throw unauthorized('That email and password do not match');
  }
  return user;
}

async function verifyEmail(token) {
  const { user, email } = await oneTimeTokens.consume('verify-email', token);
  // The address is checked too, in case it changed after the link was sent.
  await User.updateOne({ _id: user, email }, { $set: { emailVerified: true } });
}

// Always answers the same, so it does not reveal who has an account.
async function requestPasswordReset(email) {
  const user = await User.findOne({ email, disabledAt: null });
  if (!user) return;
  const { token } = await oneTimeTokens.issue('reset-password', { user: user._id, email });
  await mailer.sendPasswordReset(user, token);
}

async function resetPassword({ token, password }) {
  const { user: userId, email } = await oneTimeTokens.consume('reset-password', token);
  const user = await User.findOne({ _id: userId, email, disabledAt: null });
  if (!user) throw badRequest('This link is no longer valid. Please ask for a new one.');
  // Opening the emailed link also proves the address belongs to this person.
  user.set({ password: await hashPassword(password), emailVerified: true });
  await user.save();
  await tokenService.revokeUserSessions(user._id);
}

async function changePassword(userId, sessionId, { currentPassword, password }) {
  const user = await User.findById(userId).select('+password');
  if (user.password && !(await bcrypt.compare(currentPassword ?? '', user.password))) {
    throw badRequest('Your current password is not correct');
  }
  user.password = await hashPassword(password);
  await user.save();
  await tokenService.revokeUserSessions(userId, { except: sessionId });
}

async function previewInvite(token) {
  const invite = await oneTimeTokens.find('invite', token);
  return { email: invite.email, role: invite.role };
}

async function acceptInvite(token, { name, password }) {
  const invite = await oneTimeTokens.consume('invite', token);
  const user = (await User.findOne({ email: invite.email })) ?? new User({ email: invite.email });
  if (user.disabledAt) throw badRequest('This account is switched off. Ask an admin to switch it on again.');
  // The admin who saw the link could open it too, and so get into an account that
  // is not theirs. Nor does it prove whose address this is.
  if (!user.isNew && invite.linkShown) {
    throw badRequest('There is already an account with this email. Ask for a new invitation.');
  }
  if (user.isStaff && !user.company.equals(invite.company)) {
    throw badRequest('This email already belongs to the team of another company');
  }
  user.set({
    name,
    role: invite.role,
    company: invite.company,
    emailVerified: !invite.linkShown,
    password: await hashPassword(password),
  });
  await user.save();
  await tokenService.revokeUserSessions(user._id);
  return user;
}

module.exports = {
  hashPassword,
  register,
  login,
  sendVerification,
  verifyEmail,
  requestPasswordReset,
  resetPassword,
  changePassword,
  previewInvite,
  acceptInvite,
};
