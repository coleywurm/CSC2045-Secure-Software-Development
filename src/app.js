import express from 'express';
import { createDemoAuth } from './auth/demo-auth.js';
import { validateDemoAuthConfig } from './auth/demo-config.js';
import { openDemoDraftStore } from './storage/demo-database.js';
import { createDraftEditorRouter } from './http/draft-editor.js';
import { sendDemoAsset } from './http/demo-assets.js';

export function createApp({ demoAuth = null, now = Date.now, draftDatabasePath = null } = {}) {
  if (draftDatabasePath !== null && demoAuth === null) {
    throw new TypeError('Draft storage requires explicitly configured demo authentication.');
  }
  const app = express();
  app.disable('x-powered-by');

  app.use((_request, response, next) => {
    response.set('X-Content-Type-Options', 'nosniff');
    response.set('Referrer-Policy', 'no-referrer');
    response.set('Cache-Control', 'no-store');
    next();
  });

  if (demoAuth !== null) {
    const config = validateDemoAuthConfig(demoAuth); // Validate before opening any database.
    const store = draftDatabasePath === null ? null : openDemoDraftStore(draftDatabasePath, { now });
    let auth;
    try {
      auth = createDemoAuth(config, { now, staffRouter: store ? createDraftEditorRouter(store) : null });
    } catch (error) {
      store?.close();
      throw error;
    }
    let closed = false;
    app.locals.closeResources = () => {
      if (closed) return;
      closed = true;
      auth.close();
      store?.close();
    };
    app.locals.closeDemoAuth = app.locals.closeResources; // Existing test/preview cleanup contract.
    app.use(auth.router);
    if (store !== null) {
      // Read-only, anonymous, snapshot-only projection. Never serialize a staff view.
      app.get('/api/display-feed', (request, response) => {
        if (Object.keys(request.query).length !== 0) {
          return response.status(400).json({ error: 'Display feed query parameters are not supported.' });
        }
        try {
          response.json(store.displayEnvelope());
        } catch {
          response.status(503).json({ error: 'Display feed unavailable.' });
        }
      });
    }
  }

  // Public fixed assets contain no account data and do not initialize sessions.
  for (const [route, filename] of [
    ['/theme.css', 'theme.css'],
    ['/display', 'display.html'],
    ['/display-assets/display.css', 'display.css'],
    ['/display-assets/display.js', 'display.js'],
    ['/display-assets/display-feed-model.js', 'display-feed-model.js'],
    ['/display-assets/announcement-playlist.js', 'announcement-playlist.js'],
    ['/display-assets/countdown.js', 'countdown.js'],
    ['/display-assets/content-pages.js', 'content-pages.js'],
    ['/display-assets/panthers-logo.png', 'assets/panthers-logo.png'],
    ['/display-assets/information-data.js', 'information-data.js'],
    ['/display-assets/information-view.js', 'information-view.js'],
  ]) {
    app.get(route, (_request, response) => sendDemoAsset(response, filename));
  }

  app.get('/', (_request, response) => {
    response.type('text/plain').send(
      'PCC E-Sports Digital Signage\nPublished announcement rotation: /display. Other content templates remain in development.\n',
    );
  });

  // Process liveness only: this does not check a database or deployment readiness.
  app.get('/health/live', (_request, response) => {
    response.json({ status: 'ok', service: 'pcc-esports-signage' });
  });

  app.use((_request, response) => {
    response.status(404).json({ error: 'Not found' });
  });

  return app;
}
