import express from 'express';
import session from 'express-session';
import createMemoryStore from 'memorystore';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { sendDemoAsset } from '../http/demo-assets.js';
import { validateDemoAuthConfig } from './demo-config.js';
import { verifyPassword } from './password.js';

export const DEMO_SESSION_MS = 15 * 60 * 1000;
export const LOGIN_WINDOW_MS = 5 * 60 * 1000;
const COOKIE_NAME = 'pcc.demo.sid';
const COOKIE_OPTIONS = Object.freeze({ path: '/', httpOnly: true, sameSite: 'strict', secure: false });
const MemoryStore = createMemoryStore(session);

export function permitsDemoRequest({ peer, host, origin, fetchSite }, config) {
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(peer)
    && host === config.host
    && (origin === undefined || origin === config.origin)
    && fetchSite !== 'cross-site';
}

function sessionAction(request, method) {
  return new Promise((resolve, reject) => {
    request.session[method]((error) => error ? reject(error) : resolve());
  });
}

function validToken(supplied, expected) {
  if (typeof supplied !== 'string' || typeof expected !== 'string'
      || !/^[a-f0-9]{64}$/.test(supplied) || !/^[a-f0-9]{64}$/.test(expected)) return false;
  return timingSafeEqual(Buffer.from(supplied, 'hex'), Buffer.from(expected, 'hex'));
}

export function createDemoAuth(configuration, { now = Date.now, staffRouter = null } = {}) {
  const config = validateDemoAuthConfig(configuration);
  if (staffRouter !== null && typeof staffRouter !== 'function') throw new TypeError('Invalid staff router.');
  const store = new MemoryStore({ max: 100, checkPeriod: 60_000, ttl: DEMO_SESSION_MS });
  const router = express.Router();
  let attempts = [];
  let verifying = false;

  // Leave the read-only foundation/liveness endpoints session-free.
  router.use((request, _response, next) => {
    if (!/^\/(auth|staff)(\/|$)/i.test(request.path)) return next('router');
    next();
  });

  // Plain HTTP is allowed ONLY for loopback/SSH-tunnel demo access. No proxy trust.
  router.use((request, response, next) => {
    if (!permitsDemoRequest({
      peer: request.socket.remoteAddress, host: request.get('host'),
      origin: request.get('origin'), fetchSite: request.get('sec-fetch-site'),
    }, config)) {
      return response.status(403).json({ error: 'Restricted demo access only.' });
    }
    next();
  });

  router.use(session({
    name: COOKIE_NAME, secret: config.sessionSecret, store,
    resave: false, saveUninitialized: false, rolling: false, proxy: false,
    cookie: { ...COOKIE_OPTIONS, maxAge: DEMO_SESSION_MS },
  }));

  const loginRequired = (request, response) => {
    const path = request.originalUrl.split('?')[0];
    if (request.method === 'GET' && /^\/staff\/drafts\/?$/i.test(path)
        && request.get('accept')?.includes('text/html')) {
      return response.redirect(303, '/auth/sign-in');
    }
    return response.status(401).json({ error: 'Staff login required.' });
  };
  const requirePublisher = async (request, response, next) => {
    const auth = request.session.auth;
    if (!auth) return loginRequired(request, response);
    const current = now();
    if (!Number.isSafeInteger(current) || !Number.isSafeInteger(auth.expiresAt)
        || current >= auth.expiresAt) {
      await sessionAction(request, 'destroy');
      response.clearCookie(COOKIE_NAME, COOKIE_OPTIONS);
      return loginRequired(request, response);
    }
    if (auth.role !== 'publisher' || auth.username !== config.username) {
      return response.status(403).json({ error: 'Publisher authorization required.' });
    }
    next();
  };

  const requireCsrf = (request, response, next) => {
    if (request.get('origin') !== config.origin
        || !validToken(request.get('x-csrf-token'), request.session.csrfToken)) {
      return response.status(403).json({ error: 'Request verification failed.' });
    }
    next();
  };

  for (const [route, filename] of [
    ['/auth/sign-in', 'sign-in.html'],
    ['/auth/sign-in.js', 'sign-in.js'],
    ['/auth/sign-in.css', 'sign-in.css'],
  ]) {
    router.get(route, (_request, response) => sendDemoAsset(response, filename));
  }

  router.get('/auth/csrf', (request, response) => {
    request.session.csrfToken ??= randomBytes(32).toString('hex');
    response.json({ csrfToken: request.session.csrfToken });
  });

  router.post('/auth/login', requireCsrf, express.json({ limit: '4kb' }), async (request, response) => {
    const body = request.body;
    if (!request.is('application/json') || !body || typeof body !== 'object' || Array.isArray(body)
        || Object.keys(body).some((key) => !['username', 'password'].includes(key))
        || typeof body.username !== 'string' || body.username.length > 32
        || typeof body.password !== 'string' || body.password.length === 0 || body.password.length > 128) {
      return response.status(400).json({ error: 'Invalid login request.' });
    }
    const current = now();
    if (!Number.isSafeInteger(current) || current < 0) throw new Error('Invalid clock.');
    attempts = attempts.filter((instant) => current - instant < LOGIN_WINDOW_MS);
    if (attempts.length >= 5 || verifying) {
      const wait = verifying ? 1 : Math.max(1, Math.ceil((LOGIN_WINDOW_MS - (current - attempts[0])) / 1000));
      response.set('Retry-After', String(wait));
      return response.status(429).json({ error: 'Too many login attempts. Try later.' });
    }
    attempts.push(current); // Router-wide: new cookies and forwarded IPs cannot reset it.
    verifying = true;
    let matched;
    try {
      // Do the same password work even when the username is unknown.
      matched = await verifyPassword(body.password, config.passwordHash);
    } finally {
      verifying = false;
    }
    if (!matched || body.username !== config.username) {
      return response.status(401).json({ error: 'Invalid username or password.' });
    }
    const authenticatedAt = now();
    if (!Number.isSafeInteger(authenticatedAt) || authenticatedAt < current) throw new Error('Invalid clock.');
    await sessionAction(request, 'regenerate'); // Destroy pre-login ID to prevent fixation.
    request.session.csrfToken = randomBytes(32).toString('hex');
    request.session.auth = {
      username: config.username, role: 'publisher', expiresAt: authenticatedAt + DEMO_SESSION_MS,
    };
    await sessionAction(request, 'save');
    response.json({ username: config.username, role: 'publisher', csrfToken: request.session.csrfToken,
      draftEditingEnabled: staffRouter !== null });
  });

  router.get('/auth/session', requirePublisher, (request, response) => {
    response.json({ username: request.session.auth.username, role: 'publisher', expiresAt: request.session.auth.expiresAt,
      draftEditingEnabled: staffRouter !== null });
  });
  router.post('/auth/logout', requirePublisher, requireCsrf, async (request, response) => {
    await sessionAction(request, 'destroy');
    response.clearCookie(COOKIE_NAME, COOKIE_OPTIONS);
    response.status(204).end();
  });

  // Every staff route, including draft writes, stays behind BOTH guards.
  router.use('/staff', requirePublisher, (request, response, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return next();
    requireCsrf(request, response, next);
  });
  router.get('/staff/status', (_request, response) => {
    response.json({ mode: 'restricted-demo', role: 'publisher' });
  });
  if (staffRouter !== null) router.use('/staff', staffRouter);

  router.use((error, _request, response, _next) => {
    const status = error.type === 'entity.too.large' ? 413
      : error.type === 'entity.parse.failed' ? 400 : 500;
    response.status(status).json({ error: status === 500 ? 'Request failed.' : 'Invalid login request.' });
  });

  return {
    router,
    close() { store.stopInterval(); store.clear(); attempts = []; },
  };
}
