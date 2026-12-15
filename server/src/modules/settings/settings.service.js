const Settings = require('./settings.model');

const view = ({ companyName, welcomeMessage, savedReplies }) => ({
  companyName,
  welcomeMessage,
  savedReplies: savedReplies.map(({ title, body }) => ({ title, body })),
});

const get = async () => view((await Settings.findById('workspace')) ?? new Settings());

const update = async (changes) =>
  view(
    await Settings.findByIdAndUpdate(
      'workspace',
      { $set: changes },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
    ),
  );

module.exports = { get, update };
