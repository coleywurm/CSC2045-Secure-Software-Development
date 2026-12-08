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
test('signup append preserves the whole earlier stylesheet and all five accepted compositions', async (t) => {
  const origin = await fixture(t); const css = await (await fetch(origin + '/display-assets/display.css')).text(); const base = css.split('\n/* Signup composition:')[0]; assert.notEqual(base, css);
  assert.equal(createHash('sha256').update(base).digest('hex'), '80bbafca0f05d61c6e4bd6fd149c396d8b4f4a27240837f49f4d0d8716a81601');
});
test('signup styles stay scoped with native numbers and visible caution without clipping or fake values', async (t) => {
  const origin = await fixture(t); const r = await fetch(origin + '/display-assets/display.css'); assert.equal(r.status, 200); assert.equal(r.headers.get('set-cookie'), null);
  const css = (await r.text()).split('/* Signup composition:')[1]?.split('\n/* News composition:')[0]; assert.ok(css); const selectors = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim());
  assert.deepEqual(selectors.filter((s) => s.startsWith('@media')), ['@media (max-height: 690px)']); assert.ok(selectors.length > 20); assert.ok(selectors.filter((s) => !s.startsWith('@media')).every((s) => s.includes('.rally-signup')));
  assert.match(css, /list-style-type: decimal-leading-zero/); assert.match(css, /border-left: 3px solid var\(--color-text\)/);
  assert.doesNotMatch(css, /(?:^|[;{])\s*(?:content|counter-reset|transform)\s*:|overflow\s*:\s*(hidden|clip)|scale\(|animation\s*:|transition\s*:|#[0-9a-f]{3,8}\b|url\(|@import/i);
});
test('public signup labels are fixed literal DOM text without new channels or query-selected headings', async (t) => {
  const origin = await fixture(t); const r = await fetch(origin + '/display-assets/display.js'); const script = await r.text(); assert.equal(r.status, 200); assert.equal(r.headers.get('set-cookie'), null);
  assert.match(script, /heading\.textContent = 'How to get involved'/); assert.match(script, /!information\.querySelector\('\.information-heading'\)/); assert.match(script, /Find your squad \/ Join the community/);
  assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML|document\.write|All skill levels welcome|Example interest session|qrcode/i);
  const query = await fetch(origin + '/display-assets/display.js?heading=FORGED&signup=https://example.invalid'); assert.equal(await query.text(), script); assert.match(query.headers.get('content-security-policy'), /script-src 'self'/); assert.doesNotMatch(query.headers.get('content-security-policy'), /unsafe-inline|unsafe-eval/);
});
