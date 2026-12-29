const { Company, isHome } = require('./company.model');
const Website = require('../websites/website.model');
const { planView } = require('../websites/website.service');
const teamService = require('../admin/team.service');
const { User } = require('../users/user.model');
const { Conversation } = require('../conversations/conversation.model');
const { conflict, notFound } = require('../../lib/errors');

const countBy = async (model, match) => {
  const rows = await model.aggregate([{ $match: match }, { $group: { _id: '$company', count: { $sum: 1 } } }]);
  return new Map(rows.map((row) => [String(row._id), row.count]));
};

const ACTIVE_ADMIN = { role: 'admin', disabledAt: null };

// Numbers and plans only. What people write stays between them and the company.
async function list() {
  const [companies, websites, members, admins, conversations] = await Promise.all([
    Company.find().sort({ name: 1 }),
    Website.find().sort({ name: 1 }),
    countBy(User, { role: { $in: ['agent', 'admin'] }, disabledAt: null }),
    countBy(User, ACTIVE_ADMIN),
    countBy(Conversation, {}),
  ]);
  return companies.map((company) => ({
    id: company.id,
    name: company.name,
    home: isHome(company._id),
    members: members.get(company.id) ?? 0,
    hasAdmin: admins.has(company.id),
    conversations: conversations.get(company.id) ?? 0,
    websites: websites
      .filter((website) => company._id.equals(website.company))
      .map((website) => ({ id: website.id, name: website.name, ...planView(website) })),
  }));
}

// The first admin gets an invitation and sets up the rest.
async function create(admin, { name, adminEmail }) {
  await teamService.checkInvitable(adminEmail);
  const company = await Company.create({ name });
  const invite = await teamService.invite(admin, { email: adminEmail, role: 'admin' }, company._id);
  return { id: company.id, name: company.name, invite };
}

// For an invitation that was lost or has expired. Once a company has an admin it
// looks after its own team, and nobody from outside can let themselves in.
async function inviteAdmin(admin, companyId, email) {
  if (!(await Company.exists({ _id: companyId }))) throw notFound('Company not found');
  if (await User.exists({ ...ACTIVE_ADMIN, company: companyId })) throw conflict('This company already has an admin');
  return teamService.invite(admin, { email, role: 'admin' }, companyId);
}

module.exports = { list, create, inviteAdmin };
