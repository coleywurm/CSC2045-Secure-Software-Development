import { test as base, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { AnnouncementDraftStore } from '../src/storage/announcement-drafts.js';
import { hashPassword } from '../src/auth/password.js';
import { readContentPages } from './content-page-helpers.js';
const username = 'synthetic-tv'; const password = 'Synthetic TV integration password only!';
const passwordHash = await hashPassword(password);
const text = { title: 'Fictional display item', body: 'Fictional course-demo introduction.', startsAt: null, endsAt: null };
const test = base.extend({
  demo: async ({}, use) => {
    const directory = mkdtempSync(join(tmpdir(), 'pcc-tv-pages-')); const filename = join(directory, 'test.sqlite');
    const server = createServer(); await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.address().port}`; let now = Date.now();
    const app = createApp({ demoAuth: { username, passwordHash, sessionSecret: randomBytes(32).toString('hex'), origin }, draftDatabasePath: filename, now: () => now });
    const store = new AnnouncementDraftStore({ filename, now: () => now }); server.on('request', app);
    try { await use({ store, origin, now: () => now, advance: (ms) => { now += ms; } }); }
    finally { store.close(); app.locals.closeResources(); await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }); rmSync(directory, { recursive: true, force: true }); }
  },
  baseURL: async ({ demo }, use) => { await use(demo.origin); },
  page: async ({ page }, use) => { const errors = []; page.on('pageerror', (error) => errors.push(error.message)); await use(page); expect(errors).toEqual([]); },
});
function data(kind, maximum, now) {
  const content = { ...text, title: maximum ? 'M'.repeat(120) : text.title, body: maximum ? 'M'.repeat(240) : text.body };
  if (kind === 'announcement') return { ...content, body: maximum ? 'W'.repeat(2000) : text.body };
  if (kind === 'countdown') return { ...content, contentType: kind, targetAt: now + 600000, body: maximum ? 'W'.repeat(2000) : text.body };
  const value = (n, prefix) => maximum ? prefix + 'W'.repeat(n - prefix.length) : prefix;
  const contentData = kind === 'hours' ? { rows: Array.from({ length: maximum ? 7 : 3 }, (_, i) => ({ label: value(40, `Day${i}`), hours: value(80, `Hours${i}`) })) }
    : kind === 'rules' ? { rules: Array.from({ length: maximum ? 6 : 3 }, (_, i) => value(120, `Rule${i}`)) }
      : kind === 'rankings' ? { rows: Array.from({ length: maximum ? 10 : 3 }, (_, i) => ({ team: value(40, `Team${i}`), points: i === 0 ? 0 : 999999 })) }
        : kind === 'signup' ? { steps: Array.from({ length: 3 }, (_, i) => value(120, `Step${i}`)) }
          : kind === 'news-placeholder' ? { headlines: Array.from({ length: 3 }, (_, i) => value(120, `Headline${i}`)) } : {};
  return { ...content, contentType: kind, contentData };
}
function seed(demo, input = { ...text, body: 'W'.repeat(2000) }) { const d = demo.store.create(input); demo.store.publish(d.id, 1, 0, 4); return d; }
function versions(store, id) { return { version: store.get(id).version, publicationVersion: store.publicationStatus(id).publicationVersion, managementVersion: store.managementStatus(id).managementVersion }; }
async function refresh(page) { await page.getByRole('button', { name: 'Refresh published content', exact: true }).click(); await expect(page.getByRole('button', { name: 'Refresh published content', exact: true })).toBeEnabled(); }
async function freeze(page) { await page.clock.install({ time: new Date('2040-01-01T00:00:00Z') }); await page.clock.pauseAt(new Date('2040-01-01T00:00:01Z')); }
async function advance(page, demo, ms) {
  while (ms > 0) { const step = Math.min(5000, ms); demo.advance(step); await page.clock.runFor(step); await expect(page.getByRole('button', { name: 'Refresh published content', exact: true })).toBeEnabled(); ms -= step; }
}
async function geometry(page) {
  expect(await page.locator('body').evaluate((node) => node.classList.contains('tv-mode'))).toBe(true);
  const result = await page.evaluate(() => {
    const article = document.querySelector('#announcement');
    const selectors = ['header', '#display-status', 'nav', '#announcement', 'footer', '#announcement-title', '#announcement-body', '#display-information', '#countdown', '#countdown-target'];
    const bad = selectors.filter((selector) => {
      const node = document.querySelector(selector); if (!node || node.hidden || node.getClientRects().length === 0) return false;
      const rect = node.getBoundingClientRect();
      return rect.left < window.innerWidth * .05 - 1 || rect.right > window.innerWidth * .95 + 1
        || rect.top < window.innerHeight * .05 - 1 || rect.bottom > window.innerHeight * .95 + 1;
    });
    return { bad, fits: article.scrollHeight <= article.clientHeight + 1 && article.scrollWidth <= article.clientWidth + 1,
      noScroll: document.documentElement.scrollHeight <= window.innerHeight + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1,
      font: Number.parseFloat(window.getComputedStyle(document.querySelector('#announcement-body')).fontSize),
      hiddenOverflow: [article, document.body].some((node) => window.getComputedStyle(node).overflowY === 'hidden') };
  });
  expect(result.bad).toEqual([]); expect(result.fits).toBe(true); expect(result.noScroll).toBe(true); expect(result.font).toBeGreaterThanOrEqual(20); expect(result.hiddenOverflow).toBe(false);
}
const kinds = ['announcement','countdown','hours','rules','rankings','signup','news-placeholder','photo-placeholder'];
for (const [width, height] of [[1920,1080],[1366,768],[1280,720]]) {
  for (const kind of kinds) {
    for (const maximum of [false, true]) {
      test(`${kind} ${maximum ? 'MAXIMUM' : 'sample'} all pages fully preserved and5% safe at${width}x${height}`, async ({ page, demo }) => {
        const input = data(kind, maximum, demo.now()); seed(demo, input);
        const requests = []; page.on('request', (request) => requests.push(request.url()));
        await page.setViewportSize({ width, height }); await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto('/display');
        await expect(page.locator('#announcement-title')).toHaveText(input.title);
        const contents = await readContentPages(page, async () => {
          await geometry(page); await expect(page.locator('#announcement-title')).toHaveText(input.title);
          expect(await page.locator('#announcement img, #announcement script, #announcement a').count()).toBe(0);
          if (kind === 'news-placeholder') await expect(page.locator('#display-information')).toContainText('RSS NOT CONNECTED');
          if (kind === 'photo-placeholder') await expect(page.locator('#display-information')).toContainText('Uploads NOT CONNECTED');
          if (['hours','rules','rankings','signup'].includes(kind)) await expect(page.locator('#display-information')).toContainText('Course demo');
          return { body: await page.locator('#announcement-body').textContent(),
            entries: await page.locator('#display-information tbody tr').evaluateAll((nodes) => nodes.map((node) => ({ header: node.querySelector('th').textContent, cells: [...node.querySelectorAll('td')].map((n) => n.textContent) }))),
            list: await page.locator('#display-information li').allTextContents(), start: await page.locator('#display-information ol').evaluateAll((nodes) => nodes.map((n) => n.start)) };
        });
        if (['announcement','countdown'].includes(kind)) expect(contents.map((c) => c.body).join('')).toBe(input.body);
        else { expect(contents.some((c) => c.body === input.body)).toBe(true); expect(contents.every((c) => c.body === '' || c.body === input.body)).toBe(true); }
        const entries = contents.flatMap((c) => c.entries);
        if (kind === 'hours') expect(entries).toEqual(input.contentData.rows.map((r) => ({ header: r.label, cells: [r.hours] })));
        if (kind === 'rankings') expect(entries).toEqual(input.contentData.rows.map((r, i) => ({ header: String(i + 1), cells: [r.team, String(r.points)] })));
        if (['rules','signup','news-placeholder'].includes(kind)) {
          const field = kind === 'rules' ? 'rules' : kind === 'signup' ? 'steps' : 'headlines';
          expect(contents.flatMap((c) => c.list)).toEqual(input.contentData[field]);
          let start = 1; for (const c of contents) { if (c.list.length && kind !== 'news-placeholder') expect(c.start).toEqual([start]); start += c.list.length; }
        }
        const logo = await page.locator('.brand-logo').evaluate((node) => ({ loaded: node.complete && node.naturalWidth > 0, natural: node.naturalWidth / node.naturalHeight, display: node.clientWidth / node.clientHeight }));
        expect(logo.loaded).toBe(true); expect(Math.abs(logo.natural - logo.display)).toBeLessThan(.03);
        expect(requests.every((url) => url.startsWith(demo.origin + '/'))).toBe(true);
        expect(requests.some((url) => /\/(staff|auth|uploads|register|rss)(\/|\?|$)/.test(url))).toBe(false);
        if (maximum && ['announcement','countdown','hours','rankings','rules'].includes(kind)) expect(contents.length).toBeGreaterThan(1);
      });
    }
  }
}
test('30second page dwell survives polls then advances every page before next snapshot', async ({ page, demo }) => {
  seed(demo); seed(demo, { ...text, title: 'Second item' }); await freeze(page); await page.goto('/display');
  await expect(page.locator('#display-status')).toContainText('Page 1 of'); const count = Number(/of (\d+)\./.exec((await page.locator('#display-status').textContent()).split('Page ')[1])[1]);
  expect(count).toBeGreaterThan(1); const first = await page.locator('#announcement-body').textContent();
  await advance(page, demo, 15000); await expect(page.locator('#announcement-body')).toHaveText(first); await expect(page.locator('#display-status')).toContainText('Page 1 of');
  await advance(page, demo, 14999); await expect(page.locator('#announcement-body')).toHaveText(first); await expect(page.locator('#display-status')).toContainText('Page 1 of');
  await advance(page, demo, 1); await expect(page.locator('#display-status')).toContainText('Page 2 of');
  for (let index = 2; index < count; index++) { await advance(page, demo, 30000); await expect(page.locator('#display-status')).toContainText(`Page ${index + 1} of`); }
  await advance(page, demo, 30000); await expect(page.locator('#announcement-title')).toHaveText('Second item');
});
test('manual content-page wrap pauses, announcement navigation skips pages, resume gets full30seconds', async ({ page, demo }) => {
  seed(demo); seed(demo, { ...text, title: 'Second item' }); await freeze(page); await page.goto('/display');
  await expect(page.locator('#next-page')).toBeVisible(); await page.getByRole('button', { name: 'Previous content page', exact: true }).focus(); await page.keyboard.press('Enter');
  const status = await page.locator('#display-status').textContent(); const match = /Page (\d+) of (\d+)/.exec(status); expect(match[1]).toBe(match[2]); await expect(page.locator('#display-status')).toContainText('Rotation paused');
  await advance(page, demo, 60000); await expect(page.locator('#display-status')).toHaveText(status);
  await page.getByRole('button', { name: 'Next announcement', exact: true }).click(); await expect(page.locator('#announcement-title')).toHaveText('Second item');
  await page.getByRole('button', { name: 'Previous announcement', exact: true }).click(); await expect(page.locator('#display-status')).toContainText('Page 1 of');
  await page.getByRole('button', { name: 'Resume rotation', exact: true }).click(); await advance(page, demo, 29999); await expect(page.locator('#display-status')).toContainText('Page 1 of');
  await advance(page, demo, 1); await expect(page.locator('#display-status')).toContainText('Page 2 of');
});
test('priority and unrelated publication retain the selected page and its running dwell', async ({ page, demo }) => {
  const first = seed(demo); seed(demo, { ...text, title: 'Other' }); await freeze(page); await page.goto('/display'); await expect(page.locator('#next-page')).toBeVisible();
  await advance(page, demo, 30000); await expect(page.locator('#display-status')).toContainText('Page 2 of'); const body = await page.locator('#announcement-body').textContent();
  await advance(page, demo, 10000); demo.store.manage(first.id, 'priority', versions(demo.store, first.id), 20); seed(demo, { ...text, title: 'New unrelated item' });
  await refresh(page); await expect(page.locator('#announcement-body')).toHaveText(body); await expect(page.locator('#display-status')).toContainText('Item 3 of 3. Page 2 of');
  await advance(page, demo, 19999); await expect(page.locator('#announcement-body')).toHaveText(body);
  const total = Number(/Page 2 of (\d+)/.exec(await page.locator('#display-status').textContent())[1]);
  await advance(page, demo, 1);
  if (total >= 3) await expect(page.locator('#display-status')).toContainText('Page 3 of');
  else await expect(page.locator('#announcement-title')).not.toHaveText(text.title);
});
test('malformed later feed clears every page and recovery cannot navigate stale fragments', async ({ page, demo }) => {
  seed(demo); seed(demo, { ...text, title: 'Other' }); await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto('/display');
  await page.getByRole('button', { name: 'Next content page', exact: true }).click();
  await page.route('**/api/display-feed', (route) => { const result = demo.store.displayEnvelope(); result.items[1].body = {}; return route.fulfill({ contentType: 'application/json', body: JSON.stringify(result) }); });
  await refresh(page); await expect(page.locator('#display-status')).toContainText('Display unavailable'); await expect(page.locator('#announcement-body')).toHaveText('');
  await page.locator('#next-page').evaluate((node) => node.dispatchEvent(new window.Event('click'))); await expect(page.locator('#announcement-body')).toHaveText('');
  await page.unroute('**/api/display-feed'); await refresh(page); await expect(page.locator('#display-status')).toContainText('Page 1 of'); await expect(page.locator('#display-status')).toContainText('Rotation paused');
});
test('resize and large-font/short-window fallbacks preserve full content without silent autoresume', async ({ page, demo }) => {
  seed(demo); await page.goto('/display'); await page.getByRole('button', { name: 'Next content page', exact: true }).click();
  await page.setViewportSize({ width: 360, height: 800 }); await expect(page.locator('#fit-warning')).toContainText('not TV-fit');
  await expect(page.locator('#announcement-body')).toHaveText('W'.repeat(2000)); await expect(page.locator('#display-status')).toContainText('Rotation paused');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.setViewportSize({ width: 1280, height: 720 }); await expect(page.locator('#fit-warning')).toBeHidden(); await expect(page.locator('#display-status')).toContainText('Rotation paused');
  await page.evaluate(() => { document.documentElement.style.fontSize = '100px'; window.dispatchEvent(new window.Event('resize')); });
  await expect(page.locator('#fit-warning')).toBeVisible(); await expect(page.locator('#announcement-body')).toHaveText('W'.repeat(2000));
  await page.evaluate(() => { document.documentElement.style.fontSize = ''; window.dispatchEvent(new window.Event('resize')); });
  await page.setViewportSize({ width: 1280, height: 500 }); await expect(page.locator('#fit-warning')).toBeVisible(); await expect(page.locator('#announcement-body')).toHaveText('W'.repeat(2000));
});
test('countdown continues on a paused content page and pagehide clears its page cache', async ({ page, demo }) => {
  seed(demo, { ...text, body: 'W'.repeat(2000), contentType: 'countdown', targetAt: demo.now() + 4000 }); await freeze(page); await page.goto('/display');
  await page.getByRole('button', { name: 'Next content page', exact: true }).click(); await advance(page, demo, 4000); await expect(page.getByRole('timer')).toHaveText('Countdown complete');
  await expect(page.locator('#display-status')).toContainText('Page 2 of');
  await page.evaluate(() => window.dispatchEvent(new window.Event('pagehide'))); await expect(page.locator('#countdown')).toHaveText(''); await expect(page.locator('#announcement-body')).toHaveText('');
  await page.locator('#previous-page').evaluate((node) => node.dispatchEvent(new window.Event('click'))); await expect(page.locator('#announcement-body')).toHaveText('');
  await page.evaluate(() => window.dispatchEvent(new window.PageTransitionEvent('pageshow', { persisted: true }))); await expect(page.locator('#display-status')).toContainText('Page 1 of'); await expect(page.getByRole('timer')).toHaveText('Countdown complete');
});
test('offline and hidden/reduced-motion preserve safe pause and cannot resurrect stale pages', async ({ page, demo, context }) => {
  seed(demo); await freeze(page); await page.goto('/display'); await page.getByRole('button', { name: 'Next content page', exact: true }).click();
  await page.getByRole('button', { name: 'Resume rotation', exact: true }).click(); await page.emulateMedia({ reducedMotion: 'reduce' }); await advance(page, demo, 60000);
  await expect(page.locator('#display-status')).toContainText('Page 2 of');
  await context.setOffline(true); await expect(page.locator('#announcement-body')).toHaveText(''); await expect(page.locator('#display-status')).toContainText('Display unavailable');
  await context.setOffline(false); await expect(page.locator('#display-status')).toContainText('Page 1 of'); await expect(page.locator('#display-status')).toContainText('Rotation paused');
});
test('resize clamps the selected content page without restarting paused rotation', async ({ page, demo }) => {
  seed(demo); await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto('/display');
  await page.getByRole('button', { name: 'Next content page', exact: true }).click();
  await page.setViewportSize({ width: 1920, height: 1080 }); await expect(page.locator('#display-status')).toContainText('Page 2 of');
  await geometry(page); await refresh(page); await expect(page.locator('#display-status')).toContainText('Page 2 of');
  await expect(page.locator('#display-status')).toContainText('Rotation paused');
});
test('hidden/visible transitions never silently resume a selected content page after30seconds', async ({ page, demo }) => {
  seed(demo); await freeze(page); await page.goto('/display'); await page.getByRole('button', { name: 'Next content page', exact: true }).click();
  await page.getByRole('button', { name: 'Resume rotation', exact: true }).click();
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new window.Event('visibilitychange')); });
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new window.Event('visibilitychange')); });
  await advance(page, demo, 60000); await expect(page.locator('#display-status')).toContainText('Page 2 of');
  await expect(page.locator('#display-status')).toContainText('Rotation paused');
});
test('rendered Unicode/combining/emoji pages reconstruct exactly and remain within measured bounds', async ({ page, demo }) => {
  const body = '👩🏽‍💻e\u0301🇺🇸\n'.repeat(100); seed(demo, { ...text, body });
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto('/display');
  const chunks = await readContentPages(page, async () => { await geometry(page); return page.locator('#announcement-body').textContent(); });
  expect(chunks.length).toBeGreaterThan(1); expect(chunks.join('')).toBe(body.trim());
});
async function login(page) {
  await page.goto('/auth/sign-in'); await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
  await page.getByLabel('Demo username', { exact: true }).fill(username); await page.getByLabel('Demo password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click(); await page.getByRole('link', { name: 'Open announcement drafts', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save draft', exact: true })).toBeEnabled();
}
async function publish(page) {
  await page.getByRole('button', { name: 'Review publication', exact: true }).click(); await expect(page.getByLabel('I want to publish this saved version.', { exact: true })).not.toBeChecked();
  await page.getByLabel('I want to publish this saved version.', { exact: true }).check(); await page.getByRole('button', { name: 'Publish reviewed version', exact: true }).click();
  await expect(page.locator('#editor-message')).toContainText('published as a separate copy');
}
test('real editor/review/private edit/republish/priority/archive/restore integrate with measured public pages', async ({ page, browser, demo }) => {
  const context = await browser.newContext({ baseURL: demo.origin });
  try {
    const staff = await context.newPage(); await login(staff); await staff.getByLabel('Title', { exact: true }).fill(text.title); await staff.getByLabel('Announcement text', { exact: true }).fill('W'.repeat(2000));
    await staff.getByRole('button', { name: 'Save draft', exact: true }).click(); await expect(staff.locator('#editor-message')).toContainText('Draft saved'); await publish(staff);
    await page.goto('/display'); await page.getByRole('button', { name: 'Next content page', exact: true }).click(); const chunk = await page.locator('#announcement-body').textContent();
    await staff.getByLabel('Announcement text', { exact: true }).fill('Private revised introduction.'); await staff.getByRole('button', { name: 'Save changes', exact: true }).click(); await expect(staff.locator('#editor-message')).toContainText('Draft saved');
    await refresh(page); await expect(page.locator('#announcement-body')).toHaveText(chunk); await expect(page.locator('#display-status')).toContainText('Page 2 of');
    await publish(staff); await refresh(page); await expect(page.locator('#announcement-body')).toHaveText('Private revised introduction.'); await expect(page.locator('#display-status')).toContainText('Page 1 of 1');
    await staff.getByRole('link', { name: 'Playlist ordering and archive', exact: true }).click(); await staff.locator('#manage-list button').click();
    await staff.getByLabel('Display priority (lower first)', { exact: true }).fill('22'); await staff.getByRole('button', { name: 'Apply display priority', exact: true }).click(); await expect(staff.locator('#manage-message')).toContainText('Display priority applied');
    staff.once('dialog', (d) => d.accept()); await staff.getByRole('button', { name: 'Archive saved record…', exact: true }).click(); await expect(staff.locator('#manage-message')).toContainText('Record archived');
    await refresh(page); await expect(page.locator('#announcement-body')).toHaveText(''); await expect(page.locator('#display-status')).toContainText('No published');
    await staff.getByLabel('View', { exact: true }).selectOption('true'); await staff.locator('#manage-list button').click(); await staff.getByRole('button', { name: 'Restore private draft', exact: true }).click(); await expect(staff.locator('#manage-message')).toContainText('Nothing republished');
    await refresh(page); await expect(page.locator('#announcement-body')).toHaveText('');
    await staff.getByLabel('View', { exact: true }).selectOption('false'); await staff.locator('#manage-list button').click(); await staff.getByRole('link', { name: 'Open this saved record in the draft editor', exact: true }).click(); await publish(staff);
    await refresh(page); await expect(page.locator('#announcement-body')).toHaveText('Private revised introduction.'); await geometry(page);
  } finally { await context.close(); }
});
