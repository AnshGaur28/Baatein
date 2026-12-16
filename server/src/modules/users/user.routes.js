const { Router } = require('express');
const { z } = require('zod');
const { User } = require('./user.model');
const { ownUser, publicUser } = require('./user.view');
const { name } = require('../auth/auth.schemas');
const presence = require('../../realtime/presence');
const { authenticate, requireStaff } = require('../../middleware/authenticate');
const { validate } = require('../../lib/validate');

const profileBody = z.object({
  name,
  mobile: z
    .string()
    .trim()
    .regex(/^(\+?[0-9 ()-]{7,20})?$/, 'Enter a valid phone number'),
  emailNotifications: z.boolean(),
});

const router = Router();
router.use(authenticate);

router.put('/me', validate({ body: profileBody }), async (req, res) => {
  const { name: newName, mobile, emailNotifications } = req.input.body;
  const user = await User.findByIdAndUpdate(
    req.user._id,
    { $set: { name: newName, mobile, 'preferences.emailNotifications': emailNotifications } },
    { returnDocument: 'after' },
  ).select('+password');
  res.json(ownUser(user));
});

// Colleagues a conversation can be passed to.
router.get('/team', requireStaff, async (req, res) => {
  const { company } = req.user;
  const [team, online] = await Promise.all([
    User.find({ company, role: { $in: ['agent', 'admin'] }, disabledAt: null }).sort({ name: 1 }),
    presence.onlineStaffIds(company),
  ]);
  res.json(team.map((user) => ({ ...publicUser(user), online: online.has(user.id) })));
});

module.exports = router;
