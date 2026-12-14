const { parseCookie } = require('cookie');
const env = require('../../config/env');
const authService = require('./auth.service');
const tokenService = require('./token.service');
const oauthService = require('./oauth/oauth.service');
const { User } = require('../users/user.model');
const { ownUser } = require('../users/user.view');
const { AppError } = require('../../lib/errors');

const REFRESH_COOKIE = 'chat_refresh';
const OAUTH_COOKIE = 'chat_oauth';
const COOKIE_PATH = '/api/v1/auth';

const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: env.APP_URL.startsWith('https://'),
  path: COOKIE_PATH,
};

const readCookie = (req, name) => parseCookie(req.headers.cookie ?? '')[name];
const setRefreshCookie = (res, token) =>
  res.cookie(REFRESH_COOKIE, token, { ...cookieOptions, maxAge: tokenService.SESSION_MS });
const clearRefreshCookie = (res) => res.clearCookie(REFRESH_COOKIE, cookieOptions);

async function sendSession(req, res, user, status = 200) {
  const { accessToken, expiresIn, refreshToken } = await tokenService.startSession(user, req.get('user-agent'));
  setRefreshCookie(res, refreshToken);
  const me = await User.findById(user._id).select('+password');
  res.status(status).json({ accessToken, expiresIn, user: ownUser(me) });
}

async function register(req, res) {
  await sendSession(req, res, await authService.register(req.input.body), 201);
}

async function login(req, res) {
  await sendSession(req, res, await authService.login(req.input.body));
}

async function refresh(req, res) {
  const token = readCookie(req, REFRESH_COOKIE);
  // Not an error: this is how the app finds out that nobody is signed in.
  if (!token) return res.json({ user: null });
  try {
    const { accessToken, expiresIn, refreshToken, user } = await tokenService.rotateSession(token);
    if (refreshToken) setRefreshCookie(res, refreshToken);
    const me = await User.findById(user._id).select('+password');
    return res.json({ accessToken, expiresIn, user: ownUser(me) });
  } catch (error) {
    if (error.status !== 401) throw error;
    clearRefreshCookie(res);
    return res.json({ user: null });
  }
}

async function logout(req, res) {
  await tokenService.revokeSession(req.sessionId);
  clearRefreshCookie(res);
  res.status(204).end();
}

async function logoutEverywhere(req, res) {
  await tokenService.revokeUserSessions(req.user._id);
  clearRefreshCookie(res);
  res.status(204).end();
}

async function resendVerification(req, res) {
  if (req.user.email && !req.user.emailVerified) await authService.sendVerification(req.user);
  res.status(204).end();
}

async function verifyEmail(req, res) {
  await authService.verifyEmail(req.input.body.token);
  res.status(204).end();
}

async function forgotPassword(req, res) {
  await authService.requestPasswordReset(req.input.body.email);
  res.status(204).end();
}

async function resetPassword(req, res) {
  await authService.resetPassword(req.input.body);
  res.status(204).end();
}

async function changePassword(req, res) {
  await authService.changePassword(req.user._id, req.sessionId, req.input.body);
  res.status(204).end();
}

async function previewInvite(req, res) {
  res.json(await authService.previewInvite(req.input.params.token));
}

async function acceptInvite(req, res) {
  await sendSession(req, res, await authService.acceptInvite(req.input.params.token, req.input.body), 201);
}

async function startOauth(req, res) {
  const { url, cookie } = await oauthService.begin(req.params.provider);
  res.cookie(OAUTH_COOKIE, cookie, { ...cookieOptions, maxAge: oauthService.FLOW_SECONDS * 1000 });
  res.redirect(url);
}

// The browser arrives here from the provider, so errors become a page, not JSON.
async function finishOauth(req, res) {
  const cookie = readCookie(req, OAUTH_COOKIE);
  res.clearCookie(OAUTH_COOKIE, cookieOptions);
  try {
    const { code, state } = req.query;
    const user = await oauthService.finish(req.params.provider, { code, state }, cookie);
    const { refreshToken } = await tokenService.startSession(user, req.get('user-agent'));
    setRefreshCookie(res, refreshToken);
    res.redirect(`${env.APP_URL}/auth/callback`);
  } catch (error) {
    if (!(error instanceof AppError)) req.log.error({ err: error }, 'social login failed');
    const message = error instanceof AppError ? error.message : 'Signing in did not work. Please try again.';
    res.redirect(`${env.APP_URL}/login?${new URLSearchParams({ error: message })}`);
  }
}

module.exports = {
  register,
  login,
  refresh,
  logout,
  logoutEverywhere,
  resendVerification,
  verifyEmail,
  forgotPassword,
  resetPassword,
  changePassword,
  previewInvite,
  acceptInvite,
  startOauth,
  finishOauth,
};
