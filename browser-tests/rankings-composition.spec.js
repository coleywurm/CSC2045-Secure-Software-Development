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
const passwordHash = await hashPassword('Synthetic rankings composition fixture only!');
const notice = 'Course demo · Fictional teams and staff-entered points, not official standings. Order as entered.';
const sample = { contentType: 'rankings', title: 'Play as one. Rise together.', body: 'Celebrate teamwork, commitment and the practice behind every result.', startsAt: null, endsAt: null, contentData: { rows: [{ team: 'Aurora', points: 1240 }, { team: 'Orbit', points: 1180 }, { team: 'Ember', points: 1050 }, { team: 'Nova', points: 980 }, { team: 'Summit', points: 910 }] } };
const maximum = { ...sample, title: 'M'.repeat(120), body: 'W'.repeat(240), contentData: { rows: [0, 999999, 1200, 1200, 7, 2, 900, 1, 0, 11].map((points, i) => ({ team: `Team${i}` + 'W'.repeat(35), points })) } };
const test = base.extend({
  demo: async ({}, use) => {
    const dir = mkdtempSync(join(process.env.PI_SCRATCHPAD_DIR ?? tmpdir(), 'pcc-rankings-poster-')); const filename = join(dir, 'test.sqlite'); const server = createServer(); await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve)); const origin = `http://127.0.0.1:${server.address().port}`; let now = Date.now();
    const app = createApp({ demoAuth: { username: 'synthetic-rankings', passwordHash, sessionSecret: randomBytes(32).toString('hex'), origin }, draftDatabasePath: filename, now: () => now }); const store = new AnnouncementDraftStore({ filename, now: () => now }); server.on('request', app);
    try { await use({ store, origin, now: () => now, advance: (ms) => { now += ms; } }); }
    finally { store.close(); app.locals.closeResources(); await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }); rmSync(dir, { recursive: true, force: true }); }
  },
  baseURL: async ({ demo }, use) => { await use(demo.origin); },
  page: async ({ page }, use) => { const errors = []; page.on('pageerror', (e) => errors.push(e.message)); await freezeDisplayClock(page); await use(page); expect(errors).toEqual([]); },
});
function seed(demo, value = sample) { const d = demo.store.create(value); demo.store.publish(d.id, 1, 0, 4); return d; }
function pointsText(n) { return n < 1000 ? String(n) : `${Math.floor(n / 1000)},${String(n % 1000).padStart(3, '0')}`; }
function decorated(data) { return data.map((r, i) => ({ rank: String(i + 1).padStart(2, '0'), team: r.team, points: pointsText(r.points) })); }
async function rows(page) { return page.locator('#display-information tbody tr').evaluateAll((nodes) => nodes.map((n) => ({ rank: n.querySelector('th').textContent, team: n.querySelector('td').textContent, points: n.querySelectorAll('td')[1].textContent }))); }
async function poster(page) {
  await expect(page.locator('body')).toHaveClass(/rally-rankings/); await expect(page.locator('body')).not.toHaveClass(/rally-announcement|rally-hours|rally-rules|rally-countdown/); await expect(page.locator('#announcement')).toBeVisible(); await expect(page.locator('#announcement-brand > header')).toHaveCount(1);
  await expect(page.locator('header')).toHaveCount(1); await expect(page.locator('img')).toHaveCount(1); await expect(page.locator('header > div')).toHaveClass('visually-hidden'); await expect(page.locator('.information-notice')).toBeVisible(); await expect(page.locator('.information-notice')).toHaveText(notice); await expect(page.locator('.information-notice')).toHaveCSS('clip-path', 'none');
  await expect(page.locator('.eyebrow')).toHaveText('Practice points · Entered order'); await expect(page.locator('body')).toHaveCSS('background-image', 'linear-gradient(120deg, rgb(142, 9, 38) 61%, rgb(16, 14, 13) 61%)');
  const count = await page.locator('#display-information tbody tr').count();
  if (count) { await expect(page.locator('caption')).toHaveText('Panthers practice board'); expect(await page.locator('thead th').allTextContents()).toEqual(['Rank', 'Team', 'Points']); expect(await page.locator('thead th').evaluateAll((nodes) => nodes.map((n) => n.scope))).toEqual(['col', 'col', 'col']); expect(await page.locator('tbody th').evaluateAll((nodes) => nodes.every((n) => n.scope === 'row'))).toBe(true); }
  const g = await page.evaluate(() => {
    const panel = document.querySelector('#announcement'); const copy = panel.querySelector('.copy').getBoundingClientRect(); const header = document.querySelector('header').getBoundingClientRect(); const info = document.querySelector('#display-information').getBoundingClientRect(); const img = document.querySelector('.brand-logo'); const logo = img.getBoundingClientRect(); const cells = [...document.querySelectorAll('#display-information th,#display-information td')];
    return { safe: [copy, header, info, logo, ...cells.map((n) => n.getBoundingClientRect())].every((r) => r.left >= window.innerWidth * .05 - 1 && r.right <= window.innerWidth * .95 + 1 && r.top >= window.innerHeight * .05 - 1 && r.bottom <= window.innerHeight * .95 + 1), gap: Math.min(header.left, info.left) - copy.right, verticalGap: info.top - header.bottom, loaded: img.complete && img.naturalWidth > 0, aspect: Math.abs(logo.width / logo.height - img.naturalWidth / img.naturalHeight), fits: panel.scrollHeight <= panel.clientHeight + 1 && panel.scrollWidth <= panel.clientWidth + 1,
      noScroll: document.documentElement.scrollHeight <= window.innerHeight + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1, clipped: [panel, document.querySelector('.copy'), document.querySelector('#display-information')].some((n) => ['hidden', 'clip'].includes(window.getComputedStyle(n).overflowY)), cellsFit: cells.every((n) => { const range = document.createRange(); range.selectNodeContents(n); const text = range.getBoundingClientRect(); const r = n.getBoundingClientRect(); const s = window.getComputedStyle(n); return r.width > 1 && r.height >= 20 && s.visibility === 'visible' && s.opacity === '1' && n.scrollWidth <= n.clientWidth + 1 && text.left >= r.left - 1 && text.right <= r.right + 1 && text.top >= r.top - 1 && text.bottom <= r.bottom + 1; }) };
  });
  expect(g.safe).toBe(true); expect(g.gap).toBeGreaterThanOrEqual(31); expect(g.verticalGap).toBeGreaterThanOrEqual(11); expect(g.loaded).toBe(true); expect(g.aspect).toBeLessThan(.03); expect(g.fits).toBe(true); expect(g.noScroll).toBe(true); expect(g.clipped).toBe(false); expect(g.cellsFit).toBe(true); await expect(page.locator('button,nav,a,input,form,[tabindex]')).toHaveCount(0); expect(await visibleDisplayText(page)).not.toMatch(/Page \d+ of|Item \d+ of|rotation|viewport|Refresh published/i);
}
async function neutral(page) {
  await expect(page.locator('#holding')).toBeVisible(); await expect(page.locator('body')).not.toHaveClass(/rally-rankings|rally-countdown|rally-rules|rally-hours|rally-announcement/); await expect(page.locator('body > header')).toHaveCount(1); await expect(page.locator('header > div')).not.toHaveClass(/visually-hidden/); await expect(page.locator('.scope')).toBeVisible(); await expect(page.locator('#display-information')).toHaveText(''); await expect(page.locator('#announcement-title')).toHaveText(''); await expect(page.locator('#announcement-body')).toHaveText('');
}
for (const [width, height] of [[1920, 1080], [1366, 768], [1280, 720], [1366, 600]]) {
  for (const max of [false, true]) {
    test(`rankings ${max ? 'MAXIMUM' : 'sample'} preserve full text formatted values and global entered positions at ${width}x${height}`, async ({ page, demo }) => {
      const input = max ? maximum : sample; seed(demo, input); await page.setViewportSize({ width, height }); await page.goto('/display'); const chunks = await readContentPages(page, async () => { await poster(page); await expect(page.locator('#announcement-title')).toHaveText(input.title); return { body: await page.locator('#announcement-body').textContent(), rows: await rows(page) }; });
      expect(chunks.flatMap((c) => c.rows)).toEqual(decorated(input.contentData.rows)); expect(chunks.some((c) => c.body === input.body)).toBe(true); expect(chunks.every((c) => c.body === '' || c.body === input.body)).toBe(true); if (max) expect(chunks.length).toBeGreaterThan(1); else { expect(chunks.length).toBe(1); await expect(page.locator('#announcement')).not.toHaveClass(/compact-type/); }
    });
  }
}
const kinds = ['announcement', 'hours', 'rules', 'countdown', 'signup', 'news-placeholder', 'photo-placeholder'];
function other(kind, now) {
  const x = { title: `Fictional ${kind}`, body: 'Fictional introduction.', startsAt: null, endsAt: null }; if (kind === 'announcement') return x; if (kind === 'countdown') return { ...x, contentType: kind, targetAt: now + 600000 };
  const data = { hours: { rows: [{ label: 'Sample day', hours: 'Sample hours' }] }, rules: { rules: ['Sample guidance.'] }, signup: { steps: ['Ask staff for sample details.'] }, 'news-placeholder': { headlines: ['Fictional headline.'] }, 'photo-placeholder': {} }; return { ...x, contentType: kind, contentData: data[kind] };
}
for (const kind of kinds) {
  test(`rankings to ${kind} and back preserve dwell brand modes and no leftover formatting`, async ({ page, demo }) => {
    const input = { ...sample, contentData: { rows: [sample.contentData.rows[0]] } }; seed(demo, input); seed(demo, other(kind, demo.now())); await page.goto('/display'); await poster(page); await advanceDisplay(page, 29999, demo.advance); await expect(page.locator('#announcement-title')).toHaveText(input.title); await advanceDisplay(page, 1, demo.advance); await expect(page.locator('#announcement-title')).toHaveText(`Fictional ${kind}`); await expect(page.locator('body')).not.toHaveClass(/rally-rankings/);
    await expect(page.locator(['announcement', 'hours', 'rules', 'countdown', 'signup', 'news-placeholder', 'photo-placeholder'].includes(kind) ? '#announcement-brand > header' : 'body > header')).toHaveCount(1); if (['hours', 'rules', 'countdown', 'signup', 'news-placeholder', 'photo-placeholder'].includes(kind)) { await expect(page.locator('header > div')).toHaveClass('visually-hidden'); await expect(page.locator(kind === 'countdown' ? '.countdown-notice' : '.information-notice')).toBeVisible(); } else { await expect(page.locator('header > div')).not.toHaveClass(/visually-hidden/); await expect(page.locator('.scope')).toBeVisible(); }
    if (kind === 'hours') await expect(page.locator('caption')).toHaveText('Lab hours · Example'); await advanceDisplay(page, 30000, demo.advance); await poster(page); expect(await rows(page)).toEqual(decorated(input.contentData.rows));
  });
}
test('unsorted tied and zero points remain in entered order rather than competitive score order', async ({ page, demo }) => {
  const input = { ...sample, contentData: { rows: [{ team: 'First entered', points: 0 }, { team: 'Second entered', points: 999999 }, { team: 'Tie entered later', points: 999999 }, { team: 'Last entered', points: 1200 }] } }; seed(demo, input); await page.goto('/display'); const chunks = await readContentPages(page, async () => { await poster(page); return rows(page); }); expect(chunks.flat()).toEqual([{ rank: '01', team: 'First entered', points: '0' }, { rank: '02', team: 'Second entered', points: '999,999' }, { rank: '03', team: 'Tie entered later', points: '999,999' }, { rank: '04', team: 'Last entered', points: '1,200' }]);
});
test('unchanged polls keep comma formatting idempotent without changing raw public snapshot data', async ({ page, demo }) => {
  const input = { ...sample, contentData: { rows: [{ team: 'Group thousands', points: 1240 }, { team: 'Maximum', points: 999999 }, { team: 'Zero', points: 0 }] } }; seed(demo, input); await page.goto('/display'); await poster(page); const before = JSON.stringify(demo.store.displayFeed()); for (let i = 0; i < 4; i++) { await refreshDisplay(page); await poster(page); expect(await rows(page)).toEqual(decorated(input.contentData.rows)); } expect(JSON.stringify(demo.store.displayFeed())).toBe(before); expect(demo.store.displayFeed()[0].contentData.rows).toEqual(input.contentData.rows);
});
test('refused cached rankings stay neutral on polls then recover on resize', async ({ page, demo }) => {
  seed(demo); await page.goto('/display'); await poster(page); await page.evaluate(() => { document.documentElement.style.fontSize = '100px'; window.dispatchEvent(new window.Event('resize')); }); await neutral(page); await refreshDisplay(page); await neutral(page); await refreshDisplay(page); await neutral(page); await page.evaluate(() => { document.documentElement.style.fontSize = ''; window.dispatchEvent(new window.Event('resize')); }); await poster(page);
});
test('fresh visibility and resize restore cached rows and global positions only after eligibility and full dwell', async ({ page, demo }) => {
  seed(demo, maximum); await page.goto('/display'); await poster(page); await advanceDisplay(page, 30000, demo.advance); const before = await page.locator('#display-status').textContent(); const retained = await rows(page); let release; const gate = new Promise((resolve) => { release = resolve; }); await page.route('**/api/display-feed', async (route) => { await gate; await route.fulfill({ contentType: 'application/json', body: JSON.stringify(demo.store.displayEnvelope()) }); });
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new window.Event('visibilitychange')); }); await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new window.Event('visibilitychange')); window.dispatchEvent(new window.Event('resize')); }); try { await neutral(page); } finally { release(); } await displayIdle(page); await poster(page); expect(await rows(page)).toEqual(retained); await advanceDisplay(page, 29999, demo.advance); await expect(page.locator('#display-status')).toHaveText(before); await advanceDisplay(page, 1, demo.advance); await expect(page.locator('#display-status')).not.toHaveText(before);
});
test('network failure and withdrawal clear rankings and valid feed recovers automatically', async ({ page, demo }) => {
  const d = seed(demo); await page.goto('/display'); await poster(page); await page.route('**/api/display-feed', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })); await refreshDisplay(page); await neutral(page); await page.unroute('**/api/display-feed'); await advanceDisplay(page, 10000, demo.advance); await poster(page); demo.store.withdraw(d.id, 1); await refreshDisplay(page); await neutral(page);
});
test('unsupported portrait and short views never retain partial ranking rows', async ({ page, demo }) => {
  seed(demo); await page.goto('/display'); await poster(page); for (const [width, height] of [[360, 800], [1280, 500]]) { await page.setViewportSize({ width, height }); await neutral(page); } await page.setViewportSize({ width: 1280, height: 720 }); await poster(page);
});
test('literal HTML-looking teams title and intro cannot create elements or execute scripts', async ({ page, demo }) => {
  const input = { ...sample, title: '<script>window.rankXss=1</script>', body: '<img src=x onerror="window.rankXss=1">', contentData: { rows: [{ team: '<img src=x onerror="window.rankXss=1">', points: 1240 }] } }; seed(demo, input); await page.goto('/display'); await poster(page); await expect(page.locator('#announcement-title')).toHaveText(input.title); await expect(page.locator('#announcement-body')).toHaveText(input.body); expect(await rows(page)).toEqual(decorated(input.contentData.rows)); await expect(page.locator('#announcement .copy img,#display-information img,#announcement script')).toHaveCount(0); expect(await page.evaluate(() => window.rankXss)).toBeUndefined();
});
test('late hidden-era feed and resize cannot transiently flash withdrawn ranking rows', async ({ page, demo }) => {
  const d = seed(demo, { ...sample, contentData: { rows: [{ team: 'WITHDRAWN RANKING ROW', points: 1240 }] } }); seed(demo, other('announcement', demo.now())); await page.goto('/display'); await poster(page); await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new window.Event('visibilitychange')); }); let captured; let release; let count = 0; const ready = new Promise((resolve) => { captured = resolve; }); const gate = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/display-feed', async (route) => { count++; if (count === 1) { const response = await route.fetch(); captured(); await gate; await route.fulfill({ response }); } else await route.continue(); }); await page.evaluate(() => window.dispatchEvent(new window.Event('online'))); await ready; demo.store.withdraw(d.id, 1);
  await page.evaluate(() => { window.rankingPaints = []; new window.MutationObserver(() => { window.rankingPaints.push(document.querySelector('#display-information').textContent); }).observe(document.querySelector('#display-information'), { childList: true, subtree: true, characterData: true }); Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new window.Event('visibilitychange')); }); try { await neutral(page); await page.setViewportSize({ width: 1366, height: 768 }); await neutral(page); } finally { release(); } await displayIdle(page); await page.clock.runFor(1); await displayIdle(page); await expect(page.locator('#announcement-title')).toHaveText('Fictional announcement'); expect((await page.evaluate(() => window.rankingPaints)).every((text) => !text.includes('WITHDRAWN RANKING ROW'))).toBe(true);
});
test('private ranking edits stay out of the public formatted panel until explicit saved-version publication', async ({ page, demo }) => {
  const d = seed(demo); await page.goto('/display'); await poster(page); const edited = { ...sample, contentData: { rows: [{ team: 'PRIVATE changed team', points: 999999 }] } }; const before = await rows(page); demo.store.update(d.id, edited, 1); await refreshDisplay(page); expect(await rows(page)).toEqual(before); demo.store.publish(d.id, 2, 1, 4); await refreshDisplay(page); await poster(page); expect(await rows(page)).toEqual(decorated(edited.contentData.rows));
});
test('point glyphs cannot escape their own cell into team names while the outer panel still fits', async ({ page, demo }) => {
  seed(demo, { ...sample, contentData: { rows: [{ team: 'Sample team', points: 999999 }] } }); await page.goto('/display'); await poster(page);
  await page.evaluate(() => {
    const s = document.styleSheets[1]; window.rankingsRule = s.cssRules.length;
    s.insertRule('.rally-rankings #display-information tbody td:last-child { text-align: left; text-indent: -80px; }', window.rankingsRule);
    const cell = document.querySelector('#display-information tbody td:last-child'); const range = document.createRange(); range.selectNodeContents(cell); const p = document.querySelector('#announcement');
    window.rankingsEscapedInsideFittedPanel = range.getBoundingClientRect().left < cell.getBoundingClientRect().left - 1 && p.scrollWidth <= p.clientWidth + 1 && p.scrollHeight <= p.clientHeight + 1;
    window.dispatchEvent(new window.Event('resize'));
  });
  expect(await page.evaluate(() => window.rankingsEscapedInsideFittedPanel)).toBe(true); await neutral(page); await refreshDisplay(page); await neutral(page);
  await page.evaluate(() => { document.styleSheets[1].deleteRule(window.rankingsRule); window.dispatchEvent(new window.Event('resize')); }); await poster(page); expect(await rows(page)).toEqual([{ rank: '01', team: 'Sample team', points: '999,999' }]);
});
