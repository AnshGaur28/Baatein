const { Conversation } = require('../conversations/conversation.model');
const { User } = require('../users/user.model');

const DAY = 24 * 60 * 60 * 1000;

const round = (value, digits) => (value === null || value === undefined ? null : Number(value.toFixed(digits)));

// One row per day, also for days on which nothing happened.
async function perDay(since, days, timezone) {
  const countBy = (field) => [
    { $match: { [field]: { $gte: since } } },
    { $group: { _id: { $dateToString: { date: `$${field}`, format: '%Y-%m-%d', timezone } }, count: { $sum: 1 } } },
  ];
  const [started, resolved] = await Promise.all(
    ['createdAt', 'resolvedAt'].map((field) => Conversation.aggregate(countBy(field))),
  );
  const lookup = (rows) => new Map(rows.map((row) => [row._id, row.count]));
  const [startedOn, resolvedOn] = [lookup(started), lookup(resolved)];
  const format = new Intl.DateTimeFormat('en-CA', { timeZone: timezone });
  return Array.from({ length: days }, (_, index) => {
    const date = format.format(new Date(Date.now() - (days - 1 - index) * DAY));
    return { date, started: startedOn.get(date) ?? 0, resolved: resolvedOn.get(date) ?? 0 };
  });
}

async function replySpeed(since) {
  const [row] = await Conversation.aggregate([
    { $match: { createdAt: { $gte: since }, firstReplyAt: { $type: 'date' } } },
    { $project: { wait: { $subtract: ['$firstReplyAt', '$createdAt'] } } },
    { $group: { _id: null, median: { $median: { input: '$wait', method: 'approximate' } } } },
  ]);
  return row ? Math.round(row.median / 1000) : null;
}

async function ratings(since) {
  const [row] = await Conversation.aggregate([
    { $match: { 'rating.at': { $gte: since } } },
    { $group: { _id: null, average: { $avg: '$rating.score' }, count: { $sum: 1 } } },
  ]);
  return { average: round(row?.average, 1), count: row?.count ?? 0 };
}

async function perAgent(since) {
  const rows = await Conversation.aggregate([
    { $match: { assignee: { $ne: null }, $or: [{ status: 'assigned' }, { resolvedAt: { $gte: since } }] } },
    {
      $group: {
        _id: '$assignee',
        active: { $sum: { $cond: [{ $eq: ['$status', 'assigned'] }, 1, 0] } },
        resolved: { $sum: { $cond: [{ $eq: ['$status', 'resolved'] }, 1, 0] } },
        rating: { $avg: '$rating.score' },
      },
    },
    { $sort: { resolved: -1, active: -1 } },
  ]);
  const agents = await User.find({ _id: { $in: rows.map((row) => row._id) } });
  const names = new Map(agents.map((agent) => [agent.id, agent.displayName]));
  return rows.map((row) => ({
    id: String(row._id),
    name: names.get(String(row._id)) ?? 'Deleted user',
    active: row.active,
    resolved: row.resolved,
    rating: round(row.rating, 1),
  }));
}

async function overview({ days, timezone }) {
  const since = new Date(Date.now() - days * DAY);
  const [waiting, active, daily, medianFirstReplySeconds, rating, agents] = await Promise.all([
    Conversation.countDocuments({ status: 'open' }),
    Conversation.countDocuments({ status: 'assigned' }),
    perDay(since, days, timezone),
    replySpeed(since),
    ratings(since),
    perAgent(since),
  ]);
  return { waiting, active, daily, medianFirstReplySeconds, rating, agents };
}

module.exports = { overview };
