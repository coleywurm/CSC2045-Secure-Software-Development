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
test('countdown append preserves the entire previous stylesheet including all three accepted compositions', async (t) => {
  const origin = await fixture(t); const css = await (await fetch(origin + '/display-assets/display.css')).text(); const base = css.split('\n/* Countdown composition:')[0]; assert.notEqual(base, css);
  assert.equal(createHash('sha256').update(base).digest('hex'), 'f5da0dbf442e754e5d7b430c6a3ec2c3462dd8906c6fcf108d1da7e3fb2c638a');
});
test('countdown shell has one empty non-live semantic timer and four empty hidden-duplicate visual units', async (t) => {
  const origin = await fixture(t); const r = await fetch(origin + '/display'); const html = await r.text(); assert.equal(r.status, 200); assert.equal(r.headers.get('set-cookie'), null);
  assert.equal([...html.matchAll(/role="timer"/g)].length, 1); assert.match(html, /id="countdown" class="visually-hidden" role="timer" aria-live="off" aria-label="Time remaining" hidden><\/p>/);
  assert.match(html, /id="countdown-panel" aria-label="Fictional countdown" hidden>/); assert.match(html, /class="countdown-grid" aria-hidden="true" hidden>/);
  assert.deepEqual([...html.matchAll(/<strong data-countdown-unit="([a-z]+)"><\/strong>/g)].map((m) => m[1]), ['days', 'hours', 'minutes', 'seconds']);
  assert.match(html, /id="countdown-target" hidden><\/p>/); assert.match(html, /Course demo · Fictional countdown/);
  assert.doesNotMatch(html, /Starfall|New Horizons|<button|<nav|<footer|\sstyle=|<style\b/);
});
test('countdown CSS is scoped shared-palette layout without clipping scaling animation or remote assets', async (t) => {
  const origin = await fixture(t); const r = await fetch(origin + '/display-assets/display.css'); assert.equal(r.status, 200); assert.equal(r.headers.get('set-cookie'), null);
  const css = (await r.text()).split('/* Countdown composition:')[1]?.split('\n/* Rankings composition:')[0]; assert.ok(css);
  const selectors = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()); assert.ok(selectors.length > 20);
  assert.deepEqual(selectors.filter((s) => s.startsWith('@media')), ['@media (max-height: 690px)']);
  assert.ok(selectors.filter((s) => !s.startsWith('@media')).every((s) => s.includes('.rally-countdown')));
  assert.match(css, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/); assert.match(css, /font-variant-numeric: tabular-nums/);
  assert.doesNotMatch(css, /(?:^|[;{])\s*transform\s*:|overflow\s*:\s*(hidden|clip)|scale\(|animation\s*:|transition\s*:|#[0-9a-f]{3,8}\b|url\(|@import/i);
});
