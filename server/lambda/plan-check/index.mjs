import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';

const secrets = new SecretsManagerClient({});

// Started once a day by EventBridge. The server does the work, so this needs no
// access to the database. An error makes Lambda try again and raises an alarm.
export async function handler() {
  const { SecretString } = await secrets.send(new GetSecretValueCommand({ SecretId: process.env.SECRET_ID }));
  const response = await fetch(`${process.env.APP_URL}/api/v1/jobs/plan-check`, {
    method: 'POST',
    headers: { authorization: `Bearer ${SecretString}` },
    signal: AbortSignal.timeout(50_000),
  });
  if (!response.ok) throw new Error(`The server answered ${response.status}`);
  const result = await response.json();
  console.log(JSON.stringify({ message: 'plans checked', ...result }));
  return result;
}
