const { S3Client, PutObjectCommand, GetObjectCommand, HeadObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const env = require('../../config/env');

const FIVE_MINUTES = 5 * 60;
const client = new S3Client({
  region: env.AWS_REGION,
  // Browsers cannot add the checksum the SDK would otherwise sign into the URL.
  requestChecksumCalculation: 'WHEN_REQUIRED',
});
const at = (file) => ({ Bucket: env.UPLOADS_BUCKET, Key: file.key });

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
    if (error.$metadata?.httpStatusCode === 404) return null;
    throw error;
  }
}

module.exports = { createUpload, createDownload, getSize };
