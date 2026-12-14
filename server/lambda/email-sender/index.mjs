import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';

const ses = new SESv2Client({});

const content = (data) => ({ Data: data, Charset: 'UTF-8' });

async function sendEmail(record) {
  const { to, subject, text, html } = JSON.parse(record.body);
  await ses.send(
    new SendEmailCommand({
      FromEmailAddress: process.env.EMAIL_FROM,
      Destination: { ToAddresses: [to] },
      Content: {
        Simple: { Subject: content(subject), Body: { Text: content(text), Html: content(html) } },
      },
    }),
  );
}

// Only the emails that failed go back to the queue. SQS retries those and
// moves them to the dead letter queue after the last attempt.
export async function handler(event) {
  const results = await Promise.allSettled(event.Records.map(sendEmail));
  const batchItemFailures = results.flatMap((result, index) => {
    if (result.status === 'fulfilled') return [];
    const { messageId } = event.Records[index];
    console.error(JSON.stringify({ message: 'email failed', messageId, error: result.reason?.message }));
    return [{ itemIdentifier: messageId }];
  });
  return { batchItemFailures };
}
