const env = require('../config/env');

const ERROR = 50; // The level of pino. Fatal is above it.
const QUIET_MS = 60 * 60 * 1000;

const lastSent = new Map();
const pending = new Set();

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// The first line of our own code in the stack, like src/app.js:12
const placeOf = (error) =>
  error?.stack
    ?.split('\n')
    .find((line) => line.includes('/src/') && !line.includes('node_modules'))
    ?.match(/src\/[^\s:)]+:\d+/)?.[0];

// Only what went wrong and where. The message of an error can hold what a person
// typed, so it stays in the log.
function describe(fields, message) {
  const error = fields instanceof Error ? fields : fields?.err;
  const kind = error && [error.name, error.code].filter(Boolean).join(' ');
  return [message, kind, placeOf(error)].filter(Boolean).join(' · ');
}

async function post(text) {
  try {
    const response = await fetch(env.SLACK_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) console.warn(`Slack answered ${response.status}`);
  } catch (error) {
    console.warn(`Slack could not be reached: ${error.name}`);
  }
}

// The same problem is reported once an hour, however often it happens.
function send(text) {
  if (!env.SLACK_WEBHOOK_URL || Date.now() - (lastSent.get(text) ?? -Infinity) < QUIET_MS) return;
  lastSent.set(text, Date.now());
  const request = post(`:rotating_light: *Baatein* ${escape(text)}`).finally(() => pending.delete(request));
  pending.add(request);
}

// For pino: everything that is logged as an error also goes to Slack.
const hooks = {
  logMethod(args, method, level) {
    const [first, second] = args;
    const fields = typeof first === 'object' ? first : undefined;
    // With "res" it is the line about a request, which had its own error before.
    if (level >= ERROR && !fields?.res) send(describe(fields, fields ? second : first));
    return method.apply(this, args);
  },
};

// Before the process ends.
const settled = () => Promise.all(pending);

module.exports = { hooks, settled };
