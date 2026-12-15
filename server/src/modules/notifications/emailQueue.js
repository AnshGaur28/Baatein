const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const env = require('../../config/env');
const logger = require('../../config/logger');

// An email is { to, subject, text, html }. In AWS it goes to a queue that the
// email-sender Lambda empties, so a slow mail service never slows down a chat.
function createSqsQueue() {
  const client = new SQSClient({ region: env.AWS_REGION });
  return {
    send: (email) =>
      client.send(new SendMessageCommand({ QueueUrl: env.EMAIL_QUEUE_URL, MessageBody: JSON.stringify(email) })),
  };
}

// Without AWS: straight to Brevo over HTTPS, because hosts like Render block
// the usual mail ports. Retried once. The sender name is the company name.
function createBrevoQueue() {
  return {
    async send({ to, subject, text, html, fromName }) {
      const body = JSON.stringify({
        sender: { email: env.EMAIL_FROM, name: fromName },
        to: [{ email: to }],
        subject,
        htmlContent: html,
        textContent: text,
      });
      for (let attempt = 1; ; attempt += 1) {
        const response = await fetch(`${env.BREVO_API_URL}/v3/smtp/email`, {
          method: 'POST',
          headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
          body,
          signal: AbortSignal.timeout(10_000),
        });
        if (response.ok) return;
        if (attempt > 1 || (response.status !== 429 && response.status < 500)) {
          throw new Error(`Brevo answered ${response.status}: ${(await response.text()).slice(0, 200)}`);
        }
      }
    },
  };
}

// Without a queue the email is only logged, with its links, so that local
// sign-up and password reset can be completed. Production must use the queue.
const logQueue = {
  async send({ to, subject, text }) {
    if (env.NODE_ENV === 'production') {
      logger.error({ subject }, 'email not sent: set EMAIL_QUEUE_URL or BREVO_API_KEY');
      return;
    }
    logger.info({ to, subject, text }, 'email (not sent, no queue configured)');
  },
};

function pick() {
  if (env.EMAIL_QUEUE_URL) return createSqsQueue();
  if (env.BREVO_API_KEY) return createBrevoQueue();
  return logQueue;
}

module.exports = pick();
