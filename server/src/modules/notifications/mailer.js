const env = require('../../config/env');
const logger = require('../../config/logger');
const emailQueue = require('./emailQueue');
const settingsService = require('../settings/settings.service');

const escapeHtml = (value) =>
  value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

function render({ companyName, greeting, lines, quote, button, link, footer }) {
  const text = [greeting, ...lines, quote && `"${quote}"`, `${button}: ${link}`, footer].filter(Boolean).join('\n\n');
  const paragraph = (content) => `<p style="margin:0 0 16px">${escapeHtml(content)}</p>`;
  const html = `<!doctype html><html><body style="margin:0;background:#eef2ef;padding:32px 16px;font:16px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;color:#14231d">
<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:12px;padding:32px">
<p style="margin:0 0 24px;font-weight:700;color:#0b5d4b">${escapeHtml(companyName)}</p>
${[greeting, ...lines].map(paragraph).join('\n')}
${quote ? `<blockquote style="margin:0 0 24px;padding:12px 16px;border-left:3px solid #0b5d4b;background:#f4f7f5">${escapeHtml(quote)}</blockquote>` : ''}
<p style="margin:0 0 24px"><a href="${escapeHtml(link)}" style="display:inline-block;background:#0b5d4b;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600">${escapeHtml(button)}</a></p>
<p style="margin:0;font-size:13px;color:#5a6b63">${escapeHtml(footer)}</p>
</div></body></html>`;
  return { text, html };
}

// A failed email must not undo the sign-up or message that caused it.
async function send(to, makeEmail) {
  try {
    const { companyName } = await settingsService.get();
    const { subject, ...content } = makeEmail(companyName);
    await emailQueue.send({ to, subject, fromName: companyName, ...render({ companyName, ...content }) });
  } catch (error) {
    logger.error({ err: error }, 'could not queue an email');
  }
}

const appLink = (path, query) => `${env.APP_URL}${path}${query ? `?${new URLSearchParams(query)}` : ''}`;

const sendVerifyEmail = (user, token) =>
  send(user.email, (companyName) => ({
    subject: `Confirm your email for ${companyName}`,
    greeting: `Hi ${user.displayName},`,
    lines: ['Confirm this address so we can email you when somebody replies while you are away.'],
    button: 'Confirm email',
    link: appLink('/verify-email', { token }),
    footer: 'The link works for 24 hours. If you did not sign up, you can ignore this email.',
  }));

const sendPasswordReset = (user, token) =>
  send(user.email, (companyName) => ({
    subject: `Choose a new password for ${companyName}`,
    greeting: `Hi ${user.displayName},`,
    lines: ['Somebody asked to reset the password of your account.'],
    button: 'Choose a new password',
    link: appLink('/reset-password', { token }),
    footer: 'The link works for one hour. If this was not you, your password stays the same.',
  }));

const inviteLink = (token) => appLink(`/invite/${token}`);

const sendInvite = ({ email, role, inviterName }, token) =>
  send(email, (companyName) => ({
    subject: `Join the ${companyName} support team`,
    greeting: 'Hi,',
    lines: [`${inviterName} invited you to answer customers as ${role === 'admin' ? 'an admin' : 'an agent'}.`],
    button: 'Accept the invitation',
    link: inviteLink(token),
    footer: 'The link works for 7 days.',
  }));

const sendMissedReply = (customer, { conversationId, agentName, preview }) =>
  send(customer.email, (companyName) => ({
    subject: `${agentName} from ${companyName} replied`,
    greeting: `Hi ${customer.displayName},`,
    lines: [`${agentName} answered while you were away:`],
    quote: preview,
    button: 'Open the conversation',
    link: appLink(`/chat/${conversationId}`),
    footer: 'You can switch off these emails under Account.',
  }));

const sendMissedWebsiteReply = (to, customer, { agentName, websiteName, preview, link }) =>
  send(to, () => ({
    subject: `${agentName} from ${websiteName} replied`,
    greeting: `Hi ${customer.displayName},`,
    lines: [`${agentName} answered your message on ${websiteName}:`],
    quote: preview,
    button: 'Open the chat',
    link,
    footer: 'You get this because you asked for the answer by email. Open the link in the browser you wrote from.',
  }));

module.exports = {
  sendVerifyEmail,
  sendPasswordReset,
  sendInvite,
  sendMissedReply,
  sendMissedWebsiteReply,
  inviteLink,
};
