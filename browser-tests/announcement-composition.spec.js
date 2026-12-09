import { test as base, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { AnnouncementDraftStore } from '../src/storage/announcement-drafts.js';
import { hashPassword } from '../src/auth/password.js';
import { freezeDisplayClock, advanceDisplay, refreshDisplay, readContentPages, visibleDisplayText } from './content-page-helpers.js';
const passwordHash = await hashPassword('Synthetic composition fixture only!');
const sample = { title: 'Find your people.', body: 'FICTIONAL DEMO · Friendly matches, new teammates and good competition. No experience required.', startsAt: null, endsAt: null };
const test = base.extend({
  demo: async ({}, use) => {
    const dir = mkdtempSync(join(process.env.PI_SCRATCHPAD_DIR ?? tmpdir(), 'pcc-composition-')); const filename = join(dir, 'test.sqlite');
    const server = createServer(); await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.address().port}`; let now = Date.now();
    const app = createApp({ demoAuth: { username: 'synthetic-poster', passwordHash, sessionSecret: randomBytes(32).toString('hex'), origin }, draftDatabasePath: filename, now: () => now });
    const store = new AnnouncementDraftStore({ filename, now: () => now }); server.on('request', app);
    try { await use({ store, origin, now: () => now, advance: (ms) => { now += ms; } }); }
    finally { store.close(); app.locals.closeResources(); await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }); rmSync(dir, { recursive: true, force: true }); }
  },
  baseURL: async ({ demo }, use) => { await use(demo.origin); },
  page: async ({ page }, use) => { const errors = []; page.on('pageerror', (e) => errors.push(e.message)); await freezeDisplayClock(page); await use(page); expect(errors).toEqual([]); },
});
function seed(demo, value = sample) { const d = demo.store.create(value); demo.store.publish(d.id, 1, 0, 4); return d; }
async function poster(page) {
  await expect(page.locator('body')).toHaveClass(/rally-announcement/);
  await expect(page.locator('#announcement')).toBeVisible();
  await expect(page.locator('#announcement-brand > header')).toHaveCount(1);
  await expect(page.locator('header, img.brand-logo')).toHaveCount(2); // Exactly one of each; no duplicated branding.
  await expect(page.locator('body')).toHaveCSS('background-image', 'linear-gradient(120deg, rgb(142, 9, 38) 61%, rgb(16, 14, 13) 61%)');
  await expect(page.locator('#announcement')).toHaveCSS('border-left-width', '0px');
  await expect(page.locator('#announcement')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  const geometry = await page.evaluate(() => {
    const copy = document.querySelector('#announcement .copy').getBoundingClientRect(); const header = document.querySelector('header').getBoundingClientRect();
    const logo = document.querySelector('.brand-logo'); const r = logo.getBoundingClientRect(); const panel = document.querySelector('#announcement');
    const rects = [copy, header, r];
    return { gap: header.left - copy.right, safe: rects.every((b) => b.left >= window.innerWidth * .05 - 1 && b.right <= window.innerWidth * .95 + 1 && b.top >= window.innerHeight * .05 - 1 && b.bottom <= window.innerHeight * .95 + 1),
      logoWidth: r.width, loaded: logo.complete && logo.naturalWidth > 0, aspect: Math.abs(r.width / r.height - logo.naturalWidth / logo.naturalHeight),
      fits: panel.scrollHeight <= panel.clientHeight + 1 && panel.scrollWidth <= panel.clientWidth + 1,
      noScroll: document.documentElement.scrollHeight <= window.innerHeight + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1,
      clipped: [document.body, panel].some((n) => window.getComputedStyle(n).overflowY === 'hidden') };
  });
  expect(geometry.gap).toBeGreaterThanOrEqual(31); expect(geometry.safe).toBe(true); expect(geometry.loaded).toBe(true);
  expect(geometry.logoWidth).toBeGreaterThanOrEqual(239); expect(geometry.aspect).toBeLessThan(.03);
  expect(geometry.fits).toBe(true); expect(geometry.noScroll).toBe(true); expect(geometry.clipped).toBe(false);
  await expect(page.locator('button,nav,a,input,form,[tabindex]')).toHaveCount(0);
  expect(await visibleDisplayText(page)).not.toMatch(/Page \d+ of|Item \d+ of|rotation|viewport|Refresh published/i);
}
async function neutral(page) {
  await expect(page.locator('#holding')).toBeVisible(); await expect(page.locator('body')).not.toHaveClass(/rally-announcement/);
  await expect(page.locator('body > header')).toHaveCount(1); await expect(page.locator('#announcement-brand')).toBeHidden();
  await expect(page.locator('#announcement-title')).toHaveText(''); await expect(page.locator('#announcement-body')).toHaveText('');
  await expect(page.locator('body')).toHaveCSS('background-image', 'none'); await expect(page.locator('.brand-logo')).toBeVisible();
}
for (const [width, height] of [[1920, 1080], [1366, 768], [1280, 720], [1366, 600], [900, 560]]) {
  test(`announcement uses reference-like split composition at ${width}x${height}`, async ({ page, demo }) => {
    seed(demo); await page.setViewportSize({ width, height }); await page.goto('/display'); await poster(page);
    await expect(page.locator('#announcement-title')).toHaveText(sample.title); await expect(page.locator('#announcement-body')).toHaveText(sample.body);
    await expect(page.locator('#announcement')).not.toHaveClass(/compact-type|stacked/);
    expect(await page.locator('#announcement-title').evaluate((n) => Number.parseFloat(window.getComputedStyle(n).fontSize))).toBeGreaterThanOrEqual(width * .065);
    await expect(page.locator('.scope')).toHaveText('Course demo · Fictional examples');
  });
}
test('minimum eligible landscape preserves the maximum title and every body character on timed pages', async ({ page, demo }) => {
  const input = { ...sample, title: 'M'.repeat(120), body: 'W'.repeat(2000) }; seed(demo, input);
  await page.setViewportSize({ width: 900, height: 560 }); await page.goto('/display');
  const chunks = await readContentPages(page, async () => { await poster(page); await expect(page.locator('#announcement-title')).toHaveText(input.title); return page.locator('#announcement-body').textContent(); });
  expect(chunks.length).toBeGreaterThan(1); expect(chunks.join('')).toBe(input.body);
});
const otherKinds = ['countdown', 'hours', 'rules', 'rankings', 'signup', 'news-placeholder', 'photo-placeholder'];
function content(kind, now) {
  const value = { ...sample, title: `Fictional ${kind}`, contentType: kind };
  if (kind === 'countdown') return { ...value, targetAt: now + 600000 };
  const data = { hours: { rows: [{ label: 'Sample day', hours: 'Sample hours' }] }, rules: { rules: ['Respect every player.'] }, rankings: { rows: [{ team: 'Fictional team', points: 0 }] }, signup: { steps: ['Ask staff for fictional demo details.'] }, 'news-placeholder': { headlines: ['Fictional disconnected headline.'] }, 'photo-placeholder': {} };
  return { ...value, contentData: data[kind] };
}
for (const kind of otherKinds) {
  test(`automatic announcement to ${kind} and back restores each layout without duplicate branding`, async ({ page, demo }) => {
    seed(demo); seed(demo, content(kind, demo.now())); await page.goto('/display'); await poster(page);
    await advanceDisplay(page, 29999, demo.advance); await expect(page.locator('#announcement-title')).toHaveText(sample.title);
    await advanceDisplay(page, 1, demo.advance); await expect(page.locator('#announcement-title')).toHaveText(`Fictional ${kind}`);
    await expect(page.locator('body')).not.toHaveClass(/rally-announcement/);
    if (['hours', 'rules', 'countdown', 'rankings', 'signup', 'news-placeholder', 'photo-placeholder'].includes(kind)) {
      await expect(page.locator('body')).toHaveClass(new RegExp(`rally-${kind}`)); await expect(page.locator('#announcement-brand > header')).toHaveCount(1);
      await expect(page.locator(kind === 'countdown' ? '#countdown-panel' : '#display-information')).toContainText(kind === 'hours' ? 'Sample hours, not official operating information.' : kind === 'rules' ? 'Sample guidance, not official lab policy.' : kind === 'rankings' ? 'Fictional teams and staff-entered points, not official standings. Order as entered.' : kind === 'signup' ? 'Information only. No registration collection or destination is connected.' : kind === 'news-placeholder' ? 'Fictional sample headlines. RSS NOT CONNECTED — placeholder only.' : kind === 'photo-placeholder' ? 'Uploads NOT CONNECTED — no student photos or submissions accepted.' : 'Course demo · Fictional countdown');
    } else {
      await expect(page.locator('body > header')).toHaveCount(1); await expect(page.locator('#announcement-brand')).toBeHidden();
      await expect(page.locator('body')).toHaveCSS('background-image', 'none');
    }
    await advanceDisplay(page, 30000, demo.advance); await poster(page); await expect(page.locator('#announcement-title')).toHaveText(sample.title);
  });
}
test('neutral holding survives repeated polls of a cached refused layout, then resize recovers the poster', async ({ page, demo }) => {
  seed(demo, { ...sample, title: 'M'.repeat(120), body: 'W'.repeat(2000) }); await page.goto('/display'); await poster(page);
  await page.evaluate(() => { document.documentElement.style.fontSize = '100px'; window.dispatchEvent(new window.Event('resize')); }); await neutral(page);
  await refreshDisplay(page); await neutral(page); await refreshDisplay(page); await neutral(page);
  await page.evaluate(() => { document.documentElement.style.fontSize = ''; window.dispatchEvent(new window.Event('resize')); }); await poster(page);
});
test('fresh visibility return reapplies cached poster geometry only after eligibility, with a full dwell', async ({ page, demo }) => {
  seed(demo, { ...sample, body: 'W'.repeat(2000) }); await page.goto('/display'); await poster(page); await advanceDisplay(page, 30000, demo.advance);
  const status = await page.locator('#display-status').textContent(); const body = await page.locator('#announcement-body').textContent();
  let release; const gate = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/display-feed', async (route) => { await gate; await route.fulfill({ contentType: 'application/json', body: JSON.stringify(demo.store.displayEnvelope()) }); });
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new window.Event('visibilitychange')); });
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new window.Event('visibilitychange')); window.dispatchEvent(new window.Event('resize')); });
  try { await neutral(page); } finally { release(); }
  await expect(page.locator('#display-stage')).toHaveAttribute('aria-busy', 'false'); await poster(page);
  await expect(page.locator('#display-status')).toHaveText(status); await expect(page.locator('#announcement-body')).toHaveText(body);
  await advanceDisplay(page, 29999, demo.advance); await expect(page.locator('#display-status')).toHaveText(status);
  await advanceDisplay(page, 1, demo.advance); await expect(page.locator('#display-status')).not.toHaveText(status);
});
test('network failure and withdrawal restore neutral branding; valid feed recovers automatically', async ({ page, demo }) => {
  const draft = seed(demo); await page.goto('/display'); await poster(page);
  await page.route('**/api/display-feed', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })); await refreshDisplay(page); await neutral(page);
  await page.unroute('**/api/display-feed'); await advanceDisplay(page, 10000, demo.advance); await poster(page);
  demo.store.withdraw(draft.id, 1); await refreshDisplay(page); await neutral(page);
});
test('unsupported portrait and short views stay neutral and recover without a header strip', async ({ page, demo }) => {
  seed(demo); await page.goto('/display'); await poster(page);
  for (const [width, height] of [[360, 800], [1280, 500]]) { await page.setViewportSize({ width, height }); await neutral(page); }
  await page.setViewportSize({ width: 1280, height: 720 }); await poster(page);
});
