const { jwtVerify } = require('jose');
const { z } = require('zod');
const tokenService = require('../auth/token.service');
const { User } = require('../users/user.model');
const { Conversation } = require('../conversations/conversation.model');
const conversationService = require('../conversations/conversation.service');
const Message = require('../messages/message.model');
const File = require('../files/file.model');
const events = require('../../lib/events');
const { randomCode } = require('../../lib/crypto');
const { badRequest } = require('../../lib/errors');

const claims = z.object({
  sub: z.string().min(1).max(200),
  name: z.string().trim().min(1).max(80).optional().catch(undefined),
  email: z.email().max(254).toLowerCase().optional().catch(undefined),
});

// Who the website says is signed in there, signed with the secret of the website.
async function verifyIdentity(website, identity) {
  try {
    const secret = new TextEncoder().encode(website.secret);
    const { payload } = await jwtVerify(identity, secret, { algorithms: ['HS256'], requiredClaims: ['sub', 'exp'] });
    const { sub, name, email } = claims.parse(payload);
    const details = { name: name ?? 'Customer', ...(email && { contactEmail: email, emailVerified: true }) };
    return { externalId: sub, details };
  } catch {
    throw badRequest('Your sign-in on this website has expired. Please reload the page.');
  }
}

async function resume(website, token) {
  try {
    const session = await tokenService.resumeSession(token);
    return website._id.equals(session.user.website) ? session : null;
  } catch (error) {
    if (error.status !== 401) throw error;
    return null;
  }
}

async function updateDetails(user, details) {
  user.set(details);
  if (user.isModified()) await user.save();
}

// Somebody chatted first and signed in on the website afterwards.
async function moveConversations(from, to) {
  const conversations = await Conversation.find({ customer: from._id }).select('_id');
  await Promise.all([
    Conversation.updateMany({ customer: from._id }, { $set: { customer: to._id } }, { timestamps: false }),
    Message.updateMany({ sender: from._id }, { $set: { sender: to._id } }),
    File.updateMany({ owner: from._id }, { $set: { owner: to._id } }),
  ]);
  await tokenService.revokeUserSessions(from._id);
  await User.deleteOne({ _id: from._id });
  for (const { _id } of conversations) {
    events.emit('conversation.changed', { conversation: await conversationService.getForUser(to, _id) });
  }
}

async function begin(user, userAgent) {
  const { refreshToken, ...session } = await tokenService.startSession(user, userAgent);
  return { ...session, user, token: refreshToken };
}

// Signs in somebody who has chatted here before. Anybody else stays unknown until
// they write, so that people who only look around leave nothing behind.
async function start(website, { token, identity }, userAgent) {
  const person = identity ? await verifyIdentity(website, identity) : null;
  const session = token ? await resume(website, token) : null;
  if (!person) return session && { ...session, token };

  const { externalId, details } = person;
  if (session?.user.externalId === externalId) {
    await updateDetails(session.user, details);
    return { ...session, token };
  }
  const known = await User.findOne({ website: website._id, externalId, disabledAt: null });
  const wasUnknown = session && !session.user.externalId;
  if (wasUnknown && !known) {
    await updateDetails(session.user, { ...details, externalId });
    return { ...session, token };
  }
  if (!known) return null;
  if (wasUnknown) await moveConversations(session.user, known);
  await updateDetails(known, details);
  return begin(known, userAgent);
}

async function findOrCreate(website, { externalId, details }) {
  const person = { website: website._id, externalId };
  try {
    return await User.findOneAndUpdate(
      person,
      { $set: details, $setOnInsert: { role: 'customer', company: website.company } },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
    );
  } catch (error) {
    // Two tabs wrote at the same moment.
    if (error.code === 11000) return User.findOne(person);
    throw error;
  }
}

// Called with the first message.
async function create(website, { identity }, userAgent) {
  const user = identity
    ? await findOrCreate(website, await verifyIdentity(website, identity))
    : await User.create({
        role: 'customer',
        company: website.company,
        website: website._id,
        name: `Visitor ${randomCode()}`,
      });
  return begin(user, userAgent);
}

module.exports = { start, create };
