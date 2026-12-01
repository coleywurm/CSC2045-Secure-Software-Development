import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/auth/password.js';

const username = 'demo-publisher';
const password = 'Synthetic publication API password only!';
const passwordHash = await hashPassword(password);
const input = { title: 'Synthetic public title', body: 'Allowed public text.', startsAt: null, endsAt: null };
async function fixture(t, configured = true) {
  const directory = mkdtempSync(join(tmpdir(), 'pcc-publication-api-'));
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  let now = 100;
  const makeApp = () => createApp({
    demoAuth: { username, passwordHash, sessionSecret: 'f'.repeat(64), origin },
    draftDatabasePath: configured ? join(directory, 'test.sqlite') : null, now: () => now,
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
    request(path, { method = 'GET', data, csrf = true, includeOrigin = true, headers = {} } = {}) {
      return new Promise((resolve, reject) => {
        const request = httpRequest(`${origin}${path}`, {
          method, headers: {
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
          response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, text, data: text ? JSON.parse(text) : null }));
          response.on('error', reject);
        });
        request.on('error', reject);
        request.setTimeout(10000, () => request.destroy(new Error('Test request timed out.')));
        request.end(data === undefined ? undefined : JSON.stringify(data));
      });
    },
    async login() {
      this.token = (await this.request('/auth/csrf')).data.csrfToken;
      const result = await this.request('/auth/login', { method: 'POST', data: { username, password } });
      assert.equal(result.status, 200);
      this.token = result.data.csrfToken;
    },
    async create(data = input) {
      const result = await this.request('/staff/api/drafts', { method: 'POST', data });
      assert.equal(result.status, 201);
      return result.data;
    },
  });
  return { client, setNow: (value) => { now = value; }, restart: () => { app.locals.closeResources(); app = makeApp(); } };
}

test('anonymous feed is empty for private drafts and does not create a session or leak metadata', async (t) => {
  const f = await fixture(t);
  const staff = f.client();
  await staff.login();
  await staff.create({ ...input, body: 'Private unsaved-publication text.' });
  const response = await f.client().request('/api/display-feed', { includeOrigin: false });
  assert.equal(response.status, 200);
  assert.deepEqual(response.data, { items: [], limit: 100, serverNow: 100 });
  assert.equal(response.headers['set-cookie'], undefined);
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.match(response.headers['content-type'], /application\/json/);
  assert.equal(response.headers['x-content-type-options'], 'nosniff');
  assert.equal(response.text.includes('Private unsaved-publication text.'), false);
});

test('publish is a protected deliberate action and the public projection excludes staff/system fields', async (t) => {
  const f = await fixture(t);
  const staff = f.client();
  await staff.login();
  const draft = await staff.create();
  const result = await staff.request(`/staff/api/drafts/${draft.id}/publish`, {
    method: 'POST', data: { version: 1, publicationVersion: 0 },
  });
  assert.equal(result.status, 200);
  assert.equal(result.data.isPublished, true);
  const feed = await f.client().request('/api/display-feed', { includeOrigin: false });
  const [item] = feed.data.items;
  assert.deepEqual(Object.keys(item).sort(), ['body', 'endsAt', 'id', 'startsAt', 'title']);
  assert.deepEqual(item, { id: result.data.publicId, ...input });
  assert.notEqual(item.id, String(draft.id));
  for (const field of ['publicationVersion', 'sourceVersion', 'createdAt', 'updatedAt', 'username', 'passwordHash', 'csrfToken']) {
    assert.equal(Object.hasOwn(item, field), false);
  }
  assert.equal(feed.headers['set-cookie'], undefined);
  assert.equal((await staff.request(`/staff/api/drafts/${draft.id}`)).data.version, 1);
});

test('saving edited text and schedules never updates a public snapshot until republished', async (t) => {
  const f = await fixture(t);
  const staff = f.client();
  await staff.login();
  await staff.create();
  await staff.request('/staff/api/drafts/1/publish', { method: 'POST', data: { version: 1, publicationVersion: 0 } });
  const before = (await f.client().request('/api/display-feed')).data;
  await staff.request('/staff/api/drafts/1', {
    method: 'PUT', data: { ...input, body: 'PRIVATE new body.', startsAt: 1000, version: 1 },
  });
  assert.deepEqual((await f.client().request('/api/display-feed')).data, before);
  const state = (await staff.request('/staff/api/drafts/1/publication')).data;
  assert.equal(state.sourceVersion, 1);
  assert.equal(state.publicationVersion, 1);
  assert.equal((await staff.request('/staff/api/drafts/1/publish', {
    method: 'POST', data: { version: 2, publicationVersion: 1 },
  })).status, 200);
  assert.equal((await f.client().request('/api/display-feed')).data.items.length, 0);
  f.setNow(1000);
  assert.equal((await f.client().request('/api/display-feed')).data.items[0].body, 'PRIVATE new body.');
});

test('anonymous publication metadata/actions are rejected even with well-formed bodies', async (t) => {
  const f = await fixture(t);
  const staff = f.client();
  await staff.login();
  await staff.create();
  const anonymous = f.client();
  anonymous.token = (await anonymous.request('/auth/csrf')).data.csrfToken;
  for (const [path, method, data] of [
    ['/staff/api/drafts/1/publication', 'GET', undefined],
    ['/staff/api/drafts/1/publish', 'POST', { version: 1, publicationVersion: 0 }],
    ['/staff/api/drafts/1/withdraw', 'POST', { publicationVersion: 1 }],
  ]) assert.equal((await anonymous.request(path, { method, data })).status, 401);
  assert.equal((await f.client().request('/api/display-feed')).data.items.length, 0);
});

test('both actions enforce CSRF and exact Origin without changing publication state', async (t) => {
  const f = await fixture(t);
  const staff = f.client();
  await staff.login();
  await staff.create();
  for (const options of [
    { csrf: false }, { headers: { 'x-csrf-token': 'a'.repeat(64) } },
    { includeOrigin: false }, { headers: { origin: 'http://evil.example' } },
  ]) {
    assert.equal((await staff.request('/staff/api/drafts/1/publish', {
      method: 'POST', data: { version: 1, publicationVersion: 0 }, ...options,
    })).status, 403);
  }
  await staff.request('/staff/api/drafts/1/publish', { method: 'POST', data: { version: 1, publicationVersion: 0 } });
  for (const options of [
    { csrf: false }, { headers: { 'x-csrf-token': 'b'.repeat(64) } },
    { includeOrigin: false }, { headers: { origin: 'http://evil.example' } },
  ]) {
    assert.equal((await staff.request('/staff/api/drafts/1/withdraw', {
      method: 'POST', data: { publicationVersion: 1 }, ...options,
    })).status, 403);
  }
  assert.equal((await f.client().request('/api/display-feed')).data.items.length, 1);
  assert.equal((await staff.request('/staff/api/drafts/1/publication')).data.publicationVersion, 1);
});

for (const [label, data] of [
  ['missing version', { publicationVersion: 0 }], ['missing publication version', { version: 1 }],
  ['forged text', { version: 1, publicationVersion: 0, body: 'Not the stored draft.' }],
  ['caller role', { version: 1, publicationVersion: 0, role: 'publisher' }],
  ['text version', { version: '1', publicationVersion: 0 }],
  ['invalid publication version', { version: 1, publicationVersion: -1 }],
]) {
  test(`publish rejects ${label}, not caller-chosen snapshot content`, async (t) => {
    const f = await fixture(t);
    const staff = f.client();
    await staff.login(); await staff.create();
    assert.equal((await staff.request('/staff/api/drafts/1/publish', { method: 'POST', data })).status, 400);
    assert.equal((await f.client().request('/api/display-feed')).data.items.length, 0);
  });
}

test('stale draft or publication actions conflict rather than leaking unreviewed changes', async (t) => {
  const f = await fixture(t);
  const staff = f.client();
  await staff.login(); await staff.create();
  await staff.request('/staff/api/drafts/1', { method: 'PUT', data: { ...input, body: 'New saved body.', version: 1 } });
  assert.equal((await staff.request('/staff/api/drafts/1/publish', { method: 'POST', data: { version: 1, publicationVersion: 0 } })).status, 409);
  assert.equal((await f.client().request('/api/display-feed')).data.items.length, 0);
  await staff.request('/staff/api/drafts/1/publish', { method: 'POST', data: { version: 2, publicationVersion: 0 } });
  await staff.request('/staff/api/drafts/1/publish', { method: 'POST', data: { version: 2, publicationVersion: 1 } });
  assert.equal((await staff.request('/staff/api/drafts/1/withdraw', { method: 'POST', data: { publicationVersion: 1 } })).status, 409);
  assert.equal((await f.client().request('/api/display-feed')).data.items[0].body, 'New saved body.');
});

test('withdrawal removes the anonymous copy immediately without deleting the private draft', async (t) => {
  const f = await fixture(t);
  const staff = f.client();
  await staff.login(); await staff.create();
  await staff.request('/staff/api/drafts/1/publish', { method: 'POST', data: { version: 1, publicationVersion: 0 } });
  const result = await staff.request('/staff/api/drafts/1/withdraw', { method: 'POST', data: { publicationVersion: 1 } });
  assert.equal(result.status, 200);
  assert.equal(result.data.isPublished, false);
  assert.equal(result.data.publicationVersion, 2);
  assert.equal((await f.client().request('/api/display-feed')).data.items.length, 0);
  assert.equal((await staff.request('/staff/api/drafts/1')).data.body, input.body);
  assert.equal((await staff.request('/staff/api/drafts/1')).data.version, 1);
});

test('publication and withdrawal survive app restart without restoring staff login', async (t) => {
  const f = await fixture(t);
  const staff = f.client();
  await staff.login(); await staff.create();
  await staff.request('/staff/api/drafts/1/publish', { method: 'POST', data: { version: 1, publicationVersion: 0 } });
  const before = (await f.client().request('/api/display-feed')).data;
  f.restart();
  assert.deepEqual((await f.client().request('/api/display-feed')).data, before);
  assert.equal((await staff.request('/staff/api/drafts/1/publication')).status, 401);
  await staff.login();
  await staff.request('/staff/api/drafts/1/withdraw', { method: 'POST', data: { publicationVersion: 1 } });
  f.restart();
  assert.equal((await f.client().request('/api/display-feed')).data.items.length, 0);
});

test('eligibility is controlled by server clock and feed is read-only without preview/query bypasses', async (t) => {
  const f = await fixture(t);
  const staff = f.client();
  await staff.login(); await staff.create({ ...input, startsAt: 200, endsAt: 300 });
  await staff.request('/staff/api/drafts/1/publish', { method: 'POST', data: { version: 1, publicationVersion: 0 } });
  const anonymous = f.client();
  assert.equal((await anonymous.request('/api/display-feed')).data.items.length, 0);
  for (const query of ['now=99999999', 'drafts=true', 'preview=1']) {
    assert.equal((await anonymous.request(`/api/display-feed?${query}`)).status, 400);
  }
  assert.equal((await anonymous.request('/api/display-feed', { method: 'POST', data: {} })).status, 404);
  f.setNow(200); assert.equal((await anonymous.request('/api/display-feed')).data.items.length, 1);
  f.setNow(300); assert.equal((await anonymous.request('/api/display-feed')).data.items.length, 0);
});

test('unavailable feed clock fails closed with a generic response, not private fields', async (t) => {
  const f = await fixture(t);
  const staff = f.client();
  await staff.login(); await staff.create();
  await staff.request('/staff/api/drafts/1/publish', { method: 'POST', data: { version: 1, publicationVersion: 0 } });
  f.setNow(NaN);
  const response = await f.client().request('/api/display-feed');
  assert.equal(response.status, 503);
  assert.deepEqual(response.data, { error: 'Display feed unavailable.' });
  assert.equal(response.text.includes(input.body), false);
});

test('withdraw rejects unknown fields and invalid versions without removing the public copy', async (t) => {
  const f = await fixture(t);
  const staff = f.client();
  await staff.login(); await staff.create();
  await staff.request('/staff/api/drafts/1/publish', { method: 'POST', data: { version: 1, publicationVersion: 0 } });
  for (const data of [{}, { publicationVersion: 0 }, { publicationVersion: '1' }, { publicationVersion: 1, version: 1 }]) {
    assert.equal((await staff.request('/staff/api/drafts/1/withdraw', { method: 'POST', data })).status, 400);
  }
  assert.equal((await f.client().request('/api/display-feed')).data.items.length, 1);
  assert.equal((await staff.request('/staff/api/drafts/1/publication')).data.publicationVersion, 1);
});

test('missing IDs and oversized or nonobject action bodies do not change snapshot state', async (t) => {
  const f = await fixture(t);
  const staff = f.client();
  await staff.login(); await staff.create();
  assert.equal((await staff.request('/staff/api/drafts/999/publication')).status, 404);
  assert.equal((await staff.request('/staff/api/drafts/999/publish', { method: 'POST', data: { version: 1, publicationVersion: 0 } })).status, 404);
  assert.equal((await staff.request('/staff/api/drafts/999/withdraw', { method: 'POST', data: { publicationVersion: 1 } })).status, 404);
  assert.equal((await staff.request('/staff/api/drafts/0/publication')).status, 400);
  assert.equal((await staff.request('/staff/api/drafts/1/publish', { method: 'POST', data: [] })).status, 400);
  assert.equal((await staff.request('/staff/api/drafts/1/publish', { method: 'POST', data: { version: 1, publicationVersion: 0, text: 'x'.repeat(3000) } })).status, 413);
  assert.equal((await staff.request('/staff/api/drafts/1/publication')).data.publicationVersion, 0);
  assert.equal((await f.client().request('/api/display-feed')).data.items.length, 0);
});

test('feed stays absent when no explicit runtime storage is configured', async (t) => {
  const f = await fixture(t, false);
  assert.equal((await f.client().request('/api/display-feed')).status, 404);
});

const countdownInput = { ...input, contentType: 'countdown', targetAt: 2000 };
const countdownHeaders = { 'x-publication-review-version': '2' };
test('countdown writes require publisher and CSRF; feed publishes only saved countdown fields', async (t) => {
  const f = await fixture(t); const staff = f.client();
  assert.equal((await f.client().request('/staff/api/drafts', { method: 'POST', data: countdownInput })).status, 401);
  await staff.login();
  assert.equal((await staff.request('/staff/api/drafts', { method: 'POST', data: countdownInput, csrf: false })).status, 403);
  const draft = await staff.create(countdownInput);
  assert.equal((await f.client().request('/api/display-feed')).data.items.length, 0);
  assert.equal((await staff.request(`/staff/api/drafts/${draft.id}/publish`, { method: 'POST', headers: countdownHeaders, data: { version: 1, publicationVersion: 0 } })).status, 200);
  const result = await f.client().request('/api/display-feed');
  assert.equal(result.data.serverNow, 100); assert.equal(result.headers['set-cookie'], undefined);
  assert.equal(result.data.items[0].targetAt, 2000);
  assert.deepEqual(Object.keys(result.data.items[0]).sort(), ['body', 'contentType', 'endsAt', 'id', 'startsAt', 'targetAt', 'title']);
});
test('API target edits and stale/forged publish requests cannot alter the reviewed public target', async (t) => {
  const f = await fixture(t); const staff = f.client(); await staff.login(); const draft = await staff.create(countdownInput);
  const publish = (data) => staff.request(`/staff/api/drafts/${draft.id}/publish`, { method: 'POST', headers: countdownHeaders, data });
  await publish({ version: 1, publicationVersion: 0 });
  assert.equal((await staff.request(`/staff/api/drafts/${draft.id}`, { method: 'PUT', data: { ...countdownInput, targetAt: 4000, version: 1 } })).status, 200);
  assert.equal((await publish({ version: 1, publicationVersion: 1 })).status, 409);
  assert.equal((await publish({ version: 2, publicationVersion: 1, targetAt: 99 })).status, 400);
  assert.equal((await f.client().request('/api/display-feed')).data.items[0].targetAt, 2000);
  assert.equal((await publish({ version: 2, publicationVersion: 1 })).status, 200);
  assert.equal((await f.client().request('/api/display-feed')).data.items[0].targetAt, 4000);
});
test('countdown review protocol is required in addition to auth/CSRF; legacy edits cannot silently change type', async (t) => {
  const f = await fixture(t); const staff = f.client(); await staff.login(); const draft = await staff.create(countdownInput);
  const path = `/staff/api/drafts/${draft.id}/publish`; const action = { version: 1, publicationVersion: 0 };
  assert.equal((await f.client().request(path, { method: 'POST', headers: countdownHeaders, data: action })).status, 401);
  assert.equal((await staff.request(path, { method: 'POST', headers: countdownHeaders, data: action, csrf: false })).status, 403);
  assert.equal((await staff.request(path, { method: 'POST', data: action })).status, 400);
  assert.equal((await staff.request(path, { method: 'POST', headers: { 'x-publication-review-version': '1' }, data: action })).status, 400);
  assert.equal((await staff.request(`/staff/api/drafts/${draft.id}`, { method: 'PUT', data: { ...input, version: 1 } })).status, 400);
  assert.equal((await f.client().request('/api/display-feed')).data.items.length, 0);
  assert.equal((await staff.request(`/staff/api/drafts/${draft.id}`)).data.version, 1);
});
test('invalid countdown/type API payloads leave drafts and public feed empty', async (t) => {
  const f = await fixture(t); const staff = f.client(); await staff.login();
  for (const extra of [{ contentType: 'unknown' }, { contentType: null },
    { contentType: 'countdown' }, { contentType: 'countdown', targetAt: null },
    { contentType: 'countdown', targetAt: '0' }, { contentType: 'countdown', targetAt: 0.1 },
    { contentType: 'announcement', targetAt: 1 }]) {
    assert.equal((await staff.request('/staff/api/drafts', { method: 'POST', data: { ...input, ...extra } })).status, 400);
  }
  assert.equal((await staff.request('/staff/api/drafts')).data.drafts.length, 0);
  assert.equal((await f.client().request('/api/display-feed')).data.items.length, 0);
});
test('published countdown survives fresh app while sessions do not; withdrawal preserves its saved target', async (t) => {
  const f = await fixture(t); const staff = f.client(); await staff.login(); const draft = await staff.create(countdownInput);
  await staff.request(`/staff/api/drafts/${draft.id}/publish`, { method: 'POST', headers: countdownHeaders, data: { version: 1, publicationVersion: 0 } });
  f.restart();
  assert.equal((await staff.request(`/staff/api/drafts/${draft.id}`)).status, 401);
  assert.equal((await f.client().request('/api/display-feed')).data.items[0].targetAt, 2000);
  await staff.login();
  assert.equal((await staff.request(`/staff/api/drafts/${draft.id}/withdraw`, { method: 'POST', data: { publicationVersion: 1 } })).status, 200);
  assert.equal((await f.client().request('/api/display-feed')).data.items.length, 0);
  assert.equal((await staff.request(`/staff/api/drafts/${draft.id}`)).data.targetAt, 2000);
});

for (const kind of ['hours', 'rules']) {
  test(`${kind} API requires full review protocol and publishes only saved ordered information`, async (t) => {
    const f = await fixture(t); const staff = f.client(); await staff.login();
    const contentData = kind === 'hours' ? { rows: [{ label: 'Monday', hours: 'Closed' }] } : { rules: ['Respect every player.', 'Ask staff.'] };
    const data = { ...input, contentType: kind, contentData };
    assert.equal((await f.client().request('/staff/api/drafts', { method: 'POST', data })).status, 401);
    assert.equal((await staff.request('/staff/api/drafts', { method: 'POST', data, csrf: false })).status, 403);
    const draft = await staff.create(data); const path = `/staff/api/drafts/${draft.id}/publish`;
    const action = { version: 1, publicationVersion: 0 };
    assert.equal((await staff.request(path, { method: 'POST', headers: countdownHeaders, data: action })).status, 400);
    assert.equal((await staff.request(path, { method: 'POST', headers: { 'x-publication-review-version': '3' }, data: action })).status, 200);
    const response = await f.client().request('/api/display-feed');
    assert.equal(response.headers['set-cookie'], undefined); assert.equal(response.data.serverNow, 100);
    assert.deepEqual(response.data.items[0].contentData, contentData);
    assert.deepEqual(Object.keys(response.data.items[0]).sort(), ['body', 'contentData', 'contentType', 'endsAt', 'id', 'startsAt', 'title']);
    const changed = kind === 'hours' ? { rows: [{ label: 'Tuesday', hours: 'Private hours.' }] } : { rules: ['Private rule.'] };
    assert.equal((await staff.request(`/staff/api/drafts/${draft.id}`, { method: 'PUT', data: { ...data, contentData: changed, version: 1 } })).status, 200);
    assert.deepEqual((await f.client().request('/api/display-feed')).data.items[0].contentData, contentData);
    assert.equal((await staff.request(path, { method: 'POST', headers: { 'x-publication-review-version': '3' }, data: { ...action, contentData: changed } })).status, 400);
    assert.equal((await staff.request(path, { method: 'POST', headers: { 'x-publication-review-version': '3' }, data: { version: 1, publicationVersion: 1 } })).status, 409);
  });
}
test('invalid structured API data/intro/type fields cannot create drafts or public copies', async (t) => {
  const f = await fixture(t); const staff = f.client(); await staff.login();
  for (const extra of [
    { contentType: 'hours', contentData: { rows: [] } },
    { contentType: 'rules', contentData: { rules: Array(7).fill('Rule') } },
    { contentType: 'hours', contentData: { rows: [{ label: 'Mon', hours: 'Closed', private: true }] } },
    { contentType: 'rules', body: 'B'.repeat(241), contentData: { rules: ['Rule'] } },
    { contentType: 'rules', targetAt: 0, contentData: { rules: ['Rule'] } },
  ]) assert.equal((await staff.request('/staff/api/drafts', { method: 'POST', data: { ...input, ...extra } })).status, 400);
  assert.equal((await staff.request('/staff/api/drafts')).data.drafts.length, 0);
});

for (const [contentType, contentData] of Object.entries({
  rankings: { rows: [{ team: 'Orbit', points: 0 }] }, signup: { steps: ['Talk to staff.'] },
  'news-placeholder': { headlines: ['Fictional headline.'] }, 'photo-placeholder': {},
})) {
  test(`${contentType} API enforces protocol4/auth/CSRF and private snapshot separation`, async (t) => {
    const f = await fixture(t); const staff = f.client(); await staff.login();
    const data = { ...input, contentType, contentData };
    assert.equal((await f.client().request('/staff/api/drafts', { method: 'POST', data })).status, 401);
    const draft = await staff.create(data); const path = `/staff/api/drafts/${draft.id}/publish`;
    const body = { version: 1, publicationVersion: 0 }; const headers = { 'x-publication-review-version': '4' };
    assert.equal((await staff.request(path, { method: 'POST', headers, data: body, csrf: false })).status, 403);
    assert.equal((await staff.request(path, { method: 'POST', headers: { 'x-publication-review-version': '3' }, data: body })).status, 400);
    assert.equal((await staff.request(path, { method: 'POST', headers, data: body })).status, 200);
    const publicFeed = await f.client().request('/api/display-feed');
    assert.equal(publicFeed.headers['set-cookie'], undefined);
    assert.deepEqual(publicFeed.data.items[0].contentData, contentData);
    assert.deepEqual(Object.keys(publicFeed.data.items[0]).sort(), ['body', 'contentData', 'contentType', 'endsAt', 'id', 'startsAt', 'title']);
    assert.equal((await staff.request(`/staff/api/drafts/${draft.id}`, { method: 'PUT', data: { ...data, body: 'Private new intro.', version: 1 } })).status, 200);
    assert.equal((await f.client().request('/api/display-feed')).data.items[0].body, input.body);
    assert.equal((await staff.request(path, { method: 'POST', headers, data: { version: 1, publicationVersion: 1 } })).status, 409);
    assert.equal((await staff.request(path, { method: 'POST', headers, data: { version: 2, publicationVersion: 1, contentData } })).status, 400);
  });
}

const managementVersions = (d) => ({ version: d.version, publicationVersion: d.publication.publicationVersion, managementVersion: d.management.managementVersion });
test('protected priority/archive/restore APIs preserve snapshot boundary and reject older tabs', async (t) => {
  const f = await fixture(t); const staff = f.client(); const other = f.client(); await staff.login(); await other.login();
  let d = await staff.create();
  assert.equal((await staff.request(`/staff/api/drafts/${d.id}/publish`, { method: 'POST', data: { version: 1, publicationVersion: 0 } })).status, 200);
  d = (await staff.request(`/staff/api/drafts/${d.id}`)).data;
  const original = (await f.client().request('/api/display-feed')).data.items[0];
  assert.equal((await staff.request(`/staff/api/drafts/${d.id}`, { method: 'PUT', data: { ...input, title: 'Private unsent title', version: 1 } })).status, 200);
  assert.equal((await staff.request(`/staff/api/drafts/${d.id}/archive`, { method: 'POST', data: managementVersions(d) })).status, 409);
  d = (await staff.request(`/staff/api/drafts/${d.id}`)).data;
  let response = await staff.request(`/staff/api/drafts/${d.id}/priority`, { method: 'POST', data: { ...managementVersions(d), priority: 999999 } });
  assert.equal(response.status, 200); d = response.data;
  assert.deepEqual((await f.client().request('/api/display-feed')).data.items, [original]);
  assert.equal(d.management.publicTitle, input.title);
  response = await staff.request(`/staff/api/drafts/${d.id}/archive`, { method: 'POST', data: managementVersions(d) });
  assert.equal(response.status, 200); const archived = response.data;
  assert.equal(archived.publication.isPublished, false); assert.equal(archived.management.isArchived, true);
  assert.equal((await other.request(`/staff/api/drafts/${d.id}`, { method: 'PUT', data: { ...input, version: archived.version } })).status, 409);
  assert.equal((await other.request(`/staff/api/drafts/${d.id}/publish`, { method: 'POST', data: { version: archived.version, publicationVersion: archived.publication.publicationVersion } })).status, 409);
  assert.equal((await f.client().request('/api/display-feed')).data.items.length, 0);
  assert.equal((await staff.request('/staff/api/drafts')).data.drafts.length, 0);
  assert.equal((await staff.request('/staff/api/playlist?archived=true')).data.records[0].body, input.body);
  response = await staff.request(`/staff/api/drafts/${d.id}/restore`, { method: 'POST', data: managementVersions(archived) });
  assert.equal(response.status, 200); const restored = response.data;
  assert.equal(restored.publication.isPublished, false); assert.equal(restored.management.displayPriority, 999999);
  assert.equal((await f.client().request('/api/display-feed')).data.items.length, 0);
  assert.equal((await staff.request(`/staff/api/drafts/${d.id}/publish`, { method: 'POST', data: { version: restored.version, publicationVersion: restored.publication.publicationVersion } })).status, 200);
  assert.equal((await f.client().request('/api/display-feed')).data.items[0].id, original.id);
});
for (const action of ['priority', 'archive', 'restore']) {
  test(`management ${action} requires session/CSRF/origin and exact fields`, async (t) => {
    const f = await fixture(t); const staff = f.client(); await staff.login(); const d = await staff.create();
    const path = `/staff/api/drafts/${d.id}/${action}`;
    const data = { ...managementVersions(d), ...(action === 'priority' ? { priority: 2 } : {}) };
    assert.equal((await f.client().request(path, { method: 'POST', data })).status, 401);
    assert.equal((await staff.request(path, { method: 'POST', data, csrf: false })).status, 403);
    assert.equal((await staff.request(path, { method: 'POST', data, includeOrigin: false })).status, 403);
    assert.equal((await staff.request(path, { method: 'POST', data: { ...data, body: 'Forged snapshot' } })).status, 400);
    assert.equal((await staff.request(path, { method: 'POST', data: { ...data, managementVersion: '1' } })).status, 400);
    assert.equal((await staff.request(path, { method: 'POST', data: { ...data, body: 'x'.repeat(3000) } })).status, 413);
    assert.equal((await staff.request(`/staff/api/drafts/999/${action}`, { method: 'POST', data })).status, 404);
    assert.equal((await staff.request(`/staff/api/drafts/01/${action}`, { method: 'POST', data })).status, 400);
  });
}
for (const priority of ['', 0, 1.5, '1', null, 1000000]) {
  test(`HTTP priority rejects ${JSON.stringify(priority)} without mutation`, async (t) => {
    const staff = (await fixture(t)).client(); await staff.login(); const d = await staff.create();
    assert.equal((await staff.request(`/staff/api/drafts/${d.id}/priority`, { method: 'POST', data: { ...managementVersions(d), priority } })).status, 400);
    assert.deepEqual((await staff.request(`/staff/api/drafts/${d.id}`)).data, d);
  });
}
test('management pages are protected and reject unsupported, repeated and noncanonical queries', async (t) => {
  const f = await fixture(t); const staff = f.client(); await staff.login();
  assert.equal((await f.client().request('/staff/api/playlist')).status, 401);
  for (const query of ['limit=1000', 'archived=1', 'archived=true&archived=false', 'after=0', 'after=-1', 'after=1.1', 'after=01', 'after=9007199254740992', 'after=1&after=2']) {
    assert.equal((await staff.request(`/staff/api/playlist?${query}`)).status, 400, query);
  }
  const result = await staff.request('/staff/api/playlist?archived=false');
  assert.equal(result.status, 200); assert.deepEqual(result.data, { records: [], limit: 100, nextAfter: null });
  assert.match(result.headers['cache-control'], /no-store/);
});
test('management cannot be smuggled through create/update/publish', async (t) => {
  const staff = (await fixture(t)).client(); await staff.login(); const d = await staff.create();
  for (const fields of [{ displayPriority: 2 }, { isArchived: true }, { management: d.management }]) {
    assert.equal((await staff.request('/staff/api/drafts', { method: 'POST', data: { ...input, ...fields } })).status, 400);
    assert.equal((await staff.request(`/staff/api/drafts/${d.id}`, { method: 'PUT', data: { ...input, version: 1, ...fields } })).status, 400);
    assert.equal((await staff.request(`/staff/api/drafts/${d.id}/publish`, { method: 'POST', data: { version: 1, publicationVersion: 0, ...fields } })).status, 400);
  }
});
