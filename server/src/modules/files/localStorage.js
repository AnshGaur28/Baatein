const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { Transform } = require('node:stream');
const { SignJWT, jwtVerify } = require('jose');
const env = require('../../config/env');
const { AppError, forbidden } = require('../../lib/errors');

// Stands in for S3 on a single machine: same calls, but the signed links lead
// back to this server (see file.routes.js).
const root = path.resolve(env.LOCAL_UPLOADS_DIR);
const secret = new TextEncoder().encode(env.JWT_SECRET);
const pathOf = (file) => path.join(root, file.key);

async function signedUrl(file, action, claims = {}) {
  const token = await new SignJWT({ ...claims, action })
    .setProtectedHeader({ alg: 'HS256' })
    .setAudience('file')
    .setSubject(file.id)
    .setExpirationTime('5m')
    .sign(secret);
  return `/api/v1/files/content?${new URLSearchParams({ token })}`;
}

async function verify(token, action) {
  const { payload } = await jwtVerify(String(token), secret, { audience: 'file', algorithms: ['HS256'] }).catch(() => ({}));
  if (payload?.action !== action) throw forbidden('This link has expired');
  return payload;
}

const createUpload = async (file) => ({
  url: await signedUrl(file, 'upload'),
  headers: { 'content-type': file.type },
});
const createDownload = (file, disposition) => signedUrl(file, 'download', { disposition });

async function getSize(file) {
  const stats = await fs.promises.stat(pathOf(file)).catch(() => null);
  return stats?.size ?? null;
}

async function write(file, stream) {
  let size = 0;
  const limit = new Transform({
    transform(chunk, _encoding, done) {
      size += chunk.length;
      done(size > file.size ? new AppError(413, 'too_large', 'The file is larger than announced') : null, chunk);
    },
  });
  await fs.promises.mkdir(path.dirname(pathOf(file)), { recursive: true });
  try {
    await pipeline(stream, limit, fs.createWriteStream(pathOf(file)));
  } catch (error) {
    await fs.promises.rm(pathOf(file), { force: true });
    throw error;
  }
}

module.exports = { createUpload, createDownload, getSize, verify, write, pathOf };
