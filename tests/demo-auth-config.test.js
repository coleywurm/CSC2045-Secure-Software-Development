import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword, validatePasswordHash } from '../src/auth/password.js';
import { readDemoAuthConfig, validateDemoAuthConfig } from '../src/auth/demo-config.js';

// Synthetic test fixtures only; never deploy these values as credentials.
const encoded = `scrypt$32768$8$3$${'a'.repeat(32)}$${'b'.repeat(64)}`;
const config = {
  username: 'demo-publisher', passwordHash: encoded,
  sessionSecret: 'c'.repeat(64), origin: 'http://127.0.0.1:3000',
};
const env = {
  HOST: '127.0.0.1', DEMO_AUTH_ENABLED: '1', DEMO_AUTH_USERNAME: config.username,
  DEMO_AUTH_PASSWORD_HASH: encoded, DEMO_AUTH_SESSION_SECRET: config.sessionSecret,
  DEMO_AUTH_ORIGIN: config.origin,
};

test('authentication is disabled unless explicitly enabled', () => {
  assert.equal(readDemoAuthConfig({}), null);
  assert.equal(readDemoAuthConfig({ DEMO_AUTH_ENABLED: '0' }), null);
});

test('explicit complete loopback configuration is accepted and frozen', () => {
  const result = readDemoAuthConfig(env);
  assert.equal(result.host, '127.0.0.1:3000');
  assert.equal(result.username, config.username);
  assert.equal(Object.isFrozen(result), true);
});

for (const field of ['DEMO_AUTH_USERNAME', 'DEMO_AUTH_PASSWORD_HASH', 'DEMO_AUTH_SESSION_SECRET', 'DEMO_AUTH_ORIGIN']) {
  test(`missing ${field} fails closed`, () => {
    const input = { ...env };
    delete input[field];
    assert.throws(() => readDemoAuthConfig(input), TypeError);
  });
}

for (const value of ['true', '', 'yes']) {
  test(`ambiguous enabled flag ${JSON.stringify(value)} is rejected`, () => {
    assert.throws(() => readDemoAuthConfig({ ...env, DEMO_AUTH_ENABLED: value }), TypeError);
  });
}

for (const host of ['0.0.0.0', '::', 'campus.example']) {
  test(`enabled demo cannot listen on ${host}`, () => {
    assert.throws(() => readDemoAuthConfig({ ...env, HOST: host }), TypeError);
  });
}

for (const origin of [
  'http://campus.example:3000', 'https://127.0.0.1:3000', 'http://127.0.0.1:3000/',
  'http://127.0.0.1:3000/path', 'http://127.0.0.1:3000?x=1',
  'http://127.0.0.1:3000#fragment', 'http://user:password@127.0.0.1:3000', 'null',
]) {
  test(`rejects non-exact or non-loopback demo origin ${origin}`, () => {
    assert.throws(() => validateDemoAuthConfig({ ...config, origin }), TypeError);
  });
}

for (const [label, patch] of [
  ['short username', { username: 'ab' }], ['username injection', { username: '<script>' }],
  ['plaintext password', { passwordHash: 'not-a-hash' }],
  ['short secret', { sessionSecret: 'short' }], ['nonhex secret', { sessionSecret: 'z'.repeat(64) }],
]) {
  test(`rejects ${label}`, () => {
    assert.throws(() => validateDemoAuthConfig({ ...config, ...patch }), TypeError);
  });
}

test('password verification accepts only a matching password and uses random salts', async () => {
  const password = 'Synthetic test password only!';
  const first = await hashPassword(password);
  const second = await hashPassword(password);
  assert.notEqual(first, second);
  assert.equal(await verifyPassword(password, first), true);
  assert.equal(await verifyPassword('Wrong synthetic password!', first), false);
  assert.equal(await verifyPassword('', first), false);
  assert.equal(await verifyPassword('x'.repeat(129), first), false);
});

for (const [label, password] of [['short', 'short'], ['long', 'x'.repeat(129)], ['nontext', null]]) {
  test(`credential helper refuses a ${label} password`, async () => {
    await assert.rejects(hashPassword(password), TypeError);
  });
}

for (const value of [null, '', 'scrypt$999999999$8$3$aaaa$bbbb', `${encoded}extra`]) {
  test('unsupported hash encoding/parameters are rejected before password work', () => {
    assert.throws(() => validatePasswordHash(value), TypeError);
  });
}
