import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { SecretsManagerClient } from '@aws-sdk/client-secrets-manager';

process.env.AWS_REGION = 'eu-west-1';
process.env.APP_URL = 'https://chat.example.com';
process.env.SECRET_ID = 'jobs';
mock.method(SecretsManagerClient.prototype, 'send', async ({ input }) => ({ SecretString: `value of ${input.SecretId}` }));
mock.method(console, 'log', () => {});
const { handler } = await import('./index.mjs');

test('asks the server to check the plans', async () => {
  const request = mock.method(globalThis, 'fetch', async () => Response.json({ notices: 2 }));
  assert.deepEqual(await handler(), { notices: 2 });
  const [url, { method, headers }] = request.mock.calls[0].arguments;
  assert.equal(url, 'https://chat.example.com/api/v1/jobs/plan-check');
  assert.equal(method, 'POST');
  assert.equal(headers.authorization, 'Bearer value of jobs');
});

test('fails when the server does, so that Lambda tries again', async () => {
  mock.method(globalThis, 'fetch', async () => new Response('', { status: 503 }));
  await assert.rejects(handler(), /503/);
});
