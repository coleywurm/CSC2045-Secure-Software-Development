import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/auth/password.js';
import { DEMO_SESSION_MS } from '../src/auth/demo-auth.js';

const username = 'demo-publisher';
const password = 'Synthetic editor API password only!';
const passwordHash = await hashPassword(password);
const input = { title: 'Private synthetic draft', body: 'Not published.', startsAt: null, endsAt: null };

async function fixture(t, editing = true) {
  const directory = mkdtempSync(join(tmpdir(), 'pcc-editor-api-'));
  const filename = join(directory, 'test.sqlite');
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  let clock = Date.now();
  const makeApp = () => createApp({
    demoAuth: { username, passwordHash, sessionSecret: 'e'.repeat(64), origin },
    draftDatabasePath: editing ? filename : null, now: () => clock,
  });
  let app = makeApp();
  server.on('request', (request, response) => app(request, response));
  t.after(async () => {
    app.locals.closeResources();
    await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
    rmSync(directory, { recursive: true, force: true });
  });
  const client = () => ({
    cookie: '', token: null,
    request(path, { method = 'GET', data, rawBody, csrf = true, includeOrigin = true, headers = {} } = {}) {
      return new Promise((resolve, reject) => {
        const request = httpRequest(`${origin}${path}`, {
          method,
          headers: {
            ...(this.cookie ? { cookie: this.cookie } : {}),
            ...(includeOrigin ? { origin } : {}),
            ...(data !== undefined ? { 'content-type': 'application/json' } : {}),
            ...(csrf && this.token ? { 'x-csrf-token': this.token } : {}), ...headers,
          },
        }, (response) => {
          for (const value of response.headers['set-cookie'] ?? []) this.cookie = value.split(';')[0];
          let text = '';
          response.setEncoding('utf8');
          response.on('data', (chunk) => { text += chunk; });
          response.on('end', () => resolve({
            status: response.statusCode, headers: response.headers, text,
            data: response.headers['content-type']?.includes('application/json') && text ? JSON.parse(text) : null,
          }));
          response.on('error', reject);
        });
        request.setTimeout(10_000, () => request.destroy(new Error('Test request timed out.')));
        request.on('error', reject);
        request.end(rawBody ?? (data === undefined ? undefined : JSON.stringify(data)));
      });
    },
    async login() {
      this.token = (await this.request('/auth/csrf')).data.csrfToken;
      const result = await this.request('/auth/login', { method: 'POST', data: { username, password } });
      assert.equal(result.status, 200);
      this.token = result.data.csrfToken;
    },
  });
  return { client, filename, advance: (ms) => { clock += ms; }, restart: () => {
    app.locals.closeResources(); app = makeApp();
  } };
}

test('actual draft reads/writes/assets reject anonymous callers and no public draft endpoint exists', async (t) => {
  const f = await fixture(t);
  const c = f.client();
  for (const [path, method] of [
    ['/staff/api/drafts', 'GET'], ['/staff/api/drafts', 'POST'],
    ['/staff/api/drafts/1', 'PUT'], ['/staff/drafts.js', 'GET'],
  ]) assert.equal((await c.request(path, { method, data: method === 'GET' ? undefined : input })).status, 401);
  assert.equal((await c.request('/staff/drafts', { headers: { accept: 'text/html' } })).status, 303);
  for (const path of ['/api/drafts', '/drafts', '/display/feed']) {
    assert.equal((await c.request(path)).status, 404);
  }
  await c.login();
  assert.deepEqual((await c.request('/staff/api/drafts')).data.drafts, []);
});

test('publisher can create/read/list a draft without changing public content or exposing secrets', async (t) => {
  const f = await fixture(t);
  const c = f.client();
  const before = (await c.request('/')).text;
  await c.login();
  assert.equal((await c.request('/auth/session')).data.draftEditingEnabled, true);
  const result = await c.request('/staff/api/drafts', { method: 'POST', data: input });
  assert.equal(result.status, 201);
  assert.equal(result.data.version, 1);
  assert.equal(result.data.title, input.title);
  assert.equal(result.headers.location, `/staff/api/drafts/${result.data.id}`);
  assert.equal(Object.hasOwn(result.data, 'published'), false);
  assert.equal(result.text.includes(f.filename), false);
  assert.equal(result.text.includes(passwordHash), false);
  assert.deepEqual((await c.request('/staff/api/drafts/1')).data, result.data);
  const list = (await c.request('/staff/api/drafts')).data;
  assert.equal(list.limit, 100);
  assert.deepEqual(list.drafts, [result.data]);
  assert.equal((await c.request('/')).text, before);
  assert.equal((await c.request('/api/drafts')).status, 404);
});

test('publisher can edit with the loaded version but stale edit is rejected without data loss', async (t) => {
  const c = (await fixture(t)).client();
  await c.login();
  await c.request('/staff/api/drafts', { method: 'POST', data: input });
  const first = await c.request('/staff/api/drafts/1', { method: 'PUT', data: { ...input, title: 'New edit', version: 1 } });
  assert.equal(first.status, 200);
  assert.equal(first.data.version, 2);
  const stale = await c.request('/staff/api/drafts/1', { method: 'PUT', data: { ...input, title: 'Stale edit', version: 1 } });
  assert.equal(stale.status, 409);
  assert.equal((await c.request('/staff/api/drafts/1')).data.title, 'New edit');
  assert.equal((await c.request('/staff/api/drafts/1', { method: 'PUT', data: input })).status, 400);
});

test('save/edit survive a fresh app instance while its old login session does not', async (t) => {
  const f = await fixture(t);
  const c = f.client();
  await c.login();
  await c.request('/staff/api/drafts', { method: 'POST', data: input });
  const saved = (await c.request('/staff/api/drafts/1', { method: 'PUT', data: { ...input, body: 'Persisted edit.', version: 1 } })).data;
  f.restart();
  assert.equal((await c.request('/staff/api/drafts')).status, 401);
  await c.login();
  assert.deepEqual((await c.request('/staff/api/drafts/1')).data, saved);
});

test('create and update both require correct session-bound CSRF and exact Origin', async (t) => {
  const f = await fixture(t);
  const c = f.client();
  await c.login();
  await c.request('/staff/api/drafts', { method: 'POST', data: input });
  const other = f.client();
  await other.login();
  for (const [path, method, data] of [
    ['/staff/api/drafts', 'POST', input], ['/staff/api/drafts/1', 'PUT', { ...input, version: 1 }],
  ]) {
    for (const options of [
      { csrf: false }, { headers: { 'x-csrf-token': 'a'.repeat(64) } },
      { headers: { 'x-csrf-token': other.token } }, { includeOrigin: false },
      { headers: { origin: 'http://evil.example' } },
    ]) assert.equal((await c.request(path, { method, data, ...options })).status, 403);
  }
  const list = (await c.request('/staff/api/drafts')).data.drafts;
  assert.equal(list.length, 1);
  assert.equal(list[0].version, 1);
});

for (const [label, patch] of [
  ['empty title', { title: '' }], ['long title', { title: 'x'.repeat(121) }],
  ['long body', { body: 'x'.repeat(2001) }], ['nontext body', { body: {} }],
  ['invalid start', { startsAt: 'tomorrow' }], ['reversed schedule', { startsAt: 200, endsAt: 100 }],
  ['publish flag', { published: true }], ['caller ID', { id: 99 }], ['caller timestamp', { createdAt: 1 }],
]) {
  test(`API rejects ${label} without creating a row`, async (t) => {
    const c = (await fixture(t)).client();
    await c.login();
    assert.equal((await c.request('/staff/api/drafts', { method: 'POST', data: { ...input, ...patch } })).status, 400);
    assert.equal((await c.request('/staff/api/drafts')).data.drafts.length, 0);
  });
}

test('invalid edit leaves the previous title/body/version intact', async (t) => {
  const c = (await fixture(t)).client();
  await c.login();
  const saved = (await c.request('/staff/api/drafts', { method: 'POST', data: input })).data;
  const result = await c.request('/staff/api/drafts/1', { method: 'PUT', data: { ...input, title: '', version: 1 } });
  assert.equal(result.status, 400);
  assert.deepEqual((await c.request('/staff/api/drafts/1')).data, saved);
});

test('malformed/non-JSON/oversized bodies return safe errors without rows', async (t) => {
  const c = (await fixture(t)).client();
  await c.login();
  for (const [rawBody, type, expected] of [
    ['{"title":', 'application/json', 400], ['title=demo', 'text/plain', 400],
    [JSON.stringify({ ...input, body: 'x'.repeat(17000) }), 'application/json', 413],
  ]) {
    const response = await c.request('/staff/api/drafts', { method: 'POST', rawBody, headers: { 'content-type': type } });
    assert.equal(response.status, expected);
    assert.doesNotMatch(response.text, /SyntaxError|stack|SELECT|<html>/);
  }
  assert.equal((await c.request('/staff/api/drafts')).data.drafts.length, 0);
});

test('invalid IDs, unsupported list parameters and absent records are handled without SQL interpolation', async (t) => {
  const c = (await fixture(t)).client();
  await c.login();
  for (const id of ['0', '-1', '1.5', '1 OR 1=1', '9007199254740992']) {
    assert.equal((await c.request(`/staff/api/drafts/${encodeURIComponent(id)}`)).status, 400);
  }
  assert.equal((await c.request('/staff/api/drafts/999')).status, 404);
  assert.equal((await c.request('/staff/api/drafts/999', { method: 'PUT', data: { ...input, version: 1 } })).status, 404);
  assert.equal((await c.request('/staff/api/drafts?limit=100000')).status, 400);
});

test('expired login cannot create or edit actual draft records', async (t) => {
  const f = await fixture(t);
  const c = f.client();
  await c.login();
  await c.request('/staff/api/drafts', { method: 'POST', data: input });
  f.advance(DEMO_SESSION_MS);
  assert.equal((await c.request('/staff/api/drafts/1', { method: 'PUT', data: { ...input, title: 'Unauthorized', version: 1 } })).status, 401);
  assert.equal((await c.request('/staff/api/drafts', { method: 'POST', data: input })).status, 401);
  await c.login();
  const list = (await c.request('/staff/api/drafts')).data.drafts;
  assert.equal(list.length, 1);
  assert.equal(list[0].title, input.title);
});

test('without explicit storage the editor is not exposed and no database is created', async (t) => {
  const f = await fixture(t, false);
  const c = f.client();
  await c.login();
  assert.equal((await c.request('/auth/session')).data.draftEditingEnabled, false);
  assert.equal((await c.request('/staff/drafts')).status, 404);
  assert.equal((await c.request('/staff/api/drafts')).status, 404);
  assert.equal((await c.request('/staff/api/drafts', { method: 'POST', data: input })).status, 404);
  assert.equal(existsSync(f.filename), false);
});

test('editor page/assets use restrictive headers and still reject a hostile Host', async (t) => {
  const c = (await fixture(t)).client();
  await c.login();
  for (const path of ['/staff/drafts', '/staff/drafts.js', '/staff/drafts.css']) {
    const response = await c.request(path);
    assert.equal(response.status, 200);
    assert.match(response.headers['content-security-policy'], /frame-ancestors 'none'/);
    assert.equal(response.headers['cache-control'], 'no-store');
    assert.equal((await c.request(path, { headers: { host: 'evil.example' } })).status, 403);
  }
});
