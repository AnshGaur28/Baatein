const { Router } = require('express');
const { z } = require('zod');
const websiteService = require('./website.service');
const { PLANS } = require('./plan');
const { email } = require('../auth/auth.schemas');
const { requireHome } = require('../../middleware/authenticate');
const { validate, objectId } = require('../../lib/validate');

const LOCAL = /^(localhost|127\.0\.0\.1|.+\.localhost)$/;

// Keeps only the part that browsers compare: https://shop.example/cart -> https://shop.example
const origin = z
  .string()
  .trim()
  .max(300)
  .transform((value, context) => {
    const url = URL.parse(value);
    const secure = url?.protocol === 'https:' || (url?.protocol === 'http:' && LOCAL.test(url.hostname));
    if (secure) return url.origin;
    context.addIssue({ code: 'custom', message: 'Enter addresses that start with https://' });
    return z.NEVER;
  });

const websiteBody = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(60),
  origins: z
    .array(origin)
    .min(1, 'Enter at least one address')
    .max(10, 'Enter at most 10 addresses')
    .transform((origins) => [...new Set(origins)]),
  colour: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i, 'Choose a colour')
    .transform((colour) => colour.toLowerCase()),
  greeting: z.string().trim().min(1, 'Enter a greeting').max(300),
  position: z.enum(['left', 'right']),
  enabled: z.boolean(),
});

const planBody = z.discriminatedUnion('plan', [
  z.object({ plan: z.literal('none') }).transform(({ plan }) => ({ plan, paidUntil: null, ownerEmail: null })),
  z.object({
    plan: z.enum(PLANS.filter((plan) => plan !== 'none')),
    paidUntil: z.iso.date('Enter a date'),
    ownerEmail: email,
  }),
]);

const byId = { params: z.object({ id: objectId }) };

// Mounted below /admin, which only lets admins in.
const router = Router();

router.get('/', async (req, res) => {
  res.json(await websiteService.list(req.user.company));
});

router.post('/', validate({ body: websiteBody }), async (req, res) => {
  res.status(201).json(await websiteService.create(req.user.company, req.input.body));
});

router.put('/:id', validate({ ...byId, body: websiteBody }), async (req, res) => {
  res.json(await websiteService.update(req.user.company, req.input.params.id, req.input.body));
});

router.put('/:id/plan', requireHome, validate({ ...byId, body: planBody }), async (req, res) => {
  res.json(await websiteService.setPlan(req.input.params.id, req.input.body));
});

router.post('/:id/extend', requireHome, validate(byId), async (req, res) => {
  res.json(await websiteService.extendPlan(req.input.params.id));
});

router.get('/:id/secret', validate(byId), async (req, res) => {
  res.json({ secret: await websiteService.getSecret(req.user.company, req.input.params.id) });
});

router.post('/:id/secret', validate(byId), async (req, res) => {
  res.json({ secret: await websiteService.replaceSecret(req.user.company, req.input.params.id) });
});

module.exports = router;
