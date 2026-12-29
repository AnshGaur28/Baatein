const { Router } = require('express');
const { z } = require('zod');
const conversationService = require('./conversation.service');
const { forUser } = require('./conversation.view');
const messageService = require('../messages/message.service');
const messageView = require('../messages/message.view');
const websiteService = require('../websites/website.service');
const presence = require('../../realtime/presence');
const { authenticate, requireStaff } = require('../../middleware/authenticate');
const { validate, objectId } = require('../../lib/validate');

const byId = { params: z.object({ id: objectId }) };
const websiteId = z.union([objectId, z.literal('none')]).optional();
const listQuery = z.object({
  view: z.enum(['queue', 'mine', 'team', 'resolved', 'all']).default('all'),
  search: z.string().trim().max(100).optional(),
  customerId: objectId.optional(),
  websiteId,
  cursor: z.string().max(100).optional(),
});
const startBody = z.object({
  body: z.string().trim().min(1, 'Write a message first').max(5000, 'That message is too long'),
  clientId: z.uuid(),
  page: z.object({ url: z.string().max(2000), title: z.string().trim().max(200) }).optional(),
});
const transferBody = z.object({ agentId: objectId, note: z.string().trim().max(5000).optional() });
const ratingBody = z.object({
  score: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional(),
});

const router = Router();
router.use(authenticate);

router.get('/', validate({ query: listQuery }), async (req, res) => {
  const { items, nextCursor } = await conversationService.list(req.user, req.input.query);
  res.json({ items: items.map((item) => forUser(req.user, item)), nextCursor });
});

router.post('/', validate({ body: startBody }), async (req, res) => {
  const conversation = await messageService.startConversation(req.user, req.input.body, req.get('user-agent'));
  res.status(201).json(forUser(req.user, conversation));
});

router.get('/counts', requireStaff, validate({ query: z.object({ websiteId }) }), async (req, res) => {
  res.json(await conversationService.counts(req.user, req.input.query));
});

router.get('/websites', requireStaff, async (req, res) => {
  res.json(await websiteService.names(req.user.company));
});

router.get('/:id', validate(byId), async (req, res) => {
  const conversation = await conversationService.getForUser(req.user, req.input.params.id);
  const otherSide = req.user.isStaff ? conversation.customer : conversation.assignee;
  res.json({
    ...forUser(req.user, conversation),
    otherSideOnline: otherSide ? await presence.isOnline(otherSide._id) : false,
  });
});

router.get(
  '/:id/messages',
  validate({ ...byId, query: z.object({ before: objectId.optional() }) }),
  async (req, res) => {
    const { items, hasMore } = await messageService.list(req.user, req.input.params.id, req.input.query.before);
    res.json({ items: items.map(messageView), hasMore });
  },
);

router.post('/:id/rating', validate({ ...byId, body: ratingBody }), async (req, res) => {
  res.json(forUser(req.user, await conversationService.rate(req.user, req.input.params.id, req.input.body)));
});

router.use(requireStaff);

router.post('/:id/assign', validate(byId), async (req, res) => {
  res.json(forUser(req.user, await conversationService.assignToSelf(req.user, req.input.params.id)));
});

router.post('/:id/transfer', validate({ ...byId, body: transferBody }), async (req, res) => {
  res.json(forUser(req.user, await conversationService.transfer(req.user, req.input.params.id, req.input.body)));
});

router.post('/:id/resolve', validate(byId), async (req, res) => {
  res.json(forUser(req.user, await conversationService.resolve(req.user, req.input.params.id)));
});

module.exports = router;
