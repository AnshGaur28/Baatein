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

async function list(company) {
  const [members, invites, online] = await Promise.all([
    User.find({ company, role: { $in: STAFF_ROLES } }).sort({ disabledAt: 1, name: 1 }),
    OneTimeToken.find({ company, purpose: 'invite', expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 }),
    presence.onlineStaffIds(company),
  ]);
  return {
    members: members.map((member) => ({ ...staffUser(member), online: online.has(member.id) })),
    invites: invites.map(inviteView),
  };
}

async function checkInvitable(email, company) {
  const existing = await User.findOne({ email });
  if (!existing?.isStaff) return existing;
  if (company && existing.company.equals(company)) throw conflict('This person is already on the team');
  throw conflict('This email already belongs to the team of another company');
}

async function invite(admin, { email, role }, company = admin.company) {
  const existing = await checkInvitable(email, company);
  // Who has an account already must get the link by email, or the admin could use
  // it to get into that account.
  const linkShown = !existing;
  const { token, record } = await oneTimeTokens.issue('invite', {
    email,
    role,
    company,
    linkShown,
    createdBy: admin._id,
  });
  await mailer.sendInvite({ email, role, company, inviterName: admin.displayName }, token);
  // The link is shown only once, because only its hash is stored.
  return { ...inviteView(record), link: linkShown ? mailer.inviteLink(token) : null };
}

async function cancelInvite(company, inviteId) {
  const { deletedCount } = await OneTimeToken.deleteOne({ _id: inviteId, company, purpose: 'invite' });
  if (deletedCount === 0) throw notFound('This invitation was already used or cancelled');
}

async function update(admin, memberId, { role, disabled }) {
  // Also guarantees that at least one admin is always left.
  if (admin._id.equals(memberId)) throw badRequest('You cannot change your own access');
  const member = await User.findOne({ _id: memberId, company: admin.company, role: { $in: STAFF_ROLES } });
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

module.exports = { list, checkInvitable, invite, cancelInvite, update };
