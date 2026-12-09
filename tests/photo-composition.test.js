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
test('photo append preserves the entire earlier stylesheet and all seven accepted compositions', async (t) => {
  const origin = await fixture(t); const css = await (await fetch(origin + '/display-assets/display.css')).text(); const base = css.split('\n/* Photo composition:')[0]; assert.notEqual(base, css);
  assert.equal(createHash('sha256').update(base).digest('hex'), '9a511a9690f645d2a4a286356fe9124e9bcd3e5c7dd3c4a8f21ac87ab53186a6');
});
test('photo styles stay scoped with token-only CSS illustration and no clipping scaling remote assets or generated text', async (t) => {
  const origin = await fixture(t); const r = await fetch(origin + '/display-assets/display.css'); assert.equal(r.status, 200); assert.equal(r.headers.get('set-cookie'), null);
  const css = (await r.text()).split('/* Photo composition:')[1]; assert.ok(css); const selectors = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim());
  assert.deepEqual(selectors.filter((s) => s.startsWith('@media')), ['@media (max-height: 690px)']); assert.ok(selectors.length > 20); assert.ok(selectors.filter((s) => !s.startsWith('@media')).every((s) => s.includes('.rally-photo-placeholder')));
  assert.match(css, /conic-gradient\(at 50% 0%/); assert.match(css, /\.photo-art/); assert.doesNotMatch(css, /(?:^|[;{])\s*(?:content|counter-reset|transform|clip-path)\s*:|overflow\s*:\s*(hidden|clip)|scale\(|animation\s*:|transition\s*:|#[0-9a-f]{3,8}\b|url\(|@import/i);
});
test('public photo decoration uses fixed literal text and hidden shapes without image or submission channels', async (t) => {
  const origin = await fixture(t); const r = await fetch(origin + '/display-assets/display.js'); const script = await r.text(); assert.equal(r.status, 200); assert.equal(r.headers.get('set-cookie'), null);
  assert.match(script, /heading\.textContent = 'Photo spotlight · Placeholder'/); assert.match(script, /caption\.textContent = 'Illustration · Not a student photo'/); assert.match(script, /art\.setAttribute\('aria-hidden', 'true'\)/); assert.match(script, /label\.textContent = placeholder\.textContent/);
  assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML|document\.write|createElement\('(img|svg|input|form|canvas|video)'\)|https?:\/\/|Submit through|future approved form/);
  const query = await fetch(origin + '/display-assets/display.js?photo=https://example.invalid&caption=FORGED'); assert.equal(await query.text(), script); assert.match(query.headers.get('content-security-policy'), /script-src 'self'/); assert.doesNotMatch(query.headers.get('content-security-policy'), /unsafe-inline|unsafe-eval/);
});
