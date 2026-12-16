// Creates the admin from ADMIN_EMAIL and ADMIN_PASSWORD, for hosts without a
// terminal. Does nothing when that admin exists, so a changed password stays.
const mongoose = require('mongoose');
const env = require('../src/config/env');
const schemas = require('../src/modules/auth/auth.schemas');
const { hashPassword } = require('../src/modules/auth/auth.service');
const { revokeUserSessions } = require('../src/modules/auth/token.service');
const { User } = require('../src/modules/users/user.model');
const { HOME } = require('../src/modules/companies/company.model');
const { parse } = require('../src/lib/validate');

async function main() {
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) return console.log('ADMIN_EMAIL or ADMIN_PASSWORD is not set, no admin created');
  const email = parse(schemas.email, ADMIN_EMAIL);
  const { password } = parse(schemas.changePassword, { password: ADMIN_PASSWORD });

  await mongoose.connect(env.MONGO_URI);
  const user = (await User.findOne({ email }).select('+password')) ?? new User({ email, company: HOME });
  if (user.role === 'admin' && user.password) return console.log('The admin already exists');
  // Somebody else may have signed up with this address, so their login must end.
  user.set({ role: 'admin', company: HOME, password: await hashPassword(password), emailVerified: true, disabledAt: undefined });
  user.name ||= email.split('@')[0];
  await user.save();
  await revokeUserSessions(user._id);
  return console.log('Created the first admin');
}

main()
  .catch((error) => {
    console.error('Could not create the first admin:', error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
