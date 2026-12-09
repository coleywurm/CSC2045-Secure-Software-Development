import { test as base, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { AnnouncementDraftStore } from '../src/storage/announcement-drafts.js';
import { hashPassword } from '../src/auth/password.js';
import { freezeDisplayClock, advanceDisplay, refreshDisplay, displayIdle, readContentPages, visibleDisplayText } from './content-page-helpers.js';
const passwordHash = await hashPassword('Synthetic hours composition fixture only!');
const sample = { contentType: 'hours', title: 'Make time for play.', body: 'Drop in for practice, find your teammates, or reset between classes.', startsAt: null, endsAt: null,
  contentData: { rows: [{ label: 'Mon–Thu', hours: '12–8 PM' }, { label: 'Friday', hours: '12–6 PM' }, { label: 'Saturday', hours: 'Closed' }, { label: 'Sunday', hours: 'Closed' }] } };
const test = base.extend({
  demo: async ({}, use) => {
    const dir = mkdtempSync(join(process.env.PI_SCRATCHPAD_DIR ?? tmpdir(), 'pcc-hours-poster-')); const filename = join(dir, 'test.sqlite');
    const server = createServer(); await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve)); const origin = `http://127.0.0.1:${server.address().port}`; let now = Date.now();
    const app = createApp({ demoAuth: { username: 'synthetic-hours', passwordHash, sessionSecret: randomBytes(32).toString('hex'), origin }, draftDatabasePath: filename, now: () => now });
    const store = new AnnouncementDraftStore({ filename, now: () => now }); server.on('request', app);
    try { await use({ store, origin, now: () => now, advance: (ms) => { now += ms; } }); }
    finally { store.close(); app.locals.closeResources(); await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }); rmSync(dir, { recursive: true, force: true }); }
  },
  baseURL: async ({ demo }, use) => { await use(demo.origin); },
  page: async ({ page }, use) => { const errors = []; page.on('pageerror', (e) => errors.push(e.message)); await freezeDisplayClock(page); await use(page); expect(errors).toEqual([]); },
});
function seed(demo, value = sample) { const d = demo.store.create(value); demo.store.publish(d.id, 1, 0, 4); return d; }
async function rows(page) { return page.locator('#display-information tbody tr').evaluateAll((nodes) => nodes.map((n) => ({ label: n.querySelector('th').textContent, hours: n.querySelector('td').textContent }))); }
async function hours(page) {
  await expect(page.locator('body')).toHaveClass(/rally-hours/); await expect(page.locator('body')).not.toHaveClass(/rally-announcement/);
  await expect(page.locator('#announcement')).toBeVisible(); await expect(page.locator('#announcement-brand > header')).toHaveCount(1);
  await expect(page.locator('header')).toHaveCount(1); await expect(page.locator('img')).toHaveCount(1);
  await expect(page.locator('header > div')).toHaveClass('visually-hidden');
  await expect(page.locator('#display-information')).toContainText('Course demo · Sample hours, not official operating information.');
  await expect(page.locator('#display-information .information-notice')).toBeVisible();
  await expect(page.locator('#display-information .information-notice')).toHaveCSS('clip-path', 'none');
  await expect(page.locator('body')).toHaveCSS('background-image', 'linear-gradient(120deg, rgb(142, 9, 38) 61%, rgb(16, 14, 13) 61%)');
  const g = await page.evaluate(() => {
    const panel = document.querySelector('#announcement'); const copy = panel.querySelector('.copy').getBoundingClientRect();
    const header = document.querySelector('header').getBoundingClientRect(); const info = document.querySelector('#display-information').getBoundingClientRect();
    const img = document.querySelector('.brand-logo'); const logo = img.getBoundingClientRect();
    return { safe: [copy, header, info, logo].every((r) => r.left >= window.innerWidth * .05 - 1 && r.right <= window.innerWidth * .95 + 1 && r.top >= window.innerHeight * .05 - 1 && r.bottom <= window.innerHeight * .95 + 1),
      gap: Math.min(header.left, info.left) - copy.right, verticalGap: info.top - header.bottom,
      loaded: img.complete && img.naturalWidth > 0, aspect: Math.abs(logo.width / logo.height - img.naturalWidth / img.naturalHeight), logoWidth: logo.width,
      fits: panel.scrollHeight <= panel.clientHeight + 1 && panel.scrollWidth <= panel.clientWidth + 1,
      noScroll: document.documentElement.scrollHeight <= window.innerHeight + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1,
      clipped: [panel, document.querySelector('.copy'), document.querySelector('#display-information')].some((n) => ['hidden', 'clip'].includes(window.getComputedStyle(n).overflowY)),
      cellsVisible: [...document.querySelectorAll('#display-information tbody th,#display-information tbody td')].every((n) => { const r = n.getBoundingClientRect(); const s = window.getComputedStyle(n); return r.width > 1 && r.height >= 20 && s.display !== 'none' && s.visibility === 'visible' && s.opacity === '1' && r.left >= info.left - 1 && r.right <= info.right + 1 && n.scrollWidth <= n.clientWidth + 1; }) };
  });
  expect(g.safe).toBe(true); expect(g.gap).toBeGreaterThanOrEqual(31); expect(g.verticalGap).toBeGreaterThanOrEqual(11);
  expect(g.loaded).toBe(true); expect(g.aspect).toBeLessThan(.03); expect(g.logoWidth).toBeGreaterThanOrEqual(103);
  expect(g.fits).toBe(true); expect(g.noScroll).toBe(true); expect(g.clipped).toBe(false); expect(g.cellsVisible).toBe(true);
  await expect(page.locator('button,nav,a,input,form,[tabindex]')).toHaveCount(0);
  expect(await visibleDisplayText(page)).not.toMatch(/Page \d+ of|Item \d+ of|rotation|viewport|Refresh published|Display text only/i);
}
async function neutral(page) {
  await expect(page.locator('#holding')).toBeVisible(); await expect(page.locator('body')).not.toHaveClass(/rally-hours|rally-announcement/);
  await expect(page.locator('body > header')).toHaveCount(1); await expect(page.locator('header > div')).not.toHaveClass(/visually-hidden/);
  await expect(page.locator('.scope')).toBeVisible(); await expect(page.locator('#announcement-brand')).toBeHidden();
  await expect(page.locator('#announcement-title')).toHaveText(''); await expect(page.locator('#announcement-body')).toHaveText(''); await expect(page.locator('#display-information')).toHaveText('');
}
for (const [width, height] of [[1920, 1080], [1366, 768], [1280, 720], [1366, 600]]) {
  test(`hours sample keeps crest above the panel and all rows at ${width}x${height}`, async ({ page, demo }) => {
    seed(demo); await page.setViewportSize({ width, height }); await page.goto('/display');
    const chunks = await readContentPages(page, async () => {
      await hours(page); await expect(page.locator('#announcement-title')).toHaveText(sample.title); await expect(page.locator('.eyebrow')).toHaveText('Plan your next session');
      await expect(page.locator('#display-information caption')).toHaveText('Lab hours · Example');
      expect(await page.locator('#display-information thead th').evaluateAll((nodes) => nodes.map((n) => n.scope))).toEqual(['col', 'col']);
      expect(await page.locator('#display-information tbody th').evaluateAll((nodes) => nodes.every((n) => n.scope === 'row'))).toBe(true);
      await expect(page.locator('.brand-logo')).toHaveCSS('object-fit', 'contain');
      return rows(page);
    });
    expect(chunks.flat()).toEqual(sample.contentData.rows);
  });
  test(`hours maximum preserves title intro and ordered seven rows at ${width}x${height}`, async ({ page, demo }) => {
    const input = { ...sample, title: 'M'.repeat(120), body: 'W'.repeat(240), contentData: { rows: Array.from({ length: 7 }, (_, i) => ({ label: `Day${i}` + 'W'.repeat(36), hours: `Hours${i}` + 'W'.repeat(74) })) } };
    seed(demo, input); await page.setViewportSize({ width, height }); await page.goto('/display');
    const chunks = await readContentPages(page, async () => {
      await hours(page); await expect(page.locator('#announcement-title')).toHaveText(input.title);
      return { body: await page.locator('#announcement-body').textContent(), rows: await rows(page) };
    });
    expect(chunks.length).toBeGreaterThan(1); expect(chunks.flatMap((c) => c.rows)).toEqual(input.contentData.rows);
    expect(chunks.some((c) => c.body === input.body)).toBe(true); expect(chunks.every((c) => c.body === '' || c.body === input.body)).toBe(true);
  });
}
const kinds = ['announcement', 'countdown', 'rules', 'rankings', 'signup', 'news-placeholder', 'photo-placeholder'];
function other(kind, now) {
  const value = { title: `Fictional ${kind}`, body: 'Fictional introduction.', startsAt: null, endsAt: null };
  if (kind === 'announcement') return value;
  if (kind === 'countdown') return { ...value, contentType: kind, targetAt: now + 600000 };
  const data = { rules: { rules: ['Respect every player.'] }, rankings: { rows: [{ team: 'Fictional team', points: 0 }] }, signup: { steps: ['Ask staff for sample details.'] }, 'news-placeholder': { headlines: ['Fictional headline.'] }, 'photo-placeholder': {} };
  return { ...value, contentType: kind, contentData: data[kind] };
}
for (const kind of kinds) {
  test(`hours to ${kind} and back retains dwell and correct brand/disclosure modes`, async ({ page, demo }) => {
    seed(demo, { ...sample, contentData: { rows: [sample.contentData.rows[0]] } }); seed(demo, other(kind, demo.now())); await page.goto('/display'); await hours(page);
    await advanceDisplay(page, 29999, demo.advance); await expect(page.locator('#announcement-title')).toHaveText(sample.title);
    await advanceDisplay(page, 1, demo.advance); await expect(page.locator('#announcement-title')).toHaveText(`Fictional ${kind}`); await expect(page.locator('body')).not.toHaveClass(/rally-hours/);
    if (['rules', 'countdown', 'rankings', 'signup', 'news-placeholder', 'photo-placeholder'].includes(kind)) {
      await expect(page.locator('body')).toHaveClass(new RegExp(`rally-${kind}`)); await expect(page.locator('header > div')).toHaveClass('visually-hidden');
      await expect(page.locator(kind === 'countdown' ? '#countdown-panel .countdown-notice' : '#display-information .information-notice')).toBeVisible();
      await expect(page.locator(kind === 'countdown' ? '#countdown-panel' : '#display-information')).toContainText(kind === 'rules' ? 'Sample guidance, not official lab policy.' : kind === 'rankings' ? 'Fictional teams and staff-entered points, not official standings. Order as entered.' : kind === 'signup' ? 'Information only. No registration collection or destination is connected.' : kind === 'news-placeholder' ? 'Fictional sample headlines. RSS NOT CONNECTED — placeholder only.' : kind === 'photo-placeholder' ? 'Uploads NOT CONNECTED — no student photos or submissions accepted.' : 'Course demo · Fictional countdown');
    } else {
      await expect(page.locator('header > div')).not.toHaveClass(/visually-hidden/); await expect(page.locator('.scope')).toBeVisible();
    }
    await expect(page.locator(['announcement', 'rules', 'countdown', 'rankings', 'signup', 'news-placeholder', 'photo-placeholder'].includes(kind) ? '#announcement-brand > header' : 'body > header')).toHaveCount(1);
    await advanceDisplay(page, 30000, demo.advance); await hours(page); await expect(page.locator('#announcement-title')).toHaveText(sample.title);
  });
}
test('cached refused hours stay neutral on polls and recover on resize', async ({ page, demo }) => {
  seed(demo); await page.goto('/display'); await hours(page);
  await page.evaluate(() => { document.documentElement.style.fontSize = '100px'; window.dispatchEvent(new window.Event('resize')); }); await neutral(page);
  await refreshDisplay(page); await neutral(page); await refreshDisplay(page); await neutral(page);
  await page.evaluate(() => { document.documentElement.style.fontSize = ''; window.dispatchEvent(new window.Event('resize')); }); await hours(page);
});
test('fresh visibility return restores cached hours only after eligibility and a full dwell', async ({ page, demo }) => {
  seed(demo, { ...sample, contentData: { rows: Array.from({ length: 7 }, (_, i) => ({ label: `Day${i}` + 'W'.repeat(36), hours: 'W'.repeat(80) })) } }); await page.goto('/display'); await hours(page); await advanceDisplay(page, 30000, demo.advance);
  const before = await page.locator('#display-status').textContent(); const retained = await rows(page); let release; const gate = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/display-feed', async (route) => { await gate; await route.fulfill({ contentType: 'application/json', body: JSON.stringify(demo.store.displayEnvelope()) }); });
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new window.Event('visibilitychange')); });
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new window.Event('visibilitychange')); window.dispatchEvent(new window.Event('resize')); });
  try { await neutral(page); } finally { release(); }
  await expect(page.locator('#display-stage')).toHaveAttribute('aria-busy', 'false'); await hours(page); expect(await rows(page)).toEqual(retained);
  await advanceDisplay(page, 29999, demo.advance); await expect(page.locator('#display-status')).toHaveText(before);
  await advanceDisplay(page, 1, demo.advance); await expect(page.locator('#display-status')).not.toHaveText(before);
});
test('network failure and withdrawal clear hours and restore neutral disclosures', async ({ page, demo }) => {
  const d = seed(demo); await page.goto('/display'); await hours(page);
  await page.route('**/api/display-feed', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })); await refreshDisplay(page); await neutral(page);
  await page.unroute('**/api/display-feed'); await advanceDisplay(page, 10000, demo.advance); await hours(page); demo.store.withdraw(d.id, 1); await refreshDisplay(page); await neutral(page);
});
test('portrait and short views keep neutral brand text visible and recover the hours panel', async ({ page, demo }) => {
  seed(demo); await page.goto('/display'); await hours(page);
  for (const [width, height] of [[360, 800], [1280, 500]]) { await page.setViewportSize({ width, height }); await neutral(page); }
  await page.setViewportSize({ width: 1280, height: 720 }); await hours(page);
});
test('hours copy and row HTML remain literal while the only image is the trusted crest', async ({ page, demo }) => {
  const input = { ...sample, title: '<script>window.hoursXss=1</script>', body: '<img src=x onerror="window.hoursXss=1">', contentData: { rows: [{ label: '<img src=x>', hours: '<script>hoursXss=1</script>' }] } };
  seed(demo, input); await page.goto('/display'); await hours(page); await expect(page.locator('#announcement-title')).toHaveText(input.title); await expect(page.locator('#announcement-body')).toHaveText(input.body);
  expect(await rows(page)).toEqual(input.contentData.rows); await expect(page.locator('#announcement .copy img,#display-information img,#announcement script')).toHaveCount(0);
  expect(await page.evaluate(() => window.hoursXss)).toBeUndefined();
});
test('late hidden-era feed and resize never flash withdrawn hours rows', async ({ page, demo }) => {
  const d = seed(demo, { ...sample, contentData: { rows: [{ label: 'WITHDRAWN HOURS ROW', hours: 'Fictional obsolete hours' }] } });
  seed(demo, other('announcement', demo.now())); await page.goto('/display'); await hours(page);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new window.Event('visibilitychange')); });
  let captured; let release; let count = 0; const ready = new Promise((resolve) => { captured = resolve; }); const gate = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/display-feed', async (route) => { count++; if (count === 1) { const response = await route.fetch(); captured(); await gate; await route.fulfill({ response }); } else await route.continue(); });
  await page.evaluate(() => window.dispatchEvent(new window.Event('online'))); await ready; demo.store.withdraw(d.id, 1);
  await page.evaluate(() => { window.visibleHoursRows = []; new window.MutationObserver(() => { window.visibleHoursRows.push(document.querySelector('#display-information').textContent); }).observe(document.querySelector('#display-information'), { childList: true, subtree: true, characterData: true }); Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new window.Event('visibilitychange')); });
  try { await neutral(page); await page.setViewportSize({ width: 1366, height: 768 }); await neutral(page); } finally { release(); }
  await displayIdle(page); await page.clock.runFor(1); await displayIdle(page); await expect(page.locator('#announcement-title')).toHaveText('Fictional announcement');
  expect((await page.evaluate(() => window.visibleHoursRows)).every((text) => !text.includes('WITHDRAWN HOURS ROW'))).toBe(true);
  await expect(page.locator('body')).toHaveClass(/rally-announcement/); await expect(page.locator('header > div')).not.toHaveClass(/visually-hidden/);
});
test('private hours edits stay out of the poster until explicit saved-version publication', async ({ page, demo }) => {
  const d = seed(demo); await page.goto('/display'); await hours(page);
  const edited = { ...sample, contentData: { rows: [{ label: 'PRIVATE changed label', hours: 'PRIVATE changed hours' }] } };
  demo.store.update(d.id, edited, 1); await refreshDisplay(page); expect(await rows(page)).toEqual(sample.contentData.rows);
  demo.store.publish(d.id, 2, 1, 4); await refreshDisplay(page); await hours(page); expect(await rows(page)).toEqual(edited.contentData.rows);
});
