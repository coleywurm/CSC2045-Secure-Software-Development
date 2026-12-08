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
test('hours append preserves the complete previous base and announcement stylesheet byte for byte', async (t) => {
  const origin = await fixture(t); const css = await (await fetch(origin + '/display-assets/display.css')).text();
  const base = css.split('\n/* Hours composition:')[0]; assert.notEqual(base, css);
  assert.equal(createHash('sha256').update(base).digest('hex'), 'e269aea91b1f577f1616c7ae70a89dffa3acc53a73469a23bbc74a7f82dc45f0');
});
test('new hours rules are scoped shared-palette layout, not clipping, scaling or remote assets', async (t) => {
  const origin = await fixture(t); const r = await fetch(origin + '/display-assets/display.css'); assert.equal(r.status, 200); assert.equal(r.headers.get('set-cookie'), null);
  const hours = (await r.text()).split('/* Hours composition:')[1]?.split('\n/* Rules composition:')[0]; assert.ok(hours);
  const selectors = [...hours.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim());
  assert.ok(selectors.length > 10); assert.ok(selectors.every((s) => s.includes('.rally-hours')));
  assert.match(hours, /linear-gradient\(120deg, var\(--color-brand\) 61%, var\(--color-background\) 61%\)/);
  assert.doesNotMatch(hours, /overflow\s*:\s*(hidden|clip)|(?:^|[;{])\s*transform\s*:|scale\(|animation\s*:|transition\s*:|#[0-9a-f]{3,8}\b|url\(|@import/i);
});
test('unconfigured public shell keeps neutral brand text and one fixed logo regardless of guessed layout query', async (t) => {
  const origin = await fixture(t); const expected = await (await fetch(origin + '/display')).text();
  const r = await fetch(origin + '/display?layout=hours&controls=true'); assert.equal(r.status, 200); assert.equal(await r.text(), expected);
  assert.equal(r.headers.get('set-cookie'), null); assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal([...expected.matchAll(/<header\b/g)].length, 1); assert.equal([...expected.matchAll(/<img\b/g)].length, 1);
  assert.match(expected, /<div><h1 class="brand">/); assert.match(expected, /<body>/);
  assert.doesNotMatch(expected, /<(?:button|nav|input|a|form|footer)\b/i);
});
