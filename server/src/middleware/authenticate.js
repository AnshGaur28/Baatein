const tokenService = require('../modules/auth/token.service');
const { unauthorized, forbidden } = require('../lib/errors');

async function authenticate(req, _res, next) {
  const [scheme, token] = (req.headers.authorization ?? '').split(' ');
  if (scheme !== 'Bearer' || !token) throw unauthorized();
  const { user, sessionId } = await tokenService.verifyAccessToken(token);
  req.user = user;
  req.sessionId = sessionId;
  next();
}

const requireRole = (...roles) => (req, _res, next) => {
  if (!roles.includes(req.user.role)) throw forbidden();
  next();
};

module.exports = { authenticate, requireStaff: requireRole('agent', 'admin'), requireAdmin: requireRole('admin') };
