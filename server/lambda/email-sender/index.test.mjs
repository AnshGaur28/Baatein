import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { SESv2Client } from '@aws-sdk/client-sesv2';

process.env.AWS_REGION = 'eu-west-1';
process.env.EMAIL_FROM = 'Support <support@example.com>';
const sent = [];
mock.method(SESv2Client.prototype, 'send', async ({ input }) => {
  if (input.Destination.ToAddresses[0] === 'broken@example.com') throw new Error('rejected');
  sent.push(input);
});
mock.method(console, 'error', () => {});
const { handler } = await import('./index.mjs');

const record = (messageId, body) => ({ messageId, body });
const email = (to) => JSON.stringify({ to, subject: 'Hi', text: 'Hello', html: '<p>Hello</p>' });

test('sends every email and reports only the failed ones', async () => {
  const result = await handler({
    Records: [record('1', email('a@example.com')), record('2', email('broken@example.com')), record('3', 'not json')],
  });
  assert.deepEqual(result, { batchItemFailures: [{ itemIdentifier: '2' }, { itemIdentifier: '3' }] });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].FromEmailAddress, 'Support <support@example.com>');
  assert.equal(sent[0].Content.Simple.Body.Text.Data, 'Hello');
});
