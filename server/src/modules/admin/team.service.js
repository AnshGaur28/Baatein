const OneTimeToken = require('../auth/oneTimeToken.model');
const oneTimeTokens = require('../auth/oneTimeToken.service');
const tokenService = require('../auth/token.service');
const conversationService = require('../conversations/conversation.service');
const mailer = require('../notifications/mailer');
const presence = require('../../realtime/presence');
const { User } = require('../users/user.model');
const { staffUser } = require('../users/user.view');
const { badRequest, conflict, notFound } = require('../../lib/errors');

const STAFF_ROLES = ['agent', 'admin'];

const inviteView = (invite) => ({
  id: invite.id,
  email: invite.email,
  role: invite.role,
  expiresAt: invite.expiresAt,
});

async function list() {
  const [members, invites, online] = await Promise.all([
    User.find({ role: { $in: STAFF_ROLES } }).sort({ disabledAt: 1, name: 1 }),
    OneTimeToken.find({ purpose: 'invite', expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 }),
    presence.onlineStaffIds(),
  ]);
  return {
    members: members.map((member) => ({ ...staffUser(member), online: online.has(member.id) })),
    invites: invites.map(inviteView),
  };
}

async function invite(admin, { email, role }) {
  const existing = await User.findOne({ email });
  if (existing?.isStaff) throw conflict('This person is already on the team');
  const { token, record } = await oneTimeTokens.issue('invite', { email, role, createdBy: admin._id });
  await mailer.sendInvite({ email, role, inviterName: admin.displayName }, token);
  // The link is shown only once, because only its hash is stored.
  return { ...inviteView(record), link: mailer.inviteLink(token) };
}

async function cancelInvite(inviteId) {
  const { deletedCount } = await OneTimeToken.deleteOne({ _id: inviteId, purpose: 'invite' });
  if (deletedCount === 0) throw notFound('This invitation was already used or cancelled');
}

async function update(admin, memberId, { role, disabled }) {
  // Also guarantees that at least one admin is always left.
  if (admin._id.equals(memberId)) throw badRequest('You cannot change your own access');
  const member = await User.findOne({ _id: memberId, role: { $in: STAFF_ROLES } });
  if (!member) throw notFound('Team member not found');

  member.role = role;
  member.disabledAt = disabled ? (member.disabledAt ?? new Date()) : undefined;
  await member.save();
  if (disabled) {
    await tokenService.revokeUserSessions(member._id);
    await conversationService.releaseAll(member._id);
  }
  return staffUser(member);
}

module.exports = { list, invite, cancelInvite, update };
