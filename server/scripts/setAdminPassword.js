// Creates an admin, or resets an existing admin's password, storing a bcrypt hash.
// Usage (from the server folder): npm run set-admin-password -- <username>
// The password is asked for, so it does not end up in your shell history.
require('dotenv').config();
const readline = require('node:readline/promises');
const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const User = require('../src/models/user.model.js');

const MIN_LENGTH = 8;

async function main() {
    const username = process.argv[2];
    if (!username) {
        throw new Error('Usage: npm run set-admin-password -- <username>');
    }
    if (!process.env.MONGO_URI) {
        throw new Error('MONGO_URI is not set');
    }

    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const password = await rl.question(`New password for admin "${username}": `);
    rl.close();
    if (password.length < MIN_LENGTH) {
        throw new Error(`Password must be at least ${MIN_LENGTH} characters`);
    }

    await mongoose.connect(process.env.MONGO_URI);
    await User.findOneAndUpdate(
        { username, role: 'admin' },
        { $set: { password: await bcrypt.hash(password, 10) } },
        { upsert: true }
    );
    console.log(`Password saved for admin "${username}"`);
}

main()
    .catch((error) => {
        console.error(error.message);
        process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
