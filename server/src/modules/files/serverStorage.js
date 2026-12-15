const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { Transform } = require('node:stream');
const { SignJWT, jwtVerify } = require('jose');
const { PutObjectCommand, GetObjectCommand, HeadObjectCommand } = require('@aws-sdk/client-s3');
const env = require('../../config/env');
const { client, at, isMissing } = require('./bucket');
const { AppError, badRequest, forbidden } = require('../../lib/errors');

// The same calls as s3Storage, but the signed links lead back to this server
// (see file.routes.js), which keeps the files on its disk or puts them in a
// bucket. Used where the browser should only talk to this server.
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

// Stops reading once a file is larger than announced.
function limitTo(file) {
  let size = 0;
  return new Transform({
    transform(chunk, _encoding, done) {
      size += chunk.length;
      done(size > file.size ? new AppError(413, 'too_large', 'The file is larger than announced') : null, chunk);
    },
  });
}

const disk = {
  async getSize(file) {
    const stats = await fs.promises.stat(pathOf(file)).catch(() => null);
    return stats?.size ?? null;
  },
  async write(file, stream) {
    await fs.promises.mkdir(path.dirname(pathOf(file)), { recursive: true });
    try {
      await pipeline(stream, limitTo(file), fs.createWriteStream(pathOf(file)));
    } catch (error) {
      await fs.promises.rm(pathOf(file), { force: true });
      throw error;
    }
  },
  send: (file, res) => res.sendFile(pathOf(file)),
};

// Files are at most 10 MB, so the whole file is read first. A cut-off upload
// then never reaches the bucket.
const bucket = {
  async getSize(file) {
    try {
      return (await client.send(new HeadObjectCommand(at(file)))).ContentLength;
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  },
  async write(file, stream) {
    const chunks = [];
    await pipeline(stream, limitTo(file), async (source) => {
      for await (const chunk of source) chunks.push(chunk);
    });
    const body = Buffer.concat(chunks);
    if (body.length !== file.size) throw badRequest('The upload did not finish. Please try again.');
    await client.send(new PutObjectCommand({ ...at(file), Body: body, ContentType: file.type }));
  },
  async send(file, res) {
    const object = await client.send(new GetObjectCommand(at(file)));
    res.set('content-length', object.ContentLength);
    await pipeline(object.Body, res);
  },
};

const store = env.UPLOADS_BUCKET ? bucket : disk;

module.exports = { createUpload, createDownload, verify, getSize: store.getSize, write: store.write, send: store.send };
