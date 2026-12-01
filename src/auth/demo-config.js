import { URL } from 'node:url';
import { validatePasswordHash } from './password.js';

export function validateDemoAuthConfig(config) {
  if (!config || typeof config !== 'object') throw new TypeError('Demo auth configuration is required.');
  if (typeof config.username !== 'string' || !/^[a-z][a-z0-9_-]{2,31}$/.test(config.username)) {
    throw new TypeError('Demo username must be 3–32 lowercase letters, digits, underscores or hyphens.');
  }
  validatePasswordHash(config.passwordHash);
  if (typeof config.sessionSecret !== 'string' || !/^[a-f0-9]{64}$/.test(config.sessionSecret)) {
    throw new TypeError('Demo session secret must be a private random 32-byte hexadecimal value.');
  }
  let origin;
  try { origin = new URL(config.origin); } catch {
    throw new TypeError('An explicit loopback demo origin is required.');
  }
  if (origin.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname)
      || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash
      || config.origin !== origin.origin) {
    throw new TypeError('Demo origin must be an exact HTTP loopback origin, without a path.');
  }
  return Object.freeze({
    username: config.username, passwordHash: config.passwordHash,
    sessionSecret: config.sessionSecret, origin: origin.origin, host: origin.host,
  });
}

export function readDemoAuthConfig(env = process.env) {
  if (env.DEMO_AUTH_ENABLED === undefined || env.DEMO_AUTH_ENABLED === '0') return null;
  if (env.DEMO_AUTH_ENABLED !== '1') throw new TypeError('DEMO_AUTH_ENABLED must be 0 or 1.');
  if (!['127.0.0.1', 'localhost', '::1'].includes(env.HOST ?? '127.0.0.1')) {
    throw new TypeError('Demo authentication requires a loopback listening host.');
  }
  return validateDemoAuthConfig({
    username: env.DEMO_AUTH_USERNAME,
    passwordHash: env.DEMO_AUTH_PASSWORD_HASH,
    sessionSecret: env.DEMO_AUTH_SESSION_SECRET,
    origin: env.DEMO_AUTH_ORIGIN,
  });
}
