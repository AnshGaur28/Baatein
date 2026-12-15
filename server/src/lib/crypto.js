const crypto = require('node:crypto');

// Without 0 and O, 1 and I
const CODE_LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

// Short and easy to say, to tell people without a name apart. Not a secret.
const randomCode = (length = 4) =>
  Array.from({ length }, () => CODE_LETTERS[crypto.randomInt(CODE_LETTERS.length)]).join('');

module.exports = { randomToken, randomCode, sha256 };
