const { Router } = require('express');
const { z } = require('zod');
const env = require('../../config/env');
const websiteService = require('./website.service');
const visitorService = require('./visitor.service');
const presence = require('../../realtime/presence');
const { User } = require('../users/user.model');
const { ownUser } = require('../users/user.view');
const { email } = require('../auth/auth.schemas');
const { authenticate } = require('../../middleware/authenticate');
const { visitorLimiter } = require('../../middleware/rateLimit');
const { forbidden } = require('../../lib/errors');
const { validate } = require('../../lib/validate');

const token = z.string().max(200).optional();
const identity = z.string().max(4000).optional();

const sessionView = (session) =>
  session
    ? { accessToken: session.accessToken, expiresIn: session.expiresIn, token: session.token, user: ownUser(session.user) }
    : { user: null };

// What the chat bubble uses. The bubble itself runs on the website, the chat in
// a frame that comes from this server.
const router = Router();

router.put('/contact', authenticate, validate({ body: z.object({ email }) }), async (req, res) => {
  if (!req.user.website) throw forbidden();
  const user = await User.findByIdAndUpdate(
    req.user._id,
    { $set: { contactEmail: req.input.body.email, emailVerified: false } },
    { returnDocument: 'after' },
  );
  res.json(ownUser(user));
});

router.param('key', async (req, _res, next, key) => {
  req.website = await websiteService.findByKey(key);
  next();
});

// The only request that comes straight from the page of the website. Browsers
// let it read the answer only when its address is on the list.
router.get('/:key', async (req, res) => {
  const { name, colour, greeting, position, origins } = req.website;
  const from = req.get('origin');
  res.vary('origin');
  if (from && from !== env.APP_URL) {
    if (!origins.includes(from)) throw forbidden('This website is not on the list');
    // Helmet keeps other websites out otherwise.
    res.set({ 'access-control-allow-origin': from, 'cross-origin-resource-policy': 'cross-origin' });
  }
  res.json({ name, colour, greeting, position, origins, teamOnline: await presence.isTeamOnline(req.website.company) });
});

router.post('/:key/session', validate({ body: z.object({ token, identity }) }), async (req, res) => {
  res.json(sessionView(await visitorService.start(req.website, req.input.body, req.get('user-agent'))));
});

router.post('/:key/visitors', visitorLimiter, validate({ body: z.object({ identity }) }), async (req, res) => {
  res.status(201).json(sessionView(await visitorService.create(req.website, req.input.body, req.get('user-agent'))));
});

module.exports = router;
