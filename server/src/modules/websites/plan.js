// Plans are counted in whole days of UTC, written like 2027-01-31.
const MONTHS = { monthly: 1, yearly: 12 };
const PLANS = ['none', ...Object.keys(MONTHS)];
// A late payment does not switch the chat off on the next morning.
const GRACE_DAYS = 7;

const toDay = (date) => date.toISOString().slice(0, 10);
const today = () => toDay(new Date());

function addDays(day, count) {
  const date = new Date(day);
  date.setUTCDate(date.getUTCDate() + count);
  return toDay(date);
}

// 31 January plus a month is the last day of February.
function addMonths(day, count) {
  const date = new Date(day);
  const dayOfMonth = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() + count);
  if (date.getUTCDate() !== dayOfMonth) date.setUTCDate(0);
  return toDay(date);
}

const worksUntil = ({ plan, paidUntil }) => (plan === 'none' ? null : addDays(paidUntil, GRACE_DAYS));

function statusOf(website, now = today()) {
  if (website.plan === 'none' || now <= website.paidUntil) return 'active';
  return now <= worksUntil(website) ? 'grace' : 'expired';
}

// Days of grace are part of the next period. After that a new one starts today.
function extended(website, now = today()) {
  const from = statusOf(website, now) === 'expired' ? now : website.paidUntil;
  return addMonths(from, MONTHS[website.plan]);
}

module.exports = { PLANS, GRACE_DAYS, today, addDays, addMonths, worksUntil, statusOf, extended };
