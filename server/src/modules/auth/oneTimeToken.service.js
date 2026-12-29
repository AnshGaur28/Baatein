const OneTimeToken = require('./oneTimeToken.model');
const { randomToken, sha256 } = require('../../lib/crypto');
const { badRequest } = require('../../lib/errors');

const HOUR = 60 * 60 * 1000;
const LIFETIME = { 'verify-email': 24 * HOUR, 'reset-password': HOUR, invite: 7 * 24 * HOUR };

// A new link replaces older ones for the same purpose and address.
async function issue(purpose, fields) {
  const token = randomToken();
  await OneTimeToken.deleteMany({ purpose, email: fields.email, ...(fields.company && { company: fields.company }) });
  const record = await OneTimeToken.create({
    ...fields,
    purpose,
    tokenHash: sha256(token),
    expiresAt: new Date(Date.now() + LIFETIME[purpose]),
  });
  return { token, record };
}

const matching = (purpose, token) => ({ purpose, tokenHash: sha256(token), expiresAt: { $gt: new Date() } });
const expired = () => badRequest('This link is no longer valid. Please ask for a new one.');

async function find(purpose, token) {
  const record = await OneTimeToken.findOne(matching(purpose, token));
  if (!record) throw expired();
  return record;
}

// Finding and deleting in one step means a link works only once.
async function consume(purpose, token) {
  const record = await OneTimeToken.findOneAndDelete(matching(purpose, token));
  if (!record) throw expired();
  return record;
}

module.exports = { issue, find, consume };
