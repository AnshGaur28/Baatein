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

// A failed email must not undo the sign-up or message that caused it, so this
// only says whether it worked.
async function send(to, makeEmail) {
  try {
    const { companyName } = await settingsService.get();
    const { subject, ...content } = makeEmail(companyName);
    await emailQueue.send({ to, subject, fromName: companyName, ...render({ companyName, ...content }) });
    return true;
  } catch (error) {
    logger.error({ err: error }, 'could not queue an email');
    return false;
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

const formatDay = (day) => new Date(day).toLocaleDateString('en-GB', { dateStyle: 'long', timeZone: 'UTC' });

const PLAN_NOTICES = {
  soon: ({ websiteName, paidUntil, worksUntil }) => ({
    subject: `The plan of ${websiteName} ends soon`,
    line: `It is paid until ${formatDay(paidUntil)}. The chat works until ${formatDay(worksUntil)}, unless you extend the plan.`,
  }),
  grace: ({ websiteName, paidUntil, worksUntil }) => ({
    subject: `The plan of ${websiteName} has ended`,
    line: `It was paid until ${formatDay(paidUntil)}. The chat still works until ${formatDay(worksUntil)}. After that the bubble disappears, unless you extend the plan.`,
  }),
  expired: ({ websiteName, paidUntil }) => ({
    subject: `The chat on ${websiteName} is switched off`,
    line: `Its plan was paid until ${formatDay(paidUntil)}. Nothing is deleted: extend the plan, and the bubble is back with the same key and all chats.`,
  }),
};

const sendPlanNotice = (admin, { status, ...website }) =>
  send(admin.email, () => {
    const { subject, line } = PLAN_NOTICES[status](website);
    return {
      subject,
      greeting: `Hi ${admin.displayName},`,
      lines: [line],
      button: 'Open the websites',
      link: appLink('/admin/websites'),
      footer: 'You get this because you are an admin.',
    };
  });

// The owner of the website has no account here, so they renew by answering.
const OWNER_PLAN_LINES = {
  soon: ({ paidUntil, worksUntil }) => [
    `The plan for your chat is paid until ${formatDay(paidUntil)}. The chat keeps working until ${formatDay(worksUntil)}.`,
    'To keep it after that, answer this email.',
  ],
  grace: ({ paidUntil, worksUntil }) => [
    `The plan for your chat was paid until ${formatDay(paidUntil)}. The chat disappears from your website after ${formatDay(worksUntil)}.`,
    'To keep it, answer this email.',
  ],
  expired: ({ paidUntil }) => [
    `The plan for your chat was paid until ${formatDay(paidUntil)}, so the chat is no longer on your website. Your chats are still there.`,
    'To switch it on again, answer this email. You do not have to change anything on your website.',
  ],
};

const sendOwnerPlanNotice = (to, { status, website, ...plan }) =>
  send(to, (companyName) => ({
    subject: PLAN_NOTICES[status](plan).subject,
    greeting: 'Hi,',
    lines: OWNER_PLAN_LINES[status](plan),
    button: 'Open your website',
    link: website,
    footer: `You get this because ${companyName} has this address for ${plan.websiteName}.`,
  }));

module.exports = {
  sendVerifyEmail,
  sendPasswordReset,
  sendInvite,
  sendMissedReply,
  sendMissedWebsiteReply,
  sendPlanNotice,
  sendOwnerPlanNotice,
  inviteLink,
};
