import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { createApp } from '../src/app.js';
const fetch = globalThis.fetch;
async function fixture(t) {
  const server = createServer(createApp()); await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }));
  return `http://127.0.0.1:${server.address().port}`;
}
test('rules append preserves the complete prior stylesheet including announcement and hours', async (t) => {
  const origin = await fixture(t); const css = await (await fetch(origin + '/display-assets/display.css')).text(); const base = css.split('\n/* Rules composition:')[0]; assert.notEqual(base, css);
  assert.equal(createHash('sha256').update(base).digest('hex'), 'dd277dc86489c99fcddbeb2d543c0ea12ac3b3def1ace7c24f53d98e07145e48');
});
test('rules styles are scoped shared-palette native numbering, not counter resets or clipping', async (t) => {
  const origin = await fixture(t); const r = await fetch(origin + '/display-assets/display.css'); assert.equal(r.status, 200); assert.equal(r.headers.get('set-cookie'), null);
  const css = (await r.text()).split('/* Rules composition:')[1]?.split('\n/* Countdown composition:')[0]; assert.ok(css);
  const selectors = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()); assert.ok(selectors.length > 10); assert.ok(selectors.every((s) => s.includes('.rally-rules')));
  assert.match(css, /list-style-type: decimal-leading-zero/); assert.match(css, /li::marker/);
  assert.doesNotMatch(css, /(?:^|[;{])\s*(?:content|counter-reset|transform)\s*:|overflow\s*:\s*(hidden|clip)|scale\(|animation\s*:|transition\s*:|#[0-9a-f]{3,8}\b|url\(|@import/i);
});
test('public rules heading is a fixed literal DOM label, not query-selected markup or an inline script', async (t) => {
  const origin = await fixture(t); const r = await fetch(origin + '/display-assets/display.js'); const script = await r.text();
  assert.equal(r.status, 200); assert.equal(r.headers.get('set-cookie'), null); assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML|document\.write/);
  assert.match(script, /heading\.textContent = 'In our shared space'/); assert.match(script, /!information\.querySelector\('\.information-heading'\)/);
  const query = await fetch(origin + '/display-assets/display.js?heading=%3Cscript%3E&layout=rules'); assert.equal(await query.text(), script);
  assert.match(query.headers.get('content-security-policy'), /script-src 'self'/); assert.doesNotMatch(query.headers.get('content-security-policy'), /unsafe-inline|unsafe-eval/);
});
