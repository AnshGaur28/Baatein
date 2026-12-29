// Creates the first admin, or resets the password of an existing one:
//   npm run set-admin-password -- you@example.com
// Admins from version 1 can use their username instead of an email address.
// The password is asked for, so it does not end up in your shell history.
const readline = require('node:readline/promises');
const mongoose = require('mongoose');
const env = require('../src/config/env');
const schemas = require('../src/modules/auth/auth.schemas');
const { hashPassword } = require('../src/modules/auth/auth.service');
const { revokeUserSessions } = require('../src/modules/auth/token.service');
const { User } = require('../src/modules/users/user.model');
const { HOME } = require('../src/modules/companies/company.model');
const { parse } = require('../src/lib/validate');

async function main() {
  const identifier = process.argv[2];
  if (!identifier) throw new Error('Usage: npm run set-admin-password -- you@example.com');
  const byEmail = identifier.includes('@');
  const login = byEmail ? { email: parse(schemas.email, identifier) } : { username: identifier };

  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await prompt.question(`New password for ${identifier}: `);
  prompt.close();
  const { password } = parse(schemas.changePassword, { password: answer });

  await mongoose.connect(env.MONGO_URI);
  const user = (await User.findOne(login)) ?? new User({ ...login, company: HOME });
  if (user.isNew && !byEmail) throw new Error(`There is no user called ${identifier}`);
  if (!user.isStaff) user.company = HOME;
  user.set({ role: 'admin', password: await hashPassword(password), disabledAt: undefined });
  if (byEmail) user.emailVerified = true;
  user.name ||= identifier.split('@')[0];
  await user.save();
  await revokeUserSessions(user._id);
  console.log(`${identifier} can now sign in as an admin`);
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
