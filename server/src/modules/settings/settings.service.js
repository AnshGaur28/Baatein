const { Company } = require('../companies/company.model');

const view = ({ name, welcomeMessage, savedReplies }) => ({
  companyName: name,
  welcomeMessage,
  savedReplies: savedReplies.map(({ title, body }) => ({ title, body })),
});

const get = async (companyId) => view((await Company.findById(companyId)) ?? new Company());

const update = async (companyId, { companyName, ...changes }) =>
  view(
    await Company.findByIdAndUpdate(
      companyId,
      { $set: { ...changes, name: companyName } },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
    ),
  );

module.exports = { get, update };
