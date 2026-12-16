const rooms = require('./rooms');

// Who is online is asked from the sockets themselves. fetchSockets also counts
// the sockets on other servers, so nothing has to be stored or cleaned up when
// a server stops.
let io = null;

const attach = (server) => {
  io = server;
};

async function userIdsIn(room) {
  if (!io) return new Set();
  return new Set((await io.in(room).fetchSockets()).map((socket) => socket.data.userId));
}

const isOnline = async (userId) => (await userIdsIn(rooms.user(userId))).size > 0;
const isTeamOnline = async (companyId) => (await userIdsIn(rooms.staff(companyId))).size > 0;
const onlineStaffIds = (companyId) => userIdsIn(rooms.staff(companyId));
const isViewing = async (userId, conversationId) =>
  (await userIdsIn(rooms.conversation(conversationId))).has(String(userId));

module.exports = { attach, isOnline, isTeamOnline, onlineStaffIds, isViewing };
