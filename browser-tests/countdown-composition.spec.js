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
const passwordHash = await hashPassword('Synthetic countdown composition fixture only!');
const delta = (12 * 86400 + 8 * 3600 + 24 * 60) * 1000;
const sample = { contentType: 'countdown', title: 'The wait is almost over.', body: 'Get ready for Starfall: New Horizons. A new adventure is on the way.', startsAt: null, endsAt: null };
const test = base.extend({
  demo: async ({}, use) => {
    const dir = mkdtempSync(join(process.env.PI_SCRATCHPAD_DIR ?? tmpdir(), 'pcc-clock-poster-')); const filename = join(dir, 'test.sqlite'); const server = createServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve)); const origin = `http://127.0.0.1:${server.address().port}`; let now = Date.now();
    const app = createApp({ demoAuth: { username: 'synthetic-clock', passwordHash, sessionSecret: randomBytes(32).toString('hex'), origin }, draftDatabasePath: filename, now: () => now }); const store = new AnnouncementDraftStore({ filename, now: () => now }); server.on('request', app);
    try { await use({ store, origin, now: () => now, advance: (ms) => { now += ms; } }); }
    finally { store.close(); app.locals.closeResources(); await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }); rmSync(dir, { recursive: true, force: true }); }
  },
  baseURL: async ({ demo }, use) => { await use(demo.origin); },
  page: async ({ page }, use) => { const errors = []; page.on('pageerror', (e) => errors.push(e.message)); await freezeDisplayClock(page); await use(page); expect(errors).toEqual([]); },
});
function seed(demo, extra = {}) { const d = demo.store.create({ ...sample, targetAt: demo.now() + delta, ...extra }); demo.store.publish(d.id, 1, 0, 4); return d; }
async function values(page) { return page.locator('[data-countdown-unit]').allTextContents(); }
async function poster(page) {
  await expect(page.locator('body')).toHaveClass(/rally-countdown/); await expect(page.locator('body')).not.toHaveClass(/rally-announcement|rally-hours|rally-rules/);
  await expect(page.locator('#announcement-brand > header')).toHaveCount(1); await expect(page.locator('header')).toHaveCount(1); await expect(page.locator('img')).toHaveCount(1); await expect(page.locator('header > div')).toHaveClass('visually-hidden');
  await expect(page.locator('#countdown-panel')).toBeVisible(); await expect(page.locator('.countdown-notice')).toBeVisible(); await expect(page.locator('.countdown-notice')).toHaveText('Course demo · Fictional countdown'); await expect(page.locator('.countdown-notice')).toHaveCSS('clip-path', 'none');
  await expect(page.locator('.countdown-heading')).toHaveText('Time remaining'); await expect(page.getByRole('timer')).toHaveCount(1); await expect(page.getByRole('timer')).toHaveAttribute('aria-live', 'off'); await expect(page.getByRole('timer')).toHaveClass('visually-hidden'); await expect(page.locator('.countdown-grid')).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('#countdown-target')).toBeVisible(); await expect(page.locator('body')).toHaveCSS('background-image', 'linear-gradient(120deg, rgb(142, 9, 38) 61%, rgb(16, 14, 13) 61%)');
  const g = await page.evaluate(() => {
    const panel = document.querySelector('#announcement'); const copy = panel.querySelector('.copy').getBoundingClientRect(); const header = document.querySelector('header').getBoundingClientRect(); const info = document.querySelector('#countdown-panel').getBoundingClientRect(); const img = document.querySelector('.brand-logo'); const logo = img.getBoundingClientRect();
    const nodes = [panel, document.querySelector('.copy'), document.querySelector('#countdown-panel')];
    const cells = [...document.querySelectorAll('.countdown-unit strong,.countdown-unit span')].filter((_n) => !document.querySelector('.countdown-grid').hidden);
    return { safe: [copy, header, info, logo, ...cells.map((n) => n.getBoundingClientRect())].every((r) => r.left >= window.innerWidth * .05 - 1 && r.right <= window.innerWidth * .95 + 1 && r.top >= window.innerHeight * .05 - 1 && r.bottom <= window.innerHeight * .95 + 1),
      gap: Math.min(header.left, info.left) - copy.right, verticalGap: info.top - header.bottom, loaded: img.complete && img.naturalWidth > 0, aspect: Math.abs(logo.width / logo.height - img.naturalWidth / img.naturalHeight),
      fits: nodes.every((n) => n.scrollHeight <= n.clientHeight + 1 && n.scrollWidth <= n.clientWidth + 1), noScroll: document.documentElement.scrollHeight <= window.innerHeight + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1,
      clipped: nodes.some((n) => ['hidden', 'clip'].includes(window.getComputedStyle(n).overflowY)), cellsFit: cells.every((n) => n.scrollWidth <= n.clientWidth + 1 && n.getBoundingClientRect().height > 1),
      bodyFont: Number.parseFloat(window.getComputedStyle(document.querySelector('#announcement-body')).fontSize) };
  });
  expect(g.safe).toBe(true); expect(g.gap).toBeGreaterThanOrEqual(31); expect(g.verticalGap).toBeGreaterThanOrEqual(11); expect(g.loaded).toBe(true); expect(g.aspect).toBeLessThan(.03); expect(g.fits).toBe(true); expect(g.noScroll).toBe(true); expect(g.clipped).toBe(false); expect(g.cellsFit).toBe(true); expect(g.bodyFont).toBeGreaterThanOrEqual(20);
  await expect(page.locator('button,nav,a,input,form,[tabindex]')).toHaveCount(0); expect(await visibleDisplayText(page)).not.toMatch(/Page \d+ of|Item \d+ of|rotation|viewport|Refresh published/i);
}
async function neutral(page) {
  await expect(page.locator('#holding')).toBeVisible(); await expect(page.locator('body')).not.toHaveClass(/rally-countdown|rally-rules|rally-hours|rally-announcement/); await expect(page.locator('body > header')).toHaveCount(1); await expect(page.locator('header > div')).not.toHaveClass(/visually-hidden/); await expect(page.locator('.scope')).toBeVisible();
  await expect(page.locator('#countdown-panel')).toBeHidden(); expect(await values(page)).toEqual(['', '', '', '']); await expect(page.locator('#countdown')).toHaveText(''); await expect(page.locator('#countdown-target')).toHaveText(''); await expect(page.locator('#announcement-title')).toHaveText(''); await expect(page.locator('#announcement-body')).toHaveText('');
}
for (const [width, height] of [[1920, 1080], [1366, 768], [1280, 720], [1366, 600]]) {
  for (const maximum of [false, true]) {
    test(`countdown ${maximum ? 'MAXIMUM' : 'sample'} reconstructs full text with fitted live units at ${width}x${height}`, async ({ page, demo }) => {
      const input = maximum ? { title: 'M'.repeat(120), body: 'W'.repeat(2000) } : {}; const d = seed(demo, input); await page.setViewportSize({ width, height }); await page.goto('/display');
      const pages = await readContentPages(page, async () => { await poster(page); await expect(page.locator('#announcement-title')).toHaveText(d.title); await expect(page.locator('#countdown-target')).toHaveText(`Target (UTC): ${new Date(d.targetAt).toISOString()}`);
        const text = await page.getByRole('timer').textContent(); const parts = /^(\d+)d (\d{2})h (\d{2})m (\d{2})s$/.exec(text); expect(parts).not.toBeNull(); expect(await values(page)).toEqual(parts.slice(1).map((n) => n.padStart(2, '0'))); return page.locator('#announcement-body').textContent(); });
      expect(pages.join('')).toBe(d.body); if (maximum) expect(pages.length).toBeGreaterThan(1); else await expect(page.locator('#announcement')).not.toHaveClass(/compact-type/);
    });
  }
  test(`maximum supported date difference preserves all nine day digits at ${width}x${height}`, async ({ page, demo }) => {
    seed(demo, { targetAt: 8640000000000000 }); await page.route('**/api/display-feed', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ...demo.store.displayEnvelope(), serverNow: -8640000000000000 }) }));
    await page.setViewportSize({ width, height }); await page.goto('/display'); await poster(page); expect(await values(page)).toEqual(['200000000', '00', '00', '00']); await expect(page.getByRole('timer')).toHaveText('200000000d 00h 00m 00s');
  });
}
const kinds = ['announcement', 'hours', 'rules', 'rankings', 'signup', 'news-placeholder', 'photo-placeholder'];
function other(kind) {
  const x = { title: `Fictional ${kind}`, body: 'Fictional introduction.', startsAt: null, endsAt: null }; if (kind === 'announcement') return x;
  const data = { hours: { rows: [{ label: 'Sample day', hours: 'Sample hours' }] }, rules: { rules: ['Sample guidance.'] }, rankings: { rows: [{ team: 'Fictional team', points: 0 }] }, signup: { steps: ['Ask staff for sample details.'] }, 'news-placeholder': { headlines: ['Fictional headline.'] }, 'photo-placeholder': {} };
  return { ...x, contentType: kind, contentData: data[kind] };
}
for (const kind of kinds) {
  test(`countdown to ${kind} and back preserves dwell and restores elapsed units not an old clock`, async ({ page, demo }) => {
    seed(demo); const d = demo.store.create(other(kind)); demo.store.publish(d.id, 1, 0, 4); await page.goto('/display'); await poster(page); expect(await values(page)).toEqual(['12', '08', '24', '00']);
    await advanceDisplay(page, 29999, demo.advance); await expect(page.locator('#announcement-title')).toHaveText(sample.title); await advanceDisplay(page, 1, demo.advance); await expect(page.locator('#announcement-title')).toHaveText(`Fictional ${kind}`);
    await expect(page.locator('body')).not.toHaveClass(/rally-countdown/); await expect(page.locator('#countdown-panel')).toBeHidden(); expect(await values(page)).toEqual(['', '', '', '']); await expect(page.locator('#countdown')).toHaveText('');
    await expect(page.locator(['announcement', 'hours', 'rules', 'rankings', 'signup', 'news-placeholder', 'photo-placeholder'].includes(kind) ? '#announcement-brand > header' : 'body > header')).toHaveCount(1);
    if (['hours', 'rules', 'rankings', 'signup', 'news-placeholder', 'photo-placeholder'].includes(kind)) { await expect(page.locator('header > div')).toHaveClass('visually-hidden'); await expect(page.locator('.information-notice')).toBeVisible(); } else { await expect(page.locator('header > div')).not.toHaveClass(/visually-hidden/); await expect(page.locator('.scope')).toBeVisible(); }
    await advanceDisplay(page, 30000, demo.advance); await poster(page); expect(await values(page)).toEqual(['12', '08', '23', '00']);
  });
}
test('live cells share exact day hour minute and second boundaries despite a wrong local calendar', async ({ page, demo }) => {
  seed(demo, { targetAt: demo.now() + 90061000 }); await page.goto('/display'); await poster(page); expect(await values(page)).toEqual(['01', '01', '01', '01']);
  await page.clock.setSystemTime(new Date('2040-01-01')); await advanceDisplay(page, 1000, demo.advance); expect(await values(page)).toEqual(['01', '01', '01', '00']); await advanceDisplay(page, 1000, demo.advance); expect(await values(page)).toEqual(['01', '01', '00', '59']);
});
test('ceil seconds complete at zero and remove numeral values without duplicate timer announcements', async ({ page, demo }) => {
  seed(demo, { targetAt: demo.now() + 1001 }); await page.goto('/display'); await poster(page); expect(await values(page)).toEqual(['00', '00', '00', '02']); await advanceDisplay(page, 1000, demo.advance); expect(await values(page)).toEqual(['00', '00', '00', '01']);
  await advanceDisplay(page, 1000, demo.advance); await poster(page); await expect(page.getByRole('timer')).toHaveText('Countdown complete'); await expect(page.locator('.countdown-complete')).toBeVisible(); await expect(page.locator('.countdown-grid')).toBeHidden(); expect(await values(page)).toEqual(['', '', '', '']);
});
test('refused cached countdown remains neutral across polls and recovers on resize', async ({ page, demo }) => {
  seed(demo); await page.goto('/display'); await poster(page); await page.evaluate(() => { document.documentElement.style.fontSize = '100px'; window.dispatchEvent(new window.Event('resize')); }); await neutral(page); await refreshDisplay(page); await neutral(page); await refreshDisplay(page); await neutral(page);
  await page.evaluate(() => { document.documentElement.style.fontSize = ''; window.dispatchEvent(new window.Event('resize')); }); await poster(page);
});
test('fresh visibility and resize clear every unit until eligibility then restore cached geometry and full dwell', async ({ page, demo }) => {
  seed(demo, { title: 'M'.repeat(120), body: 'W'.repeat(2000) }); await page.goto('/display'); await poster(page); await advanceDisplay(page, 30000, demo.advance); const before = await page.locator('#display-status').textContent(); let release; const gate = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/display-feed', async (route) => { await gate; await route.fulfill({ contentType: 'application/json', body: JSON.stringify(demo.store.displayEnvelope()) }); });
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new window.Event('visibilitychange')); });
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new window.Event('visibilitychange')); window.dispatchEvent(new window.Event('resize')); });
  try { await neutral(page); } finally { release(); } await displayIdle(page); await poster(page); expect(await values(page)).toEqual(['12', '08', '23', '30']);
  await advanceDisplay(page, 29999, demo.advance); await expect(page.locator('#display-status')).toHaveText(before); await advanceDisplay(page, 1, demo.advance); await expect(page.locator('#display-status')).not.toHaveText(before);
});
test('failure and withdrawal clear every timer unit and valid feed recovers automatically', async ({ page, demo }) => {
  const d = seed(demo); await page.goto('/display'); await poster(page); await page.route('**/api/display-feed', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })); await refreshDisplay(page); await neutral(page); await advanceDisplay(page, 1000, demo.advance); await neutral(page);
  await page.unroute('**/api/display-feed'); await advanceDisplay(page, 10000, demo.advance); await poster(page); demo.store.withdraw(d.id, 1); await refreshDisplay(page); await neutral(page);
});
test('unsupported portrait and short views never retain a partial countdown panel', async ({ page, demo }) => {
  seed(demo); await page.goto('/display'); await poster(page); for (const [width, height] of [[360, 800], [1280, 500]]) { await page.setViewportSize({ width, height }); await neutral(page); } await page.setViewportSize({ width: 1280, height: 720 }); await poster(page);
});
test('private target and text edits do not affect any public unit until explicit republish', async ({ page, demo }) => {
  const d = seed(demo); await page.goto('/display'); await poster(page); const edited = { ...sample, targetAt: demo.now() + 60000, title: 'Private new title' }; demo.store.update(d.id, edited, 1); await refreshDisplay(page); expect(await values(page)).toEqual(['12', '08', '24', '00']); await expect(page.locator('#announcement-title')).toHaveText(sample.title);
  demo.store.publish(d.id, 2, 1, 4); await refreshDisplay(page); await poster(page); expect(await values(page)).toEqual(['00', '00', '01', '00']); await expect(page.locator('#announcement-title')).toHaveText(edited.title);
});
test('late hidden-era response cannot flash a withdrawn UTC target or timer values', async ({ page, demo }) => {
  const d = seed(demo); const a = demo.store.create(other('announcement')); demo.store.publish(a.id, 1, 0, 4); const iso = new Date(d.targetAt).toISOString(); await page.goto('/display'); await poster(page);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new window.Event('visibilitychange')); }); let captured; let release; let count = 0; const ready = new Promise((resolve) => { captured = resolve; }); const gate = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/display-feed', async (route) => { count++; if (count === 1) { const response = await route.fetch(); captured(); await gate; await route.fulfill({ response }); } else await route.continue(); }); await page.evaluate(() => window.dispatchEvent(new window.Event('online'))); await ready; demo.store.withdraw(d.id, 1);
  await page.evaluate(() => { window.timerPaints = []; new window.MutationObserver(() => { window.timerPaints.push(document.querySelector('#countdown-target').textContent); }).observe(document.querySelector('#countdown-panel'), { childList: true, subtree: true, characterData: true }); Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new window.Event('visibilitychange')); });
  try { await neutral(page); await page.setViewportSize({ width: 1366, height: 768 }); await neutral(page); } finally { release(); } await displayIdle(page); await page.clock.runFor(1); await displayIdle(page); await expect(page.locator('#announcement-title')).toHaveText('Fictional announcement'); expect((await page.evaluate(() => window.timerPaints)).every((text) => !text.includes(iso))).toBe(true); expect(await values(page)).toEqual(['', '', '', '']);
});
test('valid clock expansion cannot leave overlapping digits on a cached poster and refits on fresh recovery', async ({ page, demo }) => {
  seed(demo, { targetAt: demo.now() + 12000 }); await page.setViewportSize({ width: 1920, height: 1080 }); await page.goto('/display'); await poster(page); await expect(page.locator('#announcement')).not.toHaveClass(/compact-type/); expect(await values(page)).toEqual(['00', '00', '00', '12']);
  await page.route('**/api/display-feed', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ...demo.store.displayEnvelope(), serverNow: -8640000000000000 }) })); await refreshDisplay(page); await neutral(page); await refreshDisplay(page); await poster(page); await expect(page.locator('#announcement')).toHaveClass(/compact-type/); expect((await values(page))[0].length).toBeGreaterThanOrEqual(8);
});
test('HTML-looking copy stays literal and cannot forge timer labels images scripts or headings', async ({ page, demo }) => {
  const input = { title: '<img src=x onerror="window.clockXss=1">', body: '<script>window.clockXss=1</script><h3>Forged clock</h3>' }; seed(demo, input); await page.goto('/display'); await poster(page); await expect(page.locator('#announcement-title')).toHaveText(input.title); await expect(page.locator('#announcement-body')).toHaveText(input.body); await expect(page.locator('#announcement .copy img,#announcement script,#countdown-panel img')).toHaveCount(0); await expect(page.locator('.countdown-heading')).toHaveCount(1); expect(await page.evaluate(() => window.clockXss)).toBeUndefined();
});
test('one-second ticks and feed polls never reset the full30second body-page dwell', async ({ page, demo }) => {
  seed(demo, { title: 'M'.repeat(120), body: 'W'.repeat(2000) }); await page.goto('/display'); await poster(page); await expect(page.locator('#display-status')).toContainText('Page 1 of'); await advanceDisplay(page, 29999, demo.advance); await expect(page.locator('#display-status')).toContainText('Page 1 of'); await advanceDisplay(page, 1, demo.advance); await expect(page.locator('#display-status')).toContainText('Page 2 of'); expect(await values(page)).toEqual(['12', '08', '23', '30']);
});
