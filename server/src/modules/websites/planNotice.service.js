const Website = require('./website.model');
const plans = require('./plan');
const mailer = require('../notifications/mailer');

const ENDS_SOON_DAYS = 7;

function noticeFor(website) {
  const status = plans.statusOf(website);
  if (status !== 'active') return status;
  return plans.addDays(plans.today(), ENDS_SOON_DAYS) >= website.paidUntil ? 'soon' : null;
}

// Runs once a day. It only sends emails: the date alone switches a chat off, so
// that also works on a day when this did not run. Running it twice does no harm.
async function sendNotices() {
  const websites = await Website.find({ enabled: true, plan: { $ne: 'none' }, ownerEmail: { $type: 'string' } });
  let notices = 0;
  for (const website of websites) {
    const status = noticeFor(website);
    if (!status) continue;
    // Extending the plan changes the date, so the next period gets its own emails.
    const planNotice = `${website.paidUntil} ${status}`;
    const claimed = await Website.updateOne(
      { _id: website._id, paidUntil: website.paidUntil, planNotice: { $ne: planNotice } },
      { $set: { planNotice } },
    );
    if (claimed.modifiedCount === 0) continue;
    const sent = await mailer.sendPlanNotice(website.ownerEmail, {
      websiteName: website.name,
      website: website.origins[0],
      status,
      paidUntil: website.paidUntil,
      worksUntil: plans.worksUntil(website),
    });
    if (sent) notices += 1;
    // The next run tries again.
    else await Website.updateOne({ _id: website._id, planNotice }, { $unset: { planNotice: 1 } });
  }
  return notices;
}

module.exports = { sendNotices };
