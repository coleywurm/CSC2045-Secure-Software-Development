import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { URL } from 'node:url';
import { createApp } from '../src/app.js';
const fetch = globalThis.fetch;
const web = (name) => readFile(new URL(`../src/web/${name}`, import.meta.url), 'utf8');
async function fixture(t) {
  const server = createServer(createApp());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }));
  return `http://127.0.0.1:${server.address().port}`;
}
test('theme is the fixed public file, including with queries, without initializing authentication', async (t) => {
  const origin = await fixture(t); const expected = await web('theme.css');
  for (const suffix of ['', '?file=.env.demo&theme=https://example.invalid/a.css']) {
    const r = await fetch(origin + '/theme.css' + suffix);
    assert.equal(r.status, 200); assert.equal(await r.text(), expected);
    assert.equal(r.headers.get('set-cookie'), null);
    assert.match(r.headers.get('content-security-policy'), /style-src 'self'/);
    assert.doesNotMatch(r.headers.get('content-security-policy'), /unsafe-|img-src/);
  }
});
test('HEAD theme has headers but no body and write methods do not serve it', async (t) => {
  const origin = await fixture(t);
  const head = await fetch(origin + '/theme.css', { method: 'HEAD' });
  assert.equal(head.status, 200); assert.equal(await head.text(), '');
  assert.match(head.headers.get('content-type'), /text\/css/); assert.equal(head.headers.get('set-cookie'), null);
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) assert.equal((await fetch(origin + '/theme.css', { method })).status, 404);
});
test('shared theme does not expose a static directory or private filenames', async (t) => {
  const origin = await fixture(t);
  for (const path of ['/theme.css/.env.demo', '/theme.css/announcements.sqlite', '/theme.css.bak', '/theme.css.map', '/display-assets/theme.css', '/theme/.env.demo']) {
    const r = await fetch(origin + path); assert.equal(r.status, 404); assert.equal(r.headers.get('set-cookie'), null);
  }
});
for (const filename of ['display.html', 'sign-in.html', 'drafts.html', 'staff-playlist.html']) {
  test(`${filename} loads the shared theme exactly once before page styles without inline CSS`, async () => {
    const html = await web(filename);
    const sheets = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => m[1]);
    assert.equal(sheets[0], '/theme.css'); assert.equal(sheets.filter((s) => s === '/theme.css').length, 1);
    assert.ok(sheets.length >= 2); assert.doesNotMatch(html, /<style\b|\sstyle=|https?:\/\//i);
  });
}
test('expanding the retained display base reproduces the pre-theme stylesheet byte for byte', async () => {
  // Preserve other templates while announcement-only composition rules are appended.
  const values = new Map([...(await web('theme.css')).matchAll(/(--[a-z-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]));
  const base = (await web('display.css')).split('\n/* Announcement composition:')[0];
  const expanded = base.replace(/var\((--[a-z-]+)\)/g, (_match, token) => values.get(token));
  assert.equal(createHash('sha256').update(expanded).digest('hex'), '16f33c83a87d2e41d0103b9a982b23935fc842af8ac66fe028432641a685801a');
});
test('page CSS references declared shared values instead of duplicating palette literals', async () => {
  const theme = await web('theme.css');
  const declared = [...theme.matchAll(/(--[a-z-]+)\s*:/g)].map((m) => m[1]);
  assert.equal(new Set(declared).size, declared.length);
  assert.match(theme, /--color-brand: #8e0926;/); assert.match(theme, /--color-background: #100e0d;/);
  assert.match(theme, /--color-text: #fff;/);
  assert.doesNotMatch(theme, /@import|url\(|https?:|!important/i);
  for (const name of ['display.css', 'sign-in.css', 'drafts.css']) {
    const css = await web(name); assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i);
    assert.doesNotMatch(css, /--[a-z-]+\s*:/); // A page must not shadow shared tokens.
    for (const [, token] of css.matchAll(/var\((--[a-z-]+)\)/g)) assert.ok(declared.includes(token), `${name}: ${token} missing`);
  }
});
