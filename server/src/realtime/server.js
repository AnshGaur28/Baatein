const { Server } = require('socket.io');
const { createAdapter } = require('@socket.io/redis-adapter');
const redis = require('../config/redis');
const logger = require('../config/logger');
const broadcast = require('./broadcast');
const handlers = require('./handlers');
const presence = require('./presence');
const rooms = require('./rooms');
const tokenService = require('../modules/auth/token.service');
const { User } = require('../modules/users/user.model');
const { toAppError } = require('../middleware/errorHandler');
const { AppError, tooMany, unauthorized } = require('../lib/errors');
const { parse } = require('../lib/validate');

// Long enough to reload a page without appearing to leave.
const OFFLINE_DELAY_MS = 5000;
const MESSAGES_PER_WINDOW = 20;
const WINDOW_MS = 10_000;

function createLimiter() {
  let windowStart = 0;
  let count = 0;
  return () => {
    const now = Date.now();
    if (now - windowStart > WINDOW_MS) [windowStart, count] = [now, 0];
    count += 1;
    if (count > MESSAGES_PER_WINDOW) throw tooMany('You are sending messages too quickly');
  };
}

function describeError(error) {
  const known = toAppError(error) ?? new AppError(500, 'internal', 'Something went wrong. Please try again.');
  return { code: known.code, message: known.message };
}

function registerHandlers(socket) {
  const checkLimit = createLimiter();
  for (const [event, { schema, limited, run }] of Object.entries(handlers)) {
    socket.on(event, async (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        if (limited) checkLimit();
        const input = parse(schema, payload);
        // Read again for every event, so a disabled account stops at once.
        const user = await User.findById(socket.data.userId);
        if (!user || user.disabledAt) throw unauthorized();
        reply({ ok: true, ...(await run(input, { socket, user })) });
      } catch (error) {
        if (!toAppError(error)) logger.error({ err: error, event, userId: socket.data.userId }, 'socket event failed');
        reply({ ok: false, error: describeError(error) });
      }
    });
  }
}

async function authenticate(socket, next) {
  try {
    const { user, sessionId } = await tokenService.verifyAccessToken(String(socket.handshake.auth?.token ?? ''));
    Object.assign(socket.data, { userId: user.id, isStaff: user.isStaff, companyId: String(user.company) });
    socket.join([rooms.user(user.id), rooms.session(sessionId), rooms.company(user.company)]);
    if (user.isStaff) socket.join(rooms.staff(user.company));
    next();
  } catch (error) {
    const { code, message } = describeError(error);
    next(Object.assign(new Error(message), { data: { code } }));
  }
}

function trackPresence(io, socket) {
  const { userId, isStaff, companyId } = socket.data;
  // Customers may know whether an agent is there, only staff about a customer.
  const audience = io.to(isStaff ? rooms.company(companyId) : rooms.staff(companyId));
  const announce = (online) => audience.emit('presence', { userId, online });

  announce(true);
  socket.on('disconnect', () => {
    setTimeout(async () => {
      try {
        if (await presence.isOnline(userId)) return;
        await User.updateOne({ _id: userId }, { $set: { lastSeenAt: new Date() } }, { timestamps: false });
        announce(false);
      } catch (error) {
        logger.warn({ err: error }, 'could not update presence');
      }
    }, OFFLINE_DELAY_MS).unref();
  });
}

function createRealtime(httpServer) {
  // During a Redis outage these wait for it to return instead of failing.
  // Meanwhile people on the same server can still talk to each other.
  const [publisher, subscriber] = [1, 2].map(() => redis?.duplicate({ maxRetriesPerRequest: null }));
  for (const client of [publisher, subscriber]) {
    client?.on('error', (error) => logger.error({ err: error }, 'redis adapter connection error'));
  }

  const io = new Server(httpServer, {
    // Files do not travel through the socket, so messages are small.
    maxHttpBufferSize: 64 * 1024,
    serveClient: false,
    ...(redis && { adapter: createAdapter(publisher, subscriber) }),
  });
  presence.attach(io);
  broadcast.start(io);
  io.use(authenticate);
  io.on('connection', (socket) => {
    trackPresence(io, socket);
    registerHandlers(socket);
  });

  const close = async () => {
    await io.close();
    publisher?.disconnect();
    subscriber?.disconnect();
  };
  return { io, close };
}

module.exports = { createRealtime };
