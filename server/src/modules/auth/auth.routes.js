const { Router } = require('express');
const controller = require('./auth.controller');
const schemas = require('./auth.schemas');
const { authenticate } = require('../../middleware/authenticate');
const { authLimiter, loginLimiter, emailLimiter } = require('../../middleware/rateLimit');
const { validate } = require('../../lib/validate');

const router = Router();

// Runs on every page load and only reads a cookie, so the strict limit below
// does not apply to it.
router.post('/refresh', controller.refresh);

router.use(authLimiter);
router.post('/register', validate({ body: schemas.register }), controller.register);
router.post('/login', loginLimiter, validate({ body: schemas.login }), controller.login);
router.post('/verify-email', validate({ body: schemas.tokenOnly }), controller.verifyEmail);
router.post('/forgot-password', emailLimiter, validate({ body: schemas.emailOnly }), controller.forgotPassword);
router.post('/reset-password', validate({ body: schemas.resetPassword }), controller.resetPassword);
router.get('/invites/:token', validate({ params: schemas.tokenOnly }), controller.previewInvite);
router.post(
  '/invites/:token/accept',
  validate({ params: schemas.tokenOnly, body: schemas.acceptInvite }),
  controller.acceptInvite,
);
router.get('/oauth/:provider', controller.startOauth);
router.get('/oauth/:provider/callback', controller.finishOauth);

router.use(authenticate);
router.post('/logout', controller.logout);
router.post('/logout-everywhere', controller.logoutEverywhere);
router.post('/resend-verification', emailLimiter, controller.resendVerification);
router.post('/change-password', validate({ body: schemas.changePassword }), controller.changePassword);

module.exports = router;
