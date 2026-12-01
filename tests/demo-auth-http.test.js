import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import { URL } from 'node:url';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/auth/password.js';
import { DEMO_SESSION_MS, LOGIN_WINDOW_MS } from '../src/auth/demo-auth.js';

// Deliberately synthetic fixtures; no real account or secrets are loaded.
const username = 'demo-publisher';
const password = 'Synthetic demo password only!';
const passwordHash = await hashPassword(password);
const sessionSecret = 'd'.repeat(64);

// Raw HTTP preserves adversarial Host headers that fetch may overwrite.
function send(url, options, body) {
  return new Promise((resolve, reject) => {
    const request = httpRequest(url, options, (response) => {
      let text = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => { text += chunk; });
      response.on('end', () => resolve({
        status: response.statusCode,
        headers: {
          get(name) {
            const value = response.headers[name.toLowerCase()];
            return Array.isArray(value) ? value.join(', ') : value ?? null;
          },
          getSetCookie() { return response.headers['set-cookie'] ?? []; },
        },
        text,
      }));
      response.on('error', reject);
    });
    request.setTimeout(5000, () => request.destroy(new Error('Test HTTP request timed out.')));
    request.on('error', reject);
    request.end(body);
  });
}

async function fixture(t, enabled = true) {
  let clock = Date.now();
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const app = createApp({
    demoAuth: enabled ? { username, passwordHash, sessionSecret, origin } : null,
    now: () => clock,
  });
  server.on('request', app);
  t.after(async () => {
    app.locals.closeDemoAuth?.();
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
  });
  function client(initialCookie = '') {
    return {
      cookie: initialCookie,
      async request(path, { method = 'GET', body, rawBody, headers = {}, omitOrigin = false } = {}) {
        const response = await send(`${origin}${path}`, {
          method,
          headers: {
            ...(this.cookie ? { cookie: this.cookie } : {}),
            ...(!omitOrigin ? { origin } : {}),
            ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
            ...headers,
          },
        }, rawBody ?? (body === undefined ? undefined : JSON.stringify(body)));
        for (const value of response.headers.getSetCookie()) this.cookie = value.split(';')[0];
        const text = response.text;
        return {
          status: response.status, headers: response.headers, text,
          data: text && response.headers.get('content-type')?.includes('application/json') ? JSON.parse(text) : null,
        };
      },
      async csrf() {
        const response = await this.request('/auth/csrf');
        assert.equal(response.status, 200);
        return response.data.csrfToken;
      },
      async login(overrides = {}) {
        const token = await this.csrf();
        return this.request('/auth/login', {
          method: 'POST', body: { username, password, ...overrides }, headers: { 'x-csrf-token': token },
        });
      },
    };
  }
  return { client, origin, now: () => clock, advance: (ms) => { clock += ms; } };
}

test('default app exposes no demo login or staff endpoints', async (t) => {
  const f = await fixture(t, false);
  const c = f.client();
  assert.equal((await c.request('/auth/csrf')).status, 404);
  assert.equal((await c.request('/auth/sign-in')).status, 404);
  assert.equal((await c.request('/auth/sign-in.js')).status, 404);
  assert.equal((await c.request('/staff/status')).status, 404);
  const health = await c.request('/health/live');
  assert.equal(health.status, 200);
  assert.equal(health.headers.get('set-cookie'), null);
});

test('sign-in document has explicit demo labels, no embedded credentials and restrictive browser headers', async (t) => {
  const c = (await fixture(t)).client();
  const result = await c.request('/auth/sign-in');
  assert.equal(result.status, 200);
  assert.match(result.headers.get('content-type'), /text\/html/);
  assert.match(result.text, /Restricted course demo/);
  assert.match(result.text, /not campus sign-in/);
  assert.equal(result.text.includes(passwordHash), false);
  assert.doesNotMatch(result.text, /<script(?![^>]*src=)[^>]*>/);
  assert.equal(result.headers.get('set-cookie'), null);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.equal(result.headers.get('x-frame-options'), 'DENY');
  const csp = result.headers.get('content-security-policy');
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
});

test('only fixed script/style assets are served, without creating an anonymous session', async (t) => {
  const c = (await fixture(t)).client();
  for (const [path, type] of [['/auth/sign-in.js', /javascript/], ['/auth/sign-in.css', /text\/css/]]) {
    const result = await c.request(path);
    assert.equal(result.status, 200);
    assert.match(result.headers.get('content-type'), type);
    assert.equal(result.headers.get('set-cookie'), null);
    assert.equal(result.headers.get('cache-control'), 'no-store');
  }
  assert.equal((await c.request('/auth/.env.demo')).status, 404);
});

test('page and assets retain the exact Host boundary', async (t) => {
  const c = (await fixture(t)).client();
  for (const path of ['/auth/sign-in', '/auth/sign-in.js', '/auth/sign-in.css']) {
    assert.equal((await c.request(path, { headers: { host: 'evil.example' } })).status, 403);
  }
});

test('pre-login token uses an HttpOnly SameSite=Strict host-only cookie and no-store responses', async (t) => {
  const c = (await fixture(t)).client();
  const result = await c.request('/auth/csrf');
  assert.match(result.data.csrfToken, /^[a-f0-9]{64}$/);
  const cookie = result.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  assert.match(cookie, /Path=\//);
  assert.doesNotMatch(cookie, /Domain=|Secure/); // Explicit loopback HTTP exception only.
  assert.equal(result.headers.get('cache-control'), 'no-store');
});

test('anonymous staff reads and writes require login', async (t) => {
  const c = (await fixture(t)).client();
  assert.equal((await c.request('/staff/status')).status, 401);
  for (const method of ['POST', 'PUT', 'DELETE']) {
    assert.equal((await c.request('/staff/announcements', { method, body: {} })).status, 401);
  }
  assert.equal((await c.request('/auth/session')).status, 401);
});

test('valid login rotates session and CSRF token and grants only the configured demo publisher', async (t) => {
  const f = await fixture(t);
  const c = f.client();
  const oldToken = await c.csrf();
  const oldCookie = c.cookie;
  const login = await c.request('/auth/login', {
    method: 'POST', body: { username, password }, headers: { 'x-csrf-token': oldToken },
  });
  assert.equal(login.status, 200);
  assert.equal(login.data.role, 'publisher');
  assert.equal(login.data.username, username);
  assert.notEqual(login.data.csrfToken, oldToken);
  assert.notEqual(c.cookie, oldCookie);
  assert.equal((await f.client(oldCookie).request('/staff/status')).status, 401);
  assert.deepEqual((await c.request('/staff/status')).data, { mode: 'restricted-demo', role: 'publisher' });
  const info = await c.request('/auth/session');
  assert.equal(info.status, 200);
  assert.equal(info.data.expiresAt, f.now() + DEMO_SESSION_MS);
  assert.doesNotMatch(info.text, /scrypt|sessionSecret|password|csrfToken/);
});

test('wrong password and unknown account return the same generic failure', async (t) => {
  const c = (await fixture(t)).client();
  const a = await c.login({ password: 'Wrong synthetic password!' });
  const b = await c.login({ username: 'unknown-person' });
  assert.equal(a.status, 401);
  assert.equal(b.status, 401);
  assert.deepEqual(a.data, b.data);
  assert.equal((await c.request('/staff/status')).status, 401);
});

test('a tampered session cookie cannot authenticate', async (t) => {
  const f = await fixture(t);
  const c = f.client();
  assert.equal((await c.login()).status, 200);
  const tampered = `${c.cookie.slice(0, -1)}!`;
  assert.equal((await f.client(tampered).request('/staff/status')).status, 401);
});

for (const [label, options] of [
  ['missing token', {}], ['wrong token', { headers: { 'x-csrf-token': 'a'.repeat(64) } }],
  ['missing origin', { omitOrigin: true }], ['foreign origin', { headers: { origin: 'http://evil.example' } }],
  ['null origin', { headers: { origin: 'null' } }],
]) {
  test(`login rejects ${label}`, async (t) => {
    const c = (await fixture(t)).client();
    const token = await c.csrf();
    const headers = label === 'missing token' ? {} : { 'x-csrf-token': token };
    const response = await c.request('/auth/login', {
      method: 'POST', body: { username, password }, ...options,
      headers: { ...headers, ...options.headers },
    });
    assert.equal(response.status, 403);
    assert.equal((await c.request('/staff/status')).status, 401);
  });
}

test('CSRF tokens cannot be copied between sessions or used without a cookie', async (t) => {
  const f = await fixture(t);
  const token = await f.client().csrf();
  const other = f.client();
  await other.csrf();
  for (const c of [other, f.client()]) {
    const response = await c.request('/auth/login', {
      method: 'POST', body: { username, password }, headers: { 'x-csrf-token': token },
    });
    assert.equal(response.status, 403);
  }
});

for (const [label, body] of [
  ['caller role', { username, password, role: 'publisher' }],
  ['caller expiry', { username, password, expiresAt: 9999999999999 }],
  ['nontext password', { username, password: {} }],
  ['overlong password', { username, password: 'x'.repeat(129) }],
  ['overlong username', { username: 'x'.repeat(33), password }],
  ['array', []], ['missing fields', {}],
]) {
  test(`invalid login body rejects ${label}`, async (t) => {
    const c = (await fixture(t)).client();
    const token = await c.csrf();
    const response = await c.request('/auth/login', { method: 'POST', body, headers: { 'x-csrf-token': token } });
    assert.equal(response.status, 400);
  });
}

test('non-JSON, malformed JSON and oversized bodies fail without echoing credentials', async (t) => {
  const c = (await fixture(t)).client();
  const token = await c.csrf();
  for (const [body, type, expected] of [
    ['username=demo', 'text/plain', 400], ['{"password":', 'application/json', 400],
    [JSON.stringify({ username, password: 'x'.repeat(5000) }), 'application/json', 413],
  ]) {
    const result = await c.request('/auth/login', {
      method: 'POST', rawBody: body, headers: { 'content-type': type, 'x-csrf-token': token },
    });
    assert.equal(result.status, expected);
    assert.doesNotMatch(result.text, /SyntaxError|password|stack|<html>/);
  }
});

test('logout and future staff writes require the rotated CSRF token', async (t) => {
  const c = (await fixture(t)).client();
  const oldToken = await c.csrf();
  const login = await c.login();
  for (const path of ['/auth/logout', '/staff/announcements']) {
    for (const token of [undefined, oldToken]) {
      const result = await c.request(path, {
        method: 'POST', body: {}, headers: token ? { 'x-csrf-token': token } : {},
      });
      assert.equal(result.status, 403);
    }
  }
  assert.equal((await c.request('/staff/announcements', {
    method: 'POST', body: {}, headers: { 'x-csrf-token': login.data.csrfToken },
  })).status, 404); // No editing endpoint exists yet.
  assert.equal((await c.request('/auth/session')).status, 200);
});

test('logout destroys the server session and replaying its old cookie fails', async (t) => {
  const f = await fixture(t);
  const c = f.client();
  const login = await c.login();
  const oldCookie = c.cookie;
  assert.equal((await c.request('/auth/logout')).status, 404); // GET does not log out.
  assert.equal((await c.request('/auth/session')).status, 200);
  const logout = await c.request('/auth/logout', {
    method: 'POST', headers: { 'x-csrf-token': login.data.csrfToken },
  });
  assert.equal(logout.status, 204);
  assert.match(logout.headers.get('set-cookie'), /Expires=Thu, 01 Jan 1970/);
  assert.equal((await f.client(oldCookie).request('/staff/status')).status, 401);
});

test('session has a fixed absolute expiry even with intervening activity', async (t) => {
  const f = await fixture(t);
  const c = f.client();
  assert.equal((await c.login()).status, 200);
  f.advance(DEMO_SESSION_MS - 1);
  assert.equal((await c.request('/staff/status')).status, 200);
  f.advance(1);
  assert.equal((await c.request('/staff/status')).status, 401);
});

test('a fresh app instance cannot reuse an earlier instance’s memory-only session', async (t) => {
  const first = await fixture(t);
  const c = first.client();
  assert.equal((await c.login()).status, 200);
  const second = await fixture(t);
  assert.equal((await second.client(c.cookie).request('/staff/status')).status, 401);
});

for (const [label, headers] of [
  ['hostile Host', { host: 'evil.example' }],
  ['cross-site browser request', { 'sec-fetch-site': 'cross-site' }],
  ['foreign origin', { origin: 'http://evil.example' }],
]) {
  test(`restricted demo rejects ${label}`, async (t) => {
    const c = (await fixture(t)).client();
    assert.equal((await c.request('/auth/csrf', { headers })).status, 403);
  });
}

test('forwarded Host/protocol/IP headers do not bypass host checks', async (t) => {
  const f = await fixture(t);
  const c = f.client();
  const result = await c.request('/auth/csrf', { headers: {
    host: 'evil.example', 'x-forwarded-host': new URL(f.origin).host,
    'x-forwarded-proto': 'https', 'x-forwarded-for': '127.0.0.1',
  } });
  assert.equal(result.status, 403);
});

test('login attempts are bounded across new cookies and forwarded IP claims, then recover after cooldown', async (t) => {
  const f = await fixture(t);
  for (let i = 0; i < 5; i += 1) {
    const c = f.client();
    assert.equal((await c.login({ password: 'Wrong synthetic password!' })).status, 401);
  }
  const next = f.client();
  const token = await next.csrf();
  const blocked = await next.request('/auth/login', {
    method: 'POST', body: { username, password },
    headers: { 'x-csrf-token': token, 'x-forwarded-for': '192.0.2.123' },
  });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get('retry-after'), '300');
  f.advance(LOGIN_WINDOW_MS);
  assert.equal((await next.login()).status, 200);
});

test('simultaneous password work is bounded to one verification', async (t) => {
  const f = await fixture(t);
  const a = f.client();
  const b = f.client();
  const ta = await a.csrf();
  const tb = await b.csrf();
  const results = await Promise.all([
    a.request('/auth/login', { method: 'POST', body: { username, password }, headers: { 'x-csrf-token': ta } }),
    b.request('/auth/login', { method: 'POST', body: { username, password }, headers: { 'x-csrf-token': tb } }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 429]);
});
