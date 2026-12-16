const { Router } = require('express');
const { z } = require('zod');
const settingsService = require('./settings.service');
const { HOME } = require('../companies/company.model');
const oauthService = require('../auth/oauth/oauth.service');
const presence = require('../../realtime/presence');
const { authenticate, requireStaff, requireAdmin } = require('../../middleware/authenticate');
const { validate } = require('../../lib/validate');

const settingsBody = z.object({
  companyName: z.string().trim().min(1, 'Enter a name').max(60),
  welcomeMessage: z.string().trim().min(1, 'Enter a welcome message').max(300),
  savedReplies: z
    .array(
      z.object({
        title: z.string().trim().min(1, 'Give every saved reply a title').max(60),
        body: z.string().trim().min(1, 'Write the text of every saved reply').max(2000),
      }),
    )
    .max(50),
});

const router = Router();

// What the app needs before anybody signs in.
router.get('/public/config', async (_req, res) => {
  const [{ companyName, welcomeMessage }, teamOnline] = await Promise.all([
    settingsService.get(HOME),
    presence.isTeamOnline(HOME),
  ]);
  res.json({ companyName, welcomeMessage, teamOnline, socialLogins: oauthService.enabled });
});

router.get('/settings', authenticate, requireStaff, async (req, res) => {
  res.json(await settingsService.get(req.user.company));
});

router.put('/settings', authenticate, requireAdmin, validate({ body: settingsBody }), async (req, res) => {
  res.json(await settingsService.update(req.user.company, req.input.body));
});

module.exports = router;
