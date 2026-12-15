const Website = require('./website.model');
const { randomToken } = require('../../lib/crypto');
const { notFound } = require('../../lib/errors');

const adminView = (website) => ({
  id: website.id,
  name: website.name,
  key: website.key,
  origins: website.origins,
  colour: website.colour,
  greeting: website.greeting,
  position: website.position,
  enabled: website.enabled,
});

const found = (website) => {
  if (!website) throw notFound('Website not found');
  return website;
};

const list = async () => (await Website.find().sort({ name: 1 })).map(adminView);

// For the filter of the inbox, also with websites that are switched off.
const names = async () => (await Website.find().sort({ name: 1 })).map(({ id, name }) => ({ id, name }));

const create = async (input) =>
  adminView(await Website.create({ ...input, key: randomToken(12), secret: randomToken() }));

const update = async (id, input) =>
  adminView(found(await Website.findByIdAndUpdate(id, { $set: input }, { returnDocument: 'after' })));

const getSecret = async (id) => found(await Website.findById(id).select('+secret')).secret;

async function replaceSecret(id) {
  const secret = randomToken();
  found(await Website.findByIdAndUpdate(id, { $set: { secret } }));
  return secret;
}

const findByKey = async (key) => found(await Website.findOne({ key: String(key), enabled: true }).select('+secret'));

// The page somebody wrote from. The address ends up in emails, so it has to be on
// this website, and what follows the path can be private.
async function pageOf(websiteId, page) {
  const url = page && URL.parse(page.url);
  if (!url) return undefined;
  const website = await Website.findById(websiteId);
  if (!website?.origins.includes(url.origin)) return undefined;
  return { url: `${url.origin}${url.pathname}`, title: page.title };
}

module.exports = { list, names, create, update, getSecret, replaceSecret, findByKey, pageOf };
