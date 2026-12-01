import express from 'express';
import { sendDemoAsset } from './demo-assets.js';
import { DraftConflictError } from '../storage/announcement-drafts.js';

function parseId(value) {
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new TypeError('Draft ID must be a positive safe integer.');
  }
  return Number(value);
}

function requireJson(request, response, next) {
  if (!request.is('application/json') || !request.body || typeof request.body !== 'object'
      || Array.isArray(request.body)) {
    return response.status(400).json({ error: 'A JSON draft object is required.' });
  }
  next();
}

/** Mounted ONLY after the auth router's publisher and CSRF guards. */
export function createDraftEditorRouter(store) {
  const router = express.Router();
  for (const [route, filename] of [
    ['/drafts', 'drafts.html'], ['/drafts.js', 'drafts.js'], ['/drafts.css', 'drafts.css'],
  ]) {
    router.get(route, (_request, response) => sendDemoAsset(response, filename));
  }

  router.get('/api/drafts', (request, response) => {
    if (Object.keys(request.query).length !== 0) {
      return response.status(400).json({ error: 'List query parameters are not supported.' });
    }
    response.json({ drafts: store.list(), limit: 100 });
  });
  router.get('/api/drafts/:id', (request, response) => {
    const draft = store.get(parseId(request.params.id));
    if (!draft) return response.status(404).json({ error: 'Draft not found.' });
    response.json(draft);
  });
  router.post('/api/drafts', express.json({ limit: '16kb' }), requireJson, (request, response) => {
    const draft = store.create(request.body);
    response.status(201).location(`/staff/api/drafts/${draft.id}`).json(draft);
  });
  router.put('/api/drafts/:id', express.json({ limit: '16kb' }), requireJson, (request, response) => {
    const { version, ...input } = request.body;
    const draft = store.update(parseId(request.params.id), input, version);
    if (!draft) return response.status(404).json({ error: 'Draft not found.' });
    response.json(draft);
  });

  router.use((error, _request, response, _next) => {
    if (error instanceof DraftConflictError) return response.status(409).json({ error: error.message });
    if (error.type === 'entity.too.large') {
      return response.status(413).json({ error: 'Draft request is too large.' });
    }
    if (error.type === 'entity.parse.failed' || error instanceof URIError) {
      return response.status(400).json({ error: 'Invalid draft request.' });
    }
    if (error instanceof TypeError || error instanceof RangeError) {
      return response.status(400).json({ error: error.message });
    }
    response.status(500).json({ error: 'Draft request failed.' });
  });
  return router;
}
