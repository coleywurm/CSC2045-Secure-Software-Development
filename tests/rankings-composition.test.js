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
test('rankings append preserves the entire earlier stylesheet including all four accepted compositions', async (t) => {
  const origin = await fixture(t); const css = await (await fetch(origin + '/display-assets/display.css')).text(); const base = css.split('\n/* Rankings composition:')[0]; assert.notEqual(base, css);
  assert.equal(createHash('sha256').update(base).digest('hex'), '90b9a69d5c94ac4ad58caea03ef57dc4488dd3a4da6d11c994cb0d2b9325702f');
});
test('rankings styles stay scoped shared-palette semantic layout without clipping scaling or fake generated values', async (t) => {
  const origin = await fixture(t); const r = await fetch(origin + '/display-assets/display.css'); assert.equal(r.status, 200); assert.equal(r.headers.get('set-cookie'), null);
  const css = (await r.text()).split('/* Rankings composition:')[1]?.split('\n/* Signup composition:')[0]; assert.ok(css); const selectors = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim());
  assert.deepEqual(selectors.filter((s) => s.startsWith('@media')), ['@media (max-height: 690px)']); assert.ok(selectors.length > 20); assert.ok(selectors.filter((s) => !s.startsWith('@media')).every((s) => s.includes('.rally-rankings')));
  assert.doesNotMatch(css, /(?:^|[;{])\s*(?:content|counter-reset|transform)\s*:|overflow\s*:\s*(hidden|clip)|scale\(|animation\s*:|transition\s*:|#[0-9a-f]{3,8}\b|url\(|@import/i);
});
test('public rankings use fixed literal labels and numeric formatting, not query-driven sorting or markup', async (t) => {
  const origin = await fixture(t); const r = await fetch(origin + '/display-assets/display.js'); const script = await r.text(); assert.equal(r.status, 200); assert.equal(r.headers.get('set-cookie'), null);
  assert.match(script, /new Intl\.NumberFormat\('en-US'\)/); assert.match(script, /rankingPoints\.format\(page\.item\.contentData\.rows\[index\]\.points\)/); assert.match(script, /page\.offset \+ index \+ 1/);
  assert.match(script, /setText\(caption, 'Panthers practice board'\)/); assert.doesNotMatch(script, /\.sort\s*\(|innerHTML|insertAdjacentHTML|document\.write/);
  const query = await fetch(origin + '/display-assets/display.js?caption=FORGED&sort=desc'); assert.equal(await query.text(), script); assert.match(query.headers.get('content-security-policy'), /script-src 'self'/); assert.doesNotMatch(query.headers.get('content-security-policy'), /unsafe-inline|unsafe-eval/);
});
