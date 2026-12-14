const { Router } = require('express');
const notificationService = require('./notification.service');
const { authenticate } = require('../../middleware/authenticate');

const router = Router();
router.use(authenticate);

router.get('/', async (req, res) => {
  res.json(await notificationService.list(req.user._id));
});

router.post('/read', async (req, res) => {
  await notificationService.markRead(req.user._id);
  res.status(204).end();
});

module.exports = router;
