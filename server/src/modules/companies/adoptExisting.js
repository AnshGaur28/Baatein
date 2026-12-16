const mongoose = require('mongoose');
const { Company, HOME } = require('./company.model');

const COLLECTIONS = ['users', 'conversations', 'websites', 'onetimetokens'];

// Before there were companies everything belonged to the one that is now HOME.
// Also runs when the server starts, for what the old version still wrote while the
// new one was being released.
async function adoptExisting() {
  const { db } = mongoose.connection;
  if (!(await Company.exists({ _id: HOME }))) {
    const { companyName, welcomeMessage, savedReplies } =
      (await db.collection('settings').findOne({ _id: 'workspace' })) ?? {};
    const known = { name: companyName, welcomeMessage, savedReplies };
    const fields = Object.fromEntries(Object.entries(known).filter(([, value]) => value !== undefined));
    await Company.updateOne({ _id: HOME }, { $setOnInsert: fields }, { upsert: true, setDefaultsOnInsert: true });
  }
  const results = await Promise.all(
    COLLECTIONS.map((name) =>
      db.collection(name).updateMany({ company: { $exists: false } }, { $set: { company: HOME } }),
    ),
  );
  return results.reduce((sum, { modifiedCount }) => sum + modifiedCount, 0);
}

module.exports = { adoptExisting };
