const { Router } = require('express');
const { z } = require('zod');
const env = require('../../config/env');
const fileService = require('./file.service');
const serverStorage = require('./serverStorage');
const conversationService = require('../conversations/conversation.service');
const { authenticate } = require('../../middleware/authenticate');
const { validate, objectId } = require('../../lib/validate');

const uploadBody = z.object({
  conversationId: objectId,
  name: z.string().trim().min(1).max(255),
  type: z.string().max(200),
  size: z.number().int().positive('This file is empty'),
});

// The signed links of serverStorage. With S3 the browser never comes here.
const content = Router();
if (!env.UPLOADS_BUCKET || env.UPLOADS_THROUGH_SERVER) {
  content.put('/content', async (req, res) => {
    const { sub } = await serverStorage.verify(req.query.token, 'upload');
    await serverStorage.write(await fileService.find(sub), req);
    res.status(204).end();
  });

  content.get('/content', async (req, res) => {
    const { sub, disposition } = await serverStorage.verify(req.query.token, 'download');
    const file = await fileService.find(sub);
    res.set({
      'content-type': file.type,
      'content-disposition': disposition,
      'content-security-policy': "default-src 'none'; sandbox",
      'cache-control': 'private, max-age=300',
    });
    await serverStorage.send(file, res);
  });
}

const files = Router();
files.use(authenticate);

files.post('/', validate({ body: uploadBody }), async (req, res) => {
  const conversation = await conversationService.getForUser(req.user, req.input.body.conversationId);
  res.status(201).json(await fileService.createUpload(req.user, conversation, req.input.body));
});

files.get('/:id/link', validate({ params: z.object({ id: objectId }) }), async (req, res) => {
  const file = await fileService.find(req.input.params.id);
  await conversationService.getForUser(req.user, file.conversation);
  res.json({ url: await fileService.createDownload(file) });
});

module.exports = { content, files };
