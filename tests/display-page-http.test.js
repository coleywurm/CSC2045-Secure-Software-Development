import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createApp } from '../src/app.js';
const fetch = globalThis.fetch;

async function fixture(t) {
  const app = createApp(); // No credentials or implicit database required for static page.
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }));
  return `http://127.0.0.1:${server.address().port}`;
}
for (const [path, mime] of [
  ['/display', 'text/html'], ['/display-assets/display.css', 'text/css'],
  ['/display-assets/display.js', '(text|application)/javascript'],
  ['/display-assets/display-feed-model.js', '(text|application)/javascript'],
  ['/display-assets/announcement-playlist.js', '(text|application)/javascript'],
  ['/display-assets/countdown.js', '(text|application)/javascript'],
  ['/display-assets/information-data.js', '(text|application)/javascript'],
  ['/display-assets/information-view.js', '(text|application)/javascript'],
]) {
  test(`anonymous fixed asset ${path} has restrictive headers and no session`, async (t) => {
    const origin = await fixture(t);
    const response = await fetch(origin + path);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), new RegExp(mime));
    assert.equal(response.headers.get('set-cookie'), null);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('x-frame-options'), 'DENY');
    const csp = response.headers.get('content-security-policy');
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /script-src 'self'/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.equal(csp.includes('unsafe-inline'), false);
    assert.equal((await fetch(origin + path, { method: 'POST' })).status, 404);
  });
}
test('public page cannot enumerate other web files and missing feed is not an empty success', async (t) => {
  const origin = await fixture(t);
  for (const path of ['/display-assets/drafts.js', '/display-assets/sign-in.html', '/display-assets/.env.demo', '/api/display-feed']) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: 'Not found' });
  }
  const html = await (await fetch(origin + '/display')).text();
  assert.match(html, /<noscript>/);
  assert.match(html, /type="module"/);
  assert.equal(html.includes('<form'), false);
});
