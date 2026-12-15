const path = require('node:path');
const env = require('../../config/env');
const File = require('./file.model');
const { randomToken } = require('../../lib/crypto');
const { badRequest, notFound } = require('../../lib/errors');

// Browsers upload to S3 directly. Elsewhere the files go through this server.
const storage = env.UPLOADS_BUCKET && !env.UPLOADS_THROUGH_SERVER ? require('./s3Storage') : require('./serverStorage');

const MAX_BYTES = 10 * 1024 * 1024;
// No HTML or SVG: those can run scripts when opened.
const TYPES = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
  'text/plain': '.txt',
  'text/csv': '.csv',
  'application/zip': '.zip',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
};

async function createUpload(user, conversation, { name, type, size }) {
  if (!Object.hasOwn(TYPES, type)) {
    throw badRequest('You can send images, PDF, text, CSV, Word, Excel and ZIP files');
  }
  if (size > MAX_BYTES) throw badRequest('Files can be up to 10 MB');

  const file = await File.create({
    owner: user._id,
    conversation: conversation._id,
    // Never built from the name the user chose.
    key: `conversations/${conversation.id}/${randomToken(16)}${TYPES[type]}`,
    name: path.basename(name).slice(0, 150),
    type,
    size,
    pendingSince: new Date(),
  });
  return { fileId: file.id, upload: await storage.createUpload(file) };
}

// The file behind a message that is about to be sent.
async function getUploaded(user, conversation, fileId) {
  const file = await File.findOne({ _id: fileId, owner: user._id, conversation: conversation._id });
  if (!file) throw badRequest('Please upload the file again');
  if ((await storage.getSize(file)) !== file.size) throw badRequest('The upload did not finish. Please try again.');
  file.pendingSince = undefined;
  return file.save();
}

const find = async (fileId) => {
  const file = await File.findById(fileId);
  if (!file) throw notFound('File not found');
  return file;
};

function createDownload(file) {
  const kind = file.type.startsWith('image/') ? 'inline' : 'attachment';
  return storage.createDownload(file, `${kind}; filename*=UTF-8''${encodeURIComponent(file.name)}`);
}

module.exports = { createUpload, getUploaded, find, createDownload, MAX_BYTES };
