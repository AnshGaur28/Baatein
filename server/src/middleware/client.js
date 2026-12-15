const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const env = require('../config/env');
const websiteService = require('../modules/websites/website.service');

// The same rules that CloudFront sends on AWS, see infra/modules/web.
const clientHeaders = ({ frameAncestors = ["'none'"], ...options } = {}) =>
  helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        'default-src': ["'self'"],
        // Profile pictures come from Google and X
        'img-src': ["'self'", 'data:', 'blob:', 'https://*.googleusercontent.com', 'https://pbs.twimg.com'],
        'style-src': ["'self'", "'unsafe-inline'"],
        'font-src': ["'self'", 'data:'],
        // Some browsers do not count the socket as part of 'self'
        'connect-src': ["'self'", env.APP_URL.replace(/^http/, 'ws')],
        'object-src': ["'none'"],
        'base-uri': ["'self'"],
        'form-action': ["'self'"],
        'frame-ancestors': frameAncestors,
      },
    },
    ...options,
  });

function setFileHeaders(res, file) {
  res.set('cache-control', 'no-cache');
  // The script that other websites load to show the chat bubble.
  if (path.basename(file) === 'widget.js') {
    res.set({ 'cache-control': 'public, max-age=300', 'cross-origin-resource-policy': 'cross-origin' });
  }
}

// The built client. Pages are drawn in the browser, so every address that is
// not a file gets index.html.
function client(directory) {
  const root = path.resolve(directory);
  const router = express.Router();
  // Their names change with their content, so browsers can keep them.
  router.use('/assets', express.static(path.join(root, 'assets'), { immutable: true, maxAge: '1y' }));
  router.use(express.static(root, { index: false, cacheControl: false, setHeaders: setFileHeaders }));

  // The chat inside the bubble. The only page that other websites may show in a frame.
  router.get('/widget', async (req, res) => {
    const { origins } = await websiteService.findByKey(req.query.key);
    res.removeHeader('x-frame-options');
    await new Promise((resolve, reject) => {
      const setHeaders = clientHeaders({ frameAncestors: origins, xFrameOptions: false });
      setHeaders(req, res, (error) => (error ? reject(error) : resolve()));
    });
    res.set('cache-control', 'no-cache').sendFile('widget.html', { root, cacheControl: false });
  });

  router.get(/^\/(?!api\/|assets\/)/, (_req, res) => {
    res.set('cache-control', 'no-cache').sendFile('index.html', { root, cacheControl: false });
  });
  return router;
}

module.exports = { client, clientHeaders };
