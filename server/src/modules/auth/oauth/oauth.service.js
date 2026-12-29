const crypto = require('node:crypto');
const { SignJWT, jwtVerify } = require('jose');
const env = require('../../../config/env');
const providers = require('./providers');
const { User } = require('../../users/user.model');
const { HOME } = require('../../companies/company.model');
const tokenService = require('../token.service');
const { randomToken } = require('../../../lib/crypto');
const { badRequest, conflict, forbidden, notFound } = require('../../../lib/errors');

const FLOW_SECONDS = 10 * 60;
const secret = new TextEncoder().encode(env.JWT_SECRET);

function getProvider(name) {
  if (!Object.hasOwn(providers, name)) throw notFound('This sign-in option is not available');
  return providers[name];
}

const redirectUri = (name) => `${env.APP_URL}/api/v1/auth/oauth/${name}/callback`;

// The state, nonce and PKCE verifier travel in a signed httpOnly cookie, so any
// server can finish a login that another one started.
async function begin(name) {
  const provider = getProvider(name);
  const flow = { provider: name, state: randomToken(), nonce: randomToken(), codeVerifier: randomToken(48) };
  const cookie = await new SignJWT(flow)
    .setProtectedHeader({ alg: 'HS256' })
    .setAudience('oauth-flow')
    .setExpirationTime(`${FLOW_SECONDS}s`)
    .sign(secret);
  const url = await provider.authorizeUrl({
    state: flow.state,
    nonce: flow.nonce,
    codeChallenge: crypto.createHash('sha256').update(flow.codeVerifier).digest('base64url'),
    redirectUri: redirectUri(name),
  });
  return { url, cookie };
}

async function finish(name, { code, state }, cookie) {
  const provider = getProvider(name);
  const flow = await jwtVerify(cookie ?? '', secret, { audience: 'oauth-flow', algorithms: ['HS256'] })
    .then(({ payload }) => payload)
    .catch(() => null);
  if (!flow || flow.provider !== name || flow.state !== state || !code) {
    throw badRequest('The sign-in took too long or was interrupted. Please try again.');
  }
  const profile = await provider.fetchProfile({
    code,
    codeVerifier: flow.codeVerifier,
    nonce: flow.nonce,
    redirectUri: redirectUri(name),
  });
  return findOrCreateUser(name, profile);
}

async function findOrCreateUser(provider, profile) {
  const identity = { provider, providerId: profile.providerId };
  const known = await User.findOne({ identities: { $elemMatch: identity } });
  if (known) {
    if (known.disabledAt) throw forbidden('This account is switched off');
    return known;
  }

  const email = profile.email?.toLowerCase();
  const sameEmail = email && (await User.findOne({ email }).select('+password'));
  if (sameEmail) return linkIdentity(sameEmail, identity, profile);

  return User.create({
    name: profile.name,
    email,
    emailVerified: Boolean(email),
    avatarUrl: profile.avatarUrl,
    identities: [identity],
    role: 'customer',
    company: HOME,
  });
}

async function linkIdentity(user, identity, profile) {
  if (user.disabledAt) throw forbidden('This account is switched off');
  if (!user.emailVerified) {
    if (user.isStaff) throw conflict('Please sign in with your password');
    // Whoever set this password never proved the address is theirs. Keeping it
    // would let them into the account of the real owner.
    user.password = undefined;
    await tokenService.revokeUserSessions(user._id);
  }
  user.emailVerified = true;
  user.name ||= profile.name;
  user.avatarUrl ||= profile.avatarUrl;
  user.identities.push(identity);
  return user.save();
}

module.exports = { FLOW_SECONDS, enabled: Object.keys(providers), begin, finish };
