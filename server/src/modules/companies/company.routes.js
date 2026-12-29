const { Router } = require('express');
const { z } = require('zod');
const companyService = require('./company.service');
const { email } = require('../auth/auth.schemas');
const { requireHome } = require('../../middleware/authenticate');
const { validate, objectId } = require('../../lib/validate');

const companyBody = z.object({ name: z.string().trim().min(1, 'Enter a name').max(60), adminEmail: email });

const inviteRequest = { params: z.object({ id: objectId }), body: companyBody.pick({ adminEmail: true }) };

// Mounted below /admin, which only lets admins in.
const router = Router();
router.use(requireHome);

router.get('/', async (_req, res) => {
  res.json(await companyService.list());
});

router.post('/', validate({ body: companyBody }), async (req, res) => {
  res.status(201).json(await companyService.create(req.user, req.input.body));
});

router.post('/:id/invite', validate(inviteRequest), async (req, res) => {
  const { params, body } = req.input;
  res.status(201).json(await companyService.inviteAdmin(req.user, params.id, body.adminEmail));
});

module.exports = router;
