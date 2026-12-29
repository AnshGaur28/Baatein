const { Router } = require('express');
const { z } = require('zod');
const websiteService = require('./website.service');
const { PLANS } = require('./plan');
const { email } = require('../auth/auth.schemas');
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

const websiteBody = z
  .object({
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
    plan: z.enum(PLANS),
    paidUntil: z.iso.date('Enter a date').nullish(),
    ownerEmail: z.preprocess((value) => value || null, email.nullable()),
  })
  .refine(({ plan, paidUntil }) => plan === 'none' || paidUntil, { path: ['paidUntil'], message: 'Enter a date' })
  .refine(({ plan, ownerEmail }) => plan === 'none' || ownerEmail, {
    path: ['ownerEmail'],
    message: 'Enter the email of the owner',
  })
  .transform((website) => ({ ...website, paidUntil: website.plan === 'none' ? null : website.paidUntil }));

const byId = { params: z.object({ id: objectId }) };

// Mounted below /admin, which only lets admins in.
const router = Router();

router.get('/', async (_req, res) => {
  res.json(await websiteService.list());
});

router.post('/', validate({ body: websiteBody }), async (req, res) => {
  res.status(201).json(await websiteService.create(req.input.body));
});

router.put('/:id', validate({ ...byId, body: websiteBody }), async (req, res) => {
  res.json(await websiteService.update(req.input.params.id, req.input.body));
});

router.post('/:id/extend', validate(byId), async (req, res) => {
  res.json(await websiteService.extendPlan(req.input.params.id));
});

router.get('/:id/secret', validate(byId), async (req, res) => {
  res.json({ secret: await websiteService.getSecret(req.input.params.id) });
});

router.post('/:id/secret', validate(byId), async (req, res) => {
  res.json({ secret: await websiteService.replaceSecret(req.input.params.id) });
});

module.exports = router;
