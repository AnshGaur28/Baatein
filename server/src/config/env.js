const { z } = require('zod');

const blankToUndefined = (value) => (value === '' ? undefined : value);
const optional = (schema) => z.preprocess(blankToUndefined, schema.optional());
const withDefault = (schema, value) => z.preprocess(blankToUndefined, schema.default(value));

const schema = z
  .object({
    NODE_ENV: withDefault(z.enum(['development', 'test', 'production']), 'development'),
    PORT: withDefault(z.coerce.number().int(), 3000),
    LOG_LEVEL: withDefault(z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']), 'info'),
    MONGO_URI: z.string().min(1),
    JWT_SECRET: z.string().min(32),
    APP_URL: z.url().transform((url) => url.replace(/\/$/, '')),
    // Serves the built client from this folder. On AWS CloudFront does that instead.
    CLIENT_DIR: optional(z.string()),
    TRUST_PROXY_HOPS: withDefault(z.coerce.number().int().min(0), 0),
    REDIS_URL: optional(z.string()),
    AWS_REGION: optional(z.string()),
    UPLOADS_BUCKET: optional(z.string()),
    // Another service that speaks S3, such as Backblaze B2.
    AWS_ENDPOINT_URL: optional(z.url()),
    // Files go through this server instead of straight from the browser to the bucket.
    UPLOADS_THROUGH_SERVER: withDefault(z.enum(['true', 'false']), 'false').transform((value) => value === 'true'),
    LOCAL_UPLOADS_DIR: withDefault(z.string(), 'uploads'),
    EMAIL_QUEUE_URL: optional(z.url()),
    // Without the queue, emails can go straight to Brevo. EMAIL_FROM must be verified there.
    BREVO_API_KEY: optional(z.string()),
    BREVO_API_URL: withDefault(z.url(), 'https://api.brevo.com'),
    EMAIL_FROM: optional(z.email()),
    // Errors are also posted to this Slack channel.
    SLACK_WEBHOOK_URL: optional(z.url()),
    // Lets a scheduler start the daily jobs. Without it they are off.
    JOBS_SECRET: optional(z.string().min(32)),
    GOOGLE_CLIENT_ID: optional(z.string()),
    GOOGLE_CLIENT_SECRET: optional(z.string()),
    X_CLIENT_ID: optional(z.string()),
    X_CLIENT_SECRET: optional(z.string()),
    // Only changed to point the login flow at a stand-in provider in tests.
    GOOGLE_ISSUER: withDefault(z.url(), 'https://accounts.google.com'),
    X_AUTHORIZE_URL: withDefault(z.url(), 'https://x.com/i/oauth2/authorize'),
    X_API_URL: withDefault(z.url(), 'https://api.x.com'),
  })
  .refine((env) => !env.BREVO_API_KEY || env.EMAIL_FROM, {
    path: ['EMAIL_FROM'],
    message: 'Required to send emails with Brevo',
  })
  .refine((env) => !(env.UPLOADS_BUCKET || env.EMAIL_QUEUE_URL) || env.AWS_REGION, {
    path: ['AWS_REGION'],
    message: 'Required when UPLOADS_BUCKET or EMAIL_QUEUE_URL is set',
  });

function loadEnv() {
  // Render tells every service its public address.
  const APP_URL = process.env.APP_URL || process.env.RENDER_EXTERNAL_URL;
  const result = schema.safeParse({ ...process.env, APP_URL });
  if (!result.success) {
    // Names and reasons only: values may be secrets.
    const problems = result.error.issues.map((issue) => `  ${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Invalid configuration, see .env.example\n${problems.join('\n')}`);
  }
  return Object.freeze(result.data);
}

module.exports = loadEnv();
