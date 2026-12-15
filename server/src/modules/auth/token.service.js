const { SignJWT, jwtVerify } = require('jose');
const env = require('../../config/env');
const logger = require('../../config/logger');
const { User } = require('../users/user.model');
const Session = require('./session.model');
const events = require('../../lib/events');
const { randomToken, sha256 } = require('../../lib/crypto');
const { unauthorized } = require('../../lib/errors');

const ACCESS_TOKEN_SECONDS = 15 * 60;
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
// Two tabs can refresh at the same moment with the same cookie. Within this
// window the old token still counts as valid instead of stolen.
const ROTATION_GRACE_MS = 10 * 1000;

const secret = new TextEncoder().encode(env.JWT_SECRET);

async function signAccessToken(userId, sessionId) {
  const accessToken = await new SignJWT({ sid: String(sessionId) })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(userId))
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_SECONDS}s`)
    .sign(secret);
  return { accessToken, expiresIn: ACCESS_TOKEN_SECONDS };
}

async function verifyAccessToken(token) {
  let payload;
  try {
    ({ payload } = await jwtVerify(token, secret, { algorithms: ['HS256'], requiredClaims: ['sub', 'sid', 'exp'] }));
  } catch {
    throw unauthorized('Your session has expired');
  }
  // Reading the user on each request means a changed role or a disabled
  // account takes effect immediately instead of when the token expires.
  const user = await User.findById(payload.sub);
  if (!user || user.disabledAt) throw unauthorized();
  return { user, sessionId: payload.sid };
}

async function startSession(user, userAgent) {
  const tokenSecret = randomToken();
  const session = await Session.create({
    user: user._id,
    tokenHash: sha256(tokenSecret),
    userAgent: userAgent?.slice(0, 300),
    expiresAt: new Date(Date.now() + SESSION_MS),
  });
  return { ...(await signAccessToken(user._id, session._id)), refreshToken: `${session.id}.${tokenSecret}` };
}

async function rotateSession(refreshToken) {
  const [sessionId, tokenSecret] = (refreshToken ?? '').split('.');
  if (!/^[0-9a-f]{24}$/.test(sessionId) || !tokenSecret) throw unauthorized();

  const now = new Date();
  const tokenHash = sha256(tokenSecret);
  const nextSecret = randomToken();
  const active = { _id: sessionId, revokedAt: null, expiresAt: { $gt: now } };

  const rotated = await Session.findOneAndUpdate(
    { ...active, tokenHash },
    { $set: { tokenHash: sha256(nextSecret), previousTokenHash: tokenHash, rotatedAt: now } },
  ).populate('user');
  const session = rotated ?? (await Session.findOne(active).populate('user'));
  if (!session) throw unauthorized();

  if (!rotated) {
    const justRotated =
      session.previousTokenHash === tokenHash && now - session.rotatedAt < ROTATION_GRACE_MS;
    if (!justRotated) {
      // An already used token came back, so someone may have copied it.
      logger.warn({ sessionId, userId: session.user?.id }, 'refresh token reused, session revoked');
      await revokeSession(sessionId);
      throw unauthorized();
    }
  }
  if (!session.user || session.user.disabledAt) throw unauthorized();

  return {
    ...(await signAccessToken(session.user._id, sessionId)),
    user: session.user,
    // Not set during the grace window: the browser already has the newer cookie.
    refreshToken: rotated ? `${sessionId}.${nextSecret}` : null,
  };
}

// For the chat bubble on other websites. Their cookies are blocked there, so every
// open tab has its own copy of the token, and it cannot change with each use.
async function resumeSession(refreshToken) {
  const [sessionId, tokenSecret] = (refreshToken ?? '').split('.');
  if (!/^[0-9a-f]{24}$/.test(sessionId) || !tokenSecret) throw unauthorized();
  const session = await Session.findOneAndUpdate(
    { _id: sessionId, tokenHash: sha256(tokenSecret), revokedAt: null, expiresAt: { $gt: new Date() } },
    { $set: { expiresAt: new Date(Date.now() + SESSION_MS) } },
  ).populate('user');
  if (!session?.user || session.user.disabledAt) throw unauthorized();
  return { ...(await signAccessToken(session.user._id, sessionId)), user: session.user };
}

async function revokeSession(sessionId) {
  await Session.updateOne({ _id: sessionId }, { $set: { revokedAt: new Date() } });
  events.emit('session.revoked', { sessionId: String(sessionId) });
}

async function revokeUserSessions(userId, { except } = {}) {
  const sessions = await Session.find({ user: userId, revokedAt: null, _id: { $ne: except } }).select('_id');
  await Promise.all(sessions.map((session) => revokeSession(session._id)));
}

module.exports = {
  SESSION_MS,
  verifyAccessToken,
  startSession,
  rotateSession,
  resumeSession,
  revokeSession,
  revokeUserSessions,
};
