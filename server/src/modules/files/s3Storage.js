const { PutObjectCommand, GetObjectCommand, HeadObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const { client, at, isMissing } = require('./bucket');

const FIVE_MINUTES = 5 * 60;

// The browser talks to S3 directly. Size and type are part of the signature,
// so a different file than announced is refused.
async function createUpload(file) {
  const command = new PutObjectCommand({ ...at(file), ContentType: file.type, ContentLength: file.size });
  const url = await getSignedUrl(client, command, {
    expiresIn: FIVE_MINUTES,
    signableHeaders: new Set(['content-type', 'content-length', 'host']),
  });
  return { url, headers: { 'content-type': file.type } };
}

const createDownload = (file, disposition) =>
  getSignedUrl(
    client,
    new GetObjectCommand({ ...at(file), ResponseContentDisposition: disposition, ResponseContentType: file.type }),
    { expiresIn: FIVE_MINUTES },
  );

async function getSize(file) {
  try {
    return (await client.send(new HeadObjectCommand(at(file)))).ContentLength;
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

module.exports = { createUpload, createDownload, getSize };
