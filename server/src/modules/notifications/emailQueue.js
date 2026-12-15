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

// Without a queue the email is only logged, with its links, so that local
// sign-up and password reset can be completed. Production must use the queue.
const logQueue = {
  async send({ to, subject, text }) {
    if (env.NODE_ENV === 'production') {
      logger.error({ subject }, 'email not sent: EMAIL_QUEUE_URL is not set');
      return;
    }
    logger.info({ to, subject, text }, 'email (not sent, no queue configured)');
  },
};

module.exports = env.EMAIL_QUEUE_URL ? createSqsQueue() : logQueue;
