const { S3Client } = require('@aws-sdk/client-s3');
const env = require('../../config/env');

// S3 itself, or another service that speaks S3 (AWS_ENDPOINT_URL), such as Backblaze B2.
const client = new S3Client({
  region: env.AWS_REGION,
  forcePathStyle: Boolean(env.AWS_ENDPOINT_URL),
  // Browsers cannot add the checksum the SDK would otherwise sign into the URL,
  // and not every other service knows these checksums.
  requestChecksumCalculation: 'WHEN_REQUIRED',
  responseChecksumValidation: 'WHEN_REQUIRED',
});

const at = (file) => ({ Bucket: env.UPLOADS_BUCKET, Key: file.key });
const isMissing = (error) => error.$metadata?.httpStatusCode === 404;

module.exports = { client, at, isMissing };
