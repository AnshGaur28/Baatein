// Brings a version 1 database up to date and creates the indexes. Safe to run
// again, and has to run before each release: npm run migrate
const mongoose = require('mongoose');
const env = require('../src/config/env');
const { User } = require('../src/modules/users/user.model');
const { Company } = require('../src/modules/companies/company.model');
const { adoptExisting } = require('../src/modules/companies/adoptExisting');
const models = [
  User,
  Company,
  require('../src/modules/auth/session.model'),
  require('../src/modules/auth/oneTimeToken.model'),
  require('../src/modules/conversations/conversation.model').Conversation,
  require('../src/modules/messages/message.model'),
  require('../src/modules/files/file.model'),
  require('../src/modules/notifications/notification.model'),
  require('../src/modules/websites/website.model'),
];

// Version 1 called customers "client", kept connection state on the user and
// allowed the same email on several users.
async function migrateUsers() {
  const users = User.collection;
  const renamed = await users.updateMany({ role: 'client' }, [
    {
      $set: {
        role: 'customer',
        name: { $ifNull: ['$name', '$username'] },
        mobile: { $cond: [{ $isNumber: '$mobile' }, { $toString: { $toLong: '$mobile' } }, '$mobile'] },
      },
    },
    { $unset: ['username', 'SID', 'roomID', 'closed'] },
  ]);
  await users.updateMany({ role: 'admin', SID: { $exists: true } }, { $unset: { SID: 1, roomID: 1, closed: 1 } });
  await users.updateMany({ email: /[A-Z]|^\s|\s$/ }, [
    { $set: { email: { $toLower: { $trim: { input: '$email' } } } } },
  ]);

  // The newest user keeps the address, the others keep theirs as legacyEmail.
  const duplicates = await users
    .aggregate([
      { $match: { email: { $type: 'string' } } },
      { $sort: { role: 1, _id: -1 } },
      { $group: { _id: '$email', ids: { $push: '$_id' } } },
      { $match: { 'ids.1': { $exists: true } } },
    ])
    .toArray();
  for (const { ids } of duplicates) {
    await users.updateMany({ _id: { $in: ids.slice(1) } }, { $rename: { email: 'legacyEmail' } });
  }
  return { customers: renamed.modifiedCount, sharedEmails: duplicates.length };
}

// The app was called Chatapp before. A name an admin chose stays as it is.
async function renameApp() {
  const { modifiedCount } = await mongoose.connection.db.collection('settings').updateOne(
    { _id: 'workspace', companyName: 'Chatapp' },
    { $set: { companyName: 'Baatein' } },
  );
  return modifiedCount;
}

async function main() {
  await mongoose.connect(env.MONGO_URI, { autoIndex: false });
  const { customers, sharedEmails } = await migrateUsers();
  console.log(`Users updated: ${customers}, email addresses that were used more than once: ${sharedEmails}`);
  if (await renameApp()) console.log('The default company name is now Baatein');
  console.log(`Given to the first company: ${await adoptExisting()}`);
  for (const model of models) await model.createIndexes();
  console.log('Indexes are up to date');
}

main()
  .catch((error) => {
    console.error('Migration failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
