import express from 'express';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');

  app.use((_request, response, next) => {
    response.set('X-Content-Type-Options', 'nosniff');
    response.set('Referrer-Policy', 'no-referrer');
    response.set('Cache-Control', 'no-store');
    next();
  });

  app.get('/', (_request, response) => {
    response.type('text/plain').send(
      'PCC E-Sports Digital Signage\nFresh application foundation. Signage features are not implemented yet.\n',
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
