const { Router } = require('express');
const { z } = require('zod');
const statsService = require('./stats.service');
const teamService = require('./team.service');
const { email } = require('../auth/auth.schemas');
const { authenticate, requireAdmin } = require('../../middleware/authenticate');
const { validate, objectId } = require('../../lib/validate');

const role = z.enum(['agent', 'admin']);
const byId = { params: z.object({ id: objectId }) };
const isTimezone = (value) => {
  try {
    return Boolean(new Intl.DateTimeFormat('en', { timeZone: value }));
  } catch {
    return false;
  }
};
const statsQuery = z.object({
  days: z.coerce.number().int().min(7).max(90).default(14),
  timezone: z.string().max(60).default('UTC').refine(isTimezone, 'Unknown time zone'),
});

const router = Router();
router.use(authenticate, requireAdmin);

router.get('/stats', validate({ query: statsQuery }), async (req, res) => {
  res.json(await statsService.overview(req.user.company, req.input.query));
});

router.get('/team', async (req, res) => {
  res.json(await teamService.list(req.user.company));
});

router.patch(
  '/team/:id',
  validate({ ...byId, body: z.object({ role, disabled: z.boolean() }) }),
  async (req, res) => {
    res.json(await teamService.update(req.user, req.input.params.id, req.input.body));
  },
);

router.post('/invites', validate({ body: z.object({ email, role }) }), async (req, res) => {
  res.status(201).json(await teamService.invite(req.user, req.input.body));
});

router.delete('/invites/:id', validate(byId), async (req, res) => {
  await teamService.cancelInvite(req.user.company, req.input.params.id);
  res.status(204).end();
});

router.use('/companies', require('../companies/company.routes'));
router.use('/websites', require('../websites/website.routes'));

module.exports = router;
