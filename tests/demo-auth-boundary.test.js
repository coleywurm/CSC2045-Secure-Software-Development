import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { permitsDemoRequest } from '../src/auth/demo-auth.js';

const config = { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' };
const request = { peer: '127.0.0.1', host: config.host, origin: config.origin };

for (const peer of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) {
  test(`demo boundary permits loopback peer ${peer}`, () => {
    assert.equal(permitsDemoRequest({ ...request, peer }, config), true);
  });
}
for (const peer of ['192.0.2.123', '172.18.0.1', '0.0.0.0', undefined]) {
  test(`demo boundary denies non-loopback or missing peer ${peer}`, () => {
    assert.equal(permitsDemoRequest({ ...request, peer }, config), false);
  });
}

test('matching peer alone cannot bypass exact host and origin boundaries', () => {
  assert.equal(permitsDemoRequest({ ...request, host: 'evil.example' }, config), false);
  assert.equal(permitsDemoRequest({ ...request, origin: 'null' }, config), false);
  assert.equal(permitsDemoRequest({ ...request, fetchSite: 'cross-site' }, config), false);
  assert.equal(permitsDemoRequest({ ...request, origin: undefined }, config), true); // GET only; POST also needs CSRF/origin.
});

test('credential helper refuses piped/noninteractive input and creates no credential file', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'pcc-credential-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const script = fileURLToPath(new URL('../scripts/create-demo-credentials.js', import.meta.url));
  const result = spawnSync(process.execPath, [script], {
    cwd: directory, input: 'Not a real credential!', encoding: 'utf8', timeout: 5000,
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /local terminal/);
  assert.equal(existsSync(join(directory, '.env.demo')), false);
});

test('server fails closed before listening when demo auth would bind all interfaces', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'pcc-config-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const script = fileURLToPath(new URL('../src/server.js', import.meta.url));
  const result = spawnSync(process.execPath, [script], {
    cwd: directory, encoding: 'utf8', timeout: 5000,
    env: { PATH: process.env.PATH, HOST: '0.0.0.0', PORT: '0', DEMO_AUTH_ENABLED: '1' },
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Configuration rejected.*loopback/);
  assert.doesNotMatch(result.stdout, /Listening/);
});
