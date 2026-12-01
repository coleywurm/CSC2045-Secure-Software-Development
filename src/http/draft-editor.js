import express from 'express';
import { sendDemoAsset } from './demo-assets.js';
import { DraftConflictError, PublicationConflictError } from '../storage/announcement-drafts.js';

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
  const view = (draft) => ({ ...draft, publication: store.publicationStatus(draft.id), management: store.managementStatus(draft.id) });
  const requireActionFields = (body, names) => {
    if (Object.keys(body).length !== names.length || Object.keys(body).some((key) => !names.includes(key))) {
      throw new TypeError('Only the required version fields are accepted for this action.');
    }
  };
  for (const [route, filename] of [
    ['/drafts', 'drafts.html'], ['/drafts.js', 'drafts.js'], ['/drafts.css', 'drafts.css'],
    ['/publication-controls.js', 'publication-controls.js'],
    ['/information-editor.js', 'information-editor.js'],
    ['/playlist', 'staff-playlist.html'], ['/staff-playlist.js', 'staff-playlist.js'],
  ]) {
    router.get(route, (_request, response) => sendDemoAsset(response, filename));
  }

  router.get('/api/playlist', (request, response) => {
    if (Object.keys(request.query).some((key) => !['archived', 'after'].includes(key))
        || (request.query.archived !== undefined && !['true', 'false'].includes(request.query.archived))
        || (request.query.after !== undefined && (typeof request.query.after !== 'string' || !/^[1-9]\d*$/.test(request.query.after)))) {
      throw new TypeError('Invalid management page query.');
    }
    response.json(store.managementList({ archived: request.query.archived === 'true', after: request.query.after === undefined ? 0 : Number(request.query.after) }));
  });
  for (const action of ['priority', 'archive', 'restore']) {
    router.post(`/api/drafts/:id/${action}`, express.json({ limit: '2kb' }), requireJson, (request, response) => {
      if (Object.keys(request.query).length) throw new TypeError('Management action query parameters are not supported.');
      requireActionFields(request.body, ['version', 'publicationVersion', 'managementVersion', ...(action === 'priority' ? ['priority'] : [])]);
      const { priority, ...expected } = request.body;
      const result = store.manage(parseId(request.params.id), action, expected, priority);
      if (!result) return response.status(404).json({ error: 'Draft not found.' });
      response.json(result);
    });
  }

  router.get('/api/drafts', (request, response) => {
    if (Object.keys(request.query).length !== 0) {
      return response.status(400).json({ error: 'List query parameters are not supported.' });
    }
    response.json({ drafts: store.list().map(view), limit: 100 });
  });
  router.get('/api/drafts/:id', (request, response) => {
    const draft = store.get(parseId(request.params.id));
    if (!draft) return response.status(404).json({ error: 'Draft not found.' });
    response.json(view(draft));
  });
  router.get('/api/drafts/:id/publication', (request, response) => {
    const state = store.publicationStatus(parseId(request.params.id));
    if (!state) return response.status(404).json({ error: 'Draft not found.' });
    response.json(state);
  });
  router.post('/api/drafts/:id/publish', express.json({ limit: '2kb' }), requireJson, (request, response) => {
    requireActionFields(request.body, ['version', 'publicationVersion']);
    const state = store.publish(parseId(request.params.id), request.body.version, request.body.publicationVersion,
      ['2', '3', '4'].includes(request.get('x-publication-review-version')) ? Number(request.get('x-publication-review-version')) : 1);
    if (!state) return response.status(404).json({ error: 'Draft not found.' });
    response.json(state);
  });
  router.post('/api/drafts/:id/withdraw', express.json({ limit: '2kb' }), requireJson, (request, response) => {
    requireActionFields(request.body, ['publicationVersion']);
    const state = store.withdraw(parseId(request.params.id), request.body.publicationVersion);
    if (!state) return response.status(404).json({ error: 'Draft not found.' });
    response.json(state);
  });
  router.post('/api/drafts', express.json({ limit: '16kb' }), requireJson, (request, response) => {
    const draft = store.create(request.body);
    response.status(201).location(`/staff/api/drafts/${draft.id}`).json(view(draft));
  });
  router.put('/api/drafts/:id', express.json({ limit: '16kb' }), requireJson, (request, response) => {
    const { version, ...input } = request.body;
    const draft = store.update(parseId(request.params.id), input, version);
    if (!draft) return response.status(404).json({ error: 'Draft not found.' });
    response.json(view(draft));
  });

  router.use((error, _request, response, _next) => {
    if (error instanceof DraftConflictError || error instanceof PublicationConflictError) {
      return response.status(409).json({ error: error.message });
    }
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
