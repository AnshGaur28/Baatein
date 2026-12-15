// user:<id>                 every open tab of one person
// staff                     every signed-in agent and admin
// session:<id>              tabs that share one login, to disconnect on sign-out
// conversation:<id>         people who have the conversation open
// conversation:<id>:staff   only the staff among them, for internal notes
module.exports = {
  STAFF: 'staff',
  user: (id) => `user:${id}`,
  session: (id) => `session:${id}`,
  conversation: (id) => `conversation:${id}`,
  conversationStaff: (id) => `conversation:${id}:staff`,
};
