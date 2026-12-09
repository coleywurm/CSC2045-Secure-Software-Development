import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { createApp } from '../src/app.js';
const fetch = globalThis.fetch;
async function fixture(t) {
  const server = createServer(createApp()); await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); })); return `http://127.0.0.1:${server.address().port}`;
}
test('news append preserves the whole earlier stylesheet and all six accepted compositions', async (t) => {
  const origin = await fixture(t); const css = await (await fetch(origin + '/display-assets/display.css')).text(); const base = css.split('\n/* News composition:')[0]; assert.notEqual(base, css);
  assert.equal(createHash('sha256').update(base).digest('hex'), '6dc5413e55d8b31bf44bb7ec9bad46f4a065f721a21e56167a93f9db76684733');
});
test('news styles stay scoped with full headlines and no generated labels clipping scaling or remote assets', async (t) => {
  const origin = await fixture(t); const r = await fetch(origin + '/display-assets/display.css'); assert.equal(r.status, 200); assert.equal(r.headers.get('set-cookie'), null);
  const css = (await r.text()).split('/* News composition:')[1]?.split('\n/* Photo composition:')[0]; assert.ok(css); const selectors = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim());
  assert.deepEqual(selectors.filter((s) => s.startsWith('@media')), ['@media (max-height: 690px)']); assert.ok(selectors.length > 20); assert.ok(selectors.filter((s) => !s.startsWith('@media')).every((s) => s.includes('.rally-news-placeholder')));
  assert.match(css, /grid-template-columns: 2ch minmax\(0, 1fr\)/); assert.doesNotMatch(css, /(?:^|[;{])\s*(?:content|counter-reset|transform)\s*:|overflow\s*:\s*(hidden|clip)|scale\(|animation\s*:|transition\s*:|#[0-9a-f]{3,8}\b|url\(|@import/i);
});
test('public news uses original validated headlines and fixed literal labels not new feeds or query-selected sources', async (t) => {
  const origin = await fixture(t); const r = await fetch(origin + '/display-assets/display.js'); const script = await r.text(); assert.equal(r.status, 200); assert.equal(r.headers.get('set-cookie'), null);
  assert.match(script, /heading\.textContent = 'Gaming news \/ Sample headlines'/); assert.match(script, /setText\(headline, page\.item\.contentData\.headlines\[index\]\)/); assert.match(script, /setText\(number, String\(page\.offset \+ index \+ 1\)\.padStart\(2, '0'\)\)/); assert.match(script, /number\.setAttribute\('aria-hidden', 'true'\)/);
  assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML|document\.write|\.sort\s*\(|https?:\/\/|XMLHttpRequest|EventSource|WebSocket/);
  const query = await fetch(origin + '/display-assets/display.js?source=https://example.invalid&heading=FORGED'); assert.equal(await query.text(), script); assert.match(query.headers.get('content-security-policy'), /script-src 'self'/); assert.doesNotMatch(query.headers.get('content-security-policy'), /unsafe-inline|unsafe-eval/);
});
