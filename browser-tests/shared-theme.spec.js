import { test as base, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { URL } from 'node:url';
import { createApp } from '../src/app.js';
import { AnnouncementDraftStore } from '../src/storage/announcement-drafts.js';
import { hashPassword } from '../src/auth/password.js';
const username = 'synthetic-theme'; const password = 'Synthetic theme fixture password only!';
const passwordHash = await hashPassword(password);
const test = base.extend({
  demo: async ({}, use) => {
    const dir = mkdtempSync(join(process.env.PI_SCRATCHPAD_DIR ?? tmpdir(), 'pcc-theme-browser-'));
    const filename = join(dir, 'test.sqlite'); const server = createServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const app = createApp({ demoAuth: { username, passwordHash, sessionSecret: randomBytes(32).toString('hex'), origin }, draftDatabasePath: filename });
    const store = new AnnouncementDraftStore({ filename });
    const draft = store.create({ title: 'Theme rehearsal', body: 'FICTIONAL theme demonstration.', startsAt: null, endsAt: null });
    store.publish(draft.id, 1, 0, 4);
    store.create({ title: 'PRIVATE theme fixture', body: 'Never public.', startsAt: null, endsAt: null });
    server.on('request', app);
    try { await use({ origin }); }
    finally { store.close(); app.locals.closeResources(); await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }); rmSync(dir, { recursive: true, force: true }); }
  },
  baseURL: async ({ demo }, use) => { await use(demo.origin); },
  page: async ({ page }, use) => {
    const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await use(page); expect(errors).toEqual([]);
  },
});
const pages = ['/display', '/auth/sign-in', '/staff/drafts', '/staff/playlist'];
async function login(page) {
  await page.goto('/auth/sign-in'); await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
  await page.getByLabel('Demo username', { exact: true }).fill(username); await page.getByLabel('Demo password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Signed in', exact: true })).toBeVisible();
}
async function open(page, path) {
  await page.goto(path);
  if (path === '/display') await expect(page.locator('#announcement')).toBeVisible();
  else if (path === '/staff/drafts') await expect(page.locator('#save-draft')).toBeEnabled();
  else if (path === '/staff/playlist') await expect(page.locator('#manage-message')).toContainText('Saved management page loaded');
  else await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
}
for (const path of pages) {
  test(`shared theme loads before page CSS and supplies actual colors on ${path}`, async ({ page, demo }) => {
    if (path.startsWith('/staff')) await login(page);
    const urls = []; const themes = [];
    page.on('request', (r) => urls.push(r.url()));
    page.on('response', (r) => { if (r.url() === demo.origin + '/theme.css') themes.push(r.status()); });
    await open(page, path);
    const sheets = await page.evaluate(() => [...document.styleSheets].map((s) => ({ href: new window.URL(s.href).pathname, rules: s.cssRules.length })));
    expect(sheets[0].href).toBe('/theme.css'); expect(sheets[0].rules).toBeGreaterThan(0); expect(themes).toEqual([200]);
    expect(urls.every((u) => new URL(u).origin === demo.origin)).toBe(true);
    await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(16, 14, 13)');
    await expect(page.locator('html')).toHaveCSS('color', 'rgb(255, 255, 255)');
    if (path === '/display') {
      await expect(page.locator('body')).toHaveCSS('background-image', 'linear-gradient(120deg, rgb(142, 9, 38) 61%, rgb(16, 14, 13) 61%)');
      await expect(page.locator('html')).toHaveCSS('font-family', 'Arial, Helvetica, sans-serif');
      await expect(page.locator('button, nav, a, input, form, [tabindex]')).toHaveCount(0);
      await expect(page.locator('body')).not.toContainText('PRIVATE theme fixture');
    } else {
      await expect(page.locator('.card')).toHaveCSS('background-color', 'rgb(30, 23, 26)');
      await expect(page.locator('.card')).toHaveCSS('border-top-color', 'rgb(142, 9, 38)');
      await expect(page.locator('html')).toHaveCSS('font-family', 'system-ui, sans-serif');
      await expect(page.locator('.eyebrow')).toHaveCSS('color', 'rgb(242, 186, 203)');
    }
  });
}
// CSSOM colors are actual rendered values, not merely token declarations.
async function contrast(page, selector, property, backgroundSelector, backgroundProperty = 'background-color') {
  return page.evaluate(({ selector, property, backgroundSelector, backgroundProperty }) => {
    const channels = (s) => s.match(/[\d.]+/g).slice(0, 3).map(Number).map((n) => { const c = n / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });
    const luminance = (color) => { const [r, g, b] = channels(color); return .2126 * r + .7152 * g + .0722 * b; };
    const a = luminance(window.getComputedStyle(document.querySelector(selector)).getPropertyValue(property));
    const background = window.getComputedStyle(document.querySelector(backgroundSelector)).getPropertyValue(backgroundProperty);
    const colors = backgroundProperty === 'background-image' ? [...background.matchAll(/rgb\([^)]+\)/g)].map((m) => m[0]) : [background];
    if (!colors.length) throw new Error('Expected measured gradient colors.');
    return Math.min(...colors.map((color) => { const b = luminance(color); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); }));
  }, { selector, property, backgroundSelector, backgroundProperty });
}
for (const path of pages) {
  test(`representative rendered text and control contrast on ${path}`, async ({ page }) => {
    if (path.startsWith('/staff')) await login(page); await open(page, path);
    if (path === '/display') {
      expect(await contrast(page, '#announcement-title', 'color', 'body', 'background-image')).toBeGreaterThanOrEqual(4.5);
      expect(await contrast(page, '.brand', 'color', 'html')).toBeGreaterThanOrEqual(4.5);
    } else {
      expect(await contrast(page, '.card', 'color', '.card')).toBeGreaterThanOrEqual(4.5);
      expect(await contrast(page, '.eyebrow', 'color', '.card')).toBeGreaterThanOrEqual(4.5);
      const button = path === '/auth/sign-in' ? '#sign-in-form button' : path === '/staff/drafts' ? '#save-draft' : '#manage-refresh';
      await expect(page.locator(button)).toHaveCSS('background-color', 'rgb(142, 9, 38)');
      expect(await contrast(page, button, 'color', button)).toBeGreaterThanOrEqual(4.5);
      expect(await contrast(page, button, 'border-top-color', '.card')).toBeGreaterThanOrEqual(3);
      const input = path === '/auth/sign-in' ? '#username' : path === '/staff/drafts' ? '#draft-body' : '#manage-view';
      expect(await contrast(page, input, 'color', input)).toBeGreaterThanOrEqual(4.5);
      expect(await contrast(page, input, 'border-top-color', input)).toBeGreaterThanOrEqual(3);
      await page.keyboard.press('Tab');
      const focused = page.locator(':focus-visible'); await expect(focused).toHaveCount(1);
      await expect(focused).toHaveCSS('outline-color', 'rgb(255, 255, 255)'); await expect(focused).toHaveCSS('outline-width', '3px');
      expect(await contrast(page, ':focus-visible', 'outline-color', '.card')).toBeGreaterThanOrEqual(3);
    }
  });
}
test('editing only the shared sheet propagates brand color to all four pages', async ({ page }) => {
  await page.route('**/theme.css', async (route) => {
    const r = await route.fetch(); const body = (await r.text()).replace('--color-brand: #8e0926;', '--color-brand: #620b24;');
    await route.fulfill({ response: r, body });
  });
  await open(page, '/auth/sign-in'); await expect(page.locator('.card')).toHaveCSS('border-top-color', 'rgb(98, 11, 36)');
  await login(page);
  for (const path of ['/display', '/staff/drafts', '/staff/playlist']) {
    await open(page, path);
    if (path === '/display') await expect(page.locator('body')).toHaveCSS('background-image', 'linear-gradient(120deg, rgb(98, 11, 36) 61%, rgb(16, 14, 13) 61%)');
    else await expect(page.locator('.card')).toHaveCSS('border-top-color', 'rgb(98, 11, 36)');
  }
});
test('selected private draft uses shared state colors and saving never republishes', async ({ page }) => {
  await login(page); await open(page, '/staff/drafts');
  await page.getByRole('button', { name: 'Theme rehearsal (draft #1)', exact: true }).click();
  const selected = page.locator('#draft-list button[aria-pressed="true"]');
  await expect(selected).toHaveCSS('background-color', 'rgb(51, 21, 31)'); await expect(selected).toHaveCSS('border-top-color', 'rgb(242, 186, 203)');
  await page.locator('#draft-body').fill('PRIVATE changed theme rehearsal.');
  await page.locator('#save-draft').click(); await expect(page.locator('#editor-message')).toContainText('saved');
  const feed = await (await page.request.get('/api/display-feed')).json();
  expect(feed.items).toHaveLength(1); expect(feed.items[0].body).toBe('FICTIONAL theme demonstration.');
});
for (const path of ['/auth/sign-in', '/staff/drafts', '/staff/playlist']) {
  test(`shared palette retains a usable narrow staff layout on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 }); if (path.startsWith('/staff')) await login(page); await open(page, path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    const button = page.locator(path === '/auth/sign-in' ? '#sign-in-form button' : path === '/staff/drafts' ? '#save-draft' : '#manage-refresh');
    expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(48);
  });
}
