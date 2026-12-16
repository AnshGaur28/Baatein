// user:<id>                 every open tab of one person
// company:<id>              everybody who is signed in there, team and customers
// staff:<id>                every signed-in agent and admin of that company
// session:<id>              tabs that share one login, to disconnect on sign-out
// conversation:<id>         people who have the conversation open
// conversation:<id>:staff   only the staff among them, for internal notes
module.exports = {
  company: (id) => `company:${id}`,
  staff: (companyId) => `staff:${companyId}`,
  user: (id) => `user:${id}`,
  session: (id) => `session:${id}`,
  conversation: (id) => `conversation:${id}`,
  conversationStaff: (id) => `conversation:${id}:staff`,
};
