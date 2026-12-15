const crypto = require('node:crypto');
const { Router } = require('express');
const env = require('../../config/env');
const { sha256 } = require('../../lib/crypto');
const { notFound, unauthorized } = require('../../lib/errors');
const planNoticeService = require('../websites/planNotice.service');

// Called by a scheduler, which has no account but knows JOBS_SECRET.
const router = Router();

router.use((req, _res, next) => {
  if (!env.JOBS_SECRET) throw notFound();
  const given = Buffer.from(sha256(req.get('authorization') ?? ''));
  const expected = Buffer.from(sha256(`Bearer ${env.JOBS_SECRET}`));
  if (!crypto.timingSafeEqual(given, expected)) throw unauthorized('Wrong secret');
  next();
});

router.post('/plan-check', async (_req, res) => {
  res.json({ notices: await planNoticeService.sendNotices() });
});

module.exports = router;
