import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createApp } from '../src/app.js';
const fetch = globalThis.fetch;
async function fixture(t) {
  const server = createServer(createApp()); await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }));
  return `http://127.0.0.1:${server.address().port}`;
}
test('public poster shell has one fixed brand header/logo and an initially empty hidden brand slot', async (t) => {
  const origin = await fixture(t); const r = await fetch(origin + '/display'); const html = await r.text();
  assert.equal(r.status, 200); assert.equal(r.headers.get('set-cookie'), null);
  assert.equal([...html.matchAll(/<header\b/g)].length, 1); assert.equal([...html.matchAll(/<img\b/g)].length, 1);
  assert.match(html, /<img class="brand-logo" src="\/display-assets\/panthers-logo.png" width="1440" height="1080" alt="Panthers Esports PCC">/);
  assert.match(html, /<aside id="announcement-brand" aria-label="Panthers E-Sports" hidden><\/aside>/);
  assert.match(html, /id="announcement-title"><\/h2>/); assert.match(html, /id="announcement-body"><\/p>/);
  assert.doesNotMatch(html, /<(?:button|nav|form|input|a|footer)\b|\sstyle=|<style\b/i);
});
test('new poster CSS stays announcement-scoped and uses shared colors without clipping or scaling', async (t) => {
  const origin = await fixture(t); const r = await fetch(origin + '/display-assets/display.css');
  assert.equal(r.status, 200); assert.equal(r.headers.get('set-cookie'), null);
  const css = await r.text(); const poster = css.split('/* Announcement composition:')[1]?.split('\n/* Hours composition:')[0]; assert.ok(poster);
  const selectors = [...poster.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim());
  assert.ok(selectors.length > 5); assert.ok(selectors.every((s) => s.includes('.rally-announcement')));
  assert.match(poster, /linear-gradient\(120deg, var\(--color-brand\) 61%, var\(--color-background\) 61%\)/);
  assert.doesNotMatch(poster, /overflow\s*:\s*hidden|transform|scale\(|animation|transition|#[0-9a-f]{3,8}\b|url\(|@import/i);
});
