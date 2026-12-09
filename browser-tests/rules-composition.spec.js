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
const passwordHash = await hashPassword('Synthetic rules composition fixture only!');
const sample = { contentType: 'rules', title: 'Respect is part of the game.', body: 'Help keep the lab welcoming, focused and ready for the next player.', startsAt: null, endsAt: null,
  contentData: { rules: ['Respect every player and skill level.', 'Keep food and drinks away from equipment.', 'Ask before changing system settings.', 'Keep voice chat and volume considerate.', 'Sign out and leave your station ready.', 'Ask staff when you need help.'] } };
const test = base.extend({
  demo: async ({}, use) => {
    const dir = mkdtempSync(join(process.env.PI_SCRATCHPAD_DIR ?? tmpdir(), 'pcc-rules-poster-')); const filename = join(dir, 'test.sqlite');
    const server = createServer(); await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve)); const origin = `http://127.0.0.1:${server.address().port}`; let now = Date.now();
    const app = createApp({ demoAuth: { username: 'synthetic-rules', passwordHash, sessionSecret: randomBytes(32).toString('hex'), origin }, draftDatabasePath: filename, now: () => now });
    const store = new AnnouncementDraftStore({ filename, now: () => now }); server.on('request', app);
    try { await use({ store, origin, now: () => now, advance: (ms) => { now += ms; } }); }
    finally { store.close(); app.locals.closeResources(); await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }); rmSync(dir, { recursive: true, force: true }); }
  },
  baseURL: async ({ demo }, use) => { await use(demo.origin); },
  page: async ({ page }, use) => { const errors = []; page.on('pageerror', (e) => errors.push(e.message)); await freezeDisplayClock(page); await use(page); expect(errors).toEqual([]); },
});
function seed(demo, value = sample) { const d = demo.store.create(value); demo.store.publish(d.id, 1, 0, 4); return d; }
async function entries(page) { return page.locator('#display-information li').allTextContents(); }
async function markers(page) {
  const session = await page.context().newCDPSession(page);
  try { const { nodes } = await session.send('Accessibility.getFullAXTree'); return nodes.filter((n) => !n.ignored && n.role?.value === 'ListMarker').map((n) => { const match = /^(\d+)\.\s*$/.exec(n.name?.value ?? ''); if (!match) throw new Error('Missing rendered native rule number.'); return Number(match[1]); }); }
  finally { await session.detach(); }
}
async function rules(page) {
  await expect(page.locator('body')).toHaveClass(/rally-rules/); await expect(page.locator('body')).not.toHaveClass(/rally-announcement|rally-hours/);
  await expect(page.locator('#announcement')).toBeVisible(); await expect(page.locator('#announcement-brand > header')).toHaveCount(1);
  await expect(page.locator('header')).toHaveCount(1); await expect(page.locator('img')).toHaveCount(1); await expect(page.locator('header > div')).toHaveClass('visually-hidden');
  await expect(page.locator('#display-information .information-notice')).toBeVisible(); await expect(page.locator('#display-information .information-notice')).toHaveText('Course demo · Sample guidance, not official lab policy.');
  await expect(page.locator('#display-information .information-notice')).toHaveCSS('clip-path', 'none');
  await expect(page.locator('body')).toHaveCSS('background-image', 'linear-gradient(120deg, rgb(142, 9, 38) 61%, rgb(16, 14, 13) 61%)');
  const count = await page.locator('#display-information li').count();
  await expect(page.locator('.information-heading')).toHaveCount(count ? 1 : 0);
  if (count) { await expect(page.locator('.information-heading')).toHaveText('In our shared space'); await expect(page.locator('#display-information ol')).toHaveCSS('list-style-type', 'decimal-leading-zero'); }
  const g = await page.evaluate(() => {
    const panel = document.querySelector('#announcement'); const copy = panel.querySelector('.copy').getBoundingClientRect(); const header = document.querySelector('header').getBoundingClientRect();
    const info = document.querySelector('#display-information').getBoundingClientRect(); const img = document.querySelector('.brand-logo'); const logo = img.getBoundingClientRect();
    return { safe: [copy, header, info, logo].every((r) => r.left >= window.innerWidth * .05 - 1 && r.right <= window.innerWidth * .95 + 1 && r.top >= window.innerHeight * .05 - 1 && r.bottom <= window.innerHeight * .95 + 1),
      gap: Math.min(header.left, info.left) - copy.right, verticalGap: info.top - header.bottom, loaded: img.complete && img.naturalWidth > 0, aspect: Math.abs(logo.width / logo.height - img.naturalWidth / img.naturalHeight), logoWidth: logo.width,
      fits: panel.scrollHeight <= panel.clientHeight + 1 && panel.scrollWidth <= panel.clientWidth + 1,
      noScroll: document.documentElement.scrollHeight <= window.innerHeight + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1,
      clipped: [panel, document.querySelector('.copy'), document.querySelector('#display-information')].some((n) => ['hidden', 'clip'].includes(window.getComputedStyle(n).overflowY)),
      entriesVisible: [...document.querySelectorAll('#display-information li')].every((n) => { const r = n.getBoundingClientRect(); const s = window.getComputedStyle(n); return r.width > 1 && r.height >= 20 && s.display !== 'none' && s.visibility === 'visible' && s.opacity === '1' && r.left >= info.left - 1 && r.right <= info.right + 1 && n.scrollWidth <= n.clientWidth + 1; }) };
  });
  expect(g.safe).toBe(true); expect(g.gap).toBeGreaterThanOrEqual(31); expect(g.verticalGap).toBeGreaterThanOrEqual(11); expect(g.loaded).toBe(true); expect(g.aspect).toBeLessThan(.03); expect(g.logoWidth).toBeGreaterThanOrEqual(103);
  expect(g.fits).toBe(true); expect(g.noScroll).toBe(true); expect(g.clipped).toBe(false); expect(g.entriesVisible).toBe(true);
  await expect(page.locator('button,nav,a,input,form,[tabindex]')).toHaveCount(0); expect(await visibleDisplayText(page)).not.toMatch(/Page \d+ of|Item \d+ of|rotation|viewport|Refresh published/i);
}
async function neutral(page) {
  await expect(page.locator('#holding')).toBeVisible(); await expect(page.locator('body')).not.toHaveClass(/rally-rules|rally-hours|rally-announcement/);
  await expect(page.locator('body > header')).toHaveCount(1); await expect(page.locator('header > div')).not.toHaveClass(/visually-hidden/); await expect(page.locator('.scope')).toBeVisible();
  await expect(page.locator('#announcement-title')).toHaveText(''); await expect(page.locator('#announcement-body')).toHaveText(''); await expect(page.locator('#display-information')).toHaveText('');
}
for (const [width, height] of [[1920, 1080], [1366, 768], [1280, 720], [1366, 600]]) {
  for (const maximum of [false, true]) {
    test(`rules ${maximum ? 'MAXIMUM' : 'sample'} preserve all text and actual global marker numbers at ${width}x${height}`, async ({ page, demo }) => {
      const input = maximum ? { ...sample, title: 'M'.repeat(120), body: 'W'.repeat(240), contentData: { rules: Array.from({ length: 6 }, (_, i) => `Rule${i}` + 'W'.repeat(115)) } } : sample;
      seed(demo, input); await page.setViewportSize({ width, height }); await page.goto('/display'); let next = 1;
      const pages = await readContentPages(page, async () => {
        await rules(page); await expect(page.locator('#announcement-title')).toHaveText(input.title); const text = await entries(page); const numbers = await markers(page);
        expect(numbers).toEqual(text.map((_, i) => next + i)); if (text.length) expect(await page.locator('#display-information ol').evaluate((n) => n.start)).toBe(next); next += text.length;
        return { text, body: await page.locator('#announcement-body').textContent() };
      });
      expect(pages.flatMap((p) => p.text)).toEqual(input.contentData.rules); expect(pages.some((p) => p.body === input.body)).toBe(true); expect(pages.every((p) => p.body === '' || p.body === input.body)).toBe(true);
      if (maximum) expect(pages.length).toBeGreaterThan(1);
    });
  }
}
const kinds = ['announcement', 'hours', 'countdown', 'rankings', 'signup', 'news-placeholder', 'photo-placeholder'];
function other(kind, now) {
  const value = { title: `Fictional ${kind}`, body: 'Fictional introduction.', startsAt: null, endsAt: null };
  if (kind === 'announcement') return value; if (kind === 'countdown') return { ...value, contentType: kind, targetAt: now + 600000 };
  const data = { hours: { rows: [{ label: 'Sample day', hours: 'Sample hours' }] }, rankings: { rows: [{ team: 'Fictional team', points: 0 }] }, signup: { steps: ['Ask staff for sample details.'] }, 'news-placeholder': { headlines: ['Fictional headline.'] }, 'photo-placeholder': {} };
  return { ...value, contentType: kind, contentData: data[kind] };
}
for (const kind of kinds) {
  test(`rules to ${kind} and back retain dwell, brand modes and no leftover panel heading`, async ({ page, demo }) => {
    seed(demo, { ...sample, contentData: { rules: [sample.contentData.rules[0]] } }); seed(demo, other(kind, demo.now())); await page.goto('/display'); await rules(page);
    await advanceDisplay(page, 29999, demo.advance); await expect(page.locator('#announcement-title')).toHaveText(sample.title); await advanceDisplay(page, 1, demo.advance);
    await expect(page.locator('#announcement-title')).toHaveText(`Fictional ${kind}`); await expect(page.locator('body')).not.toHaveClass(/rally-rules/); await expect(page.locator('.information-heading')).toHaveCount(['signup', 'news-placeholder', 'photo-placeholder'].includes(kind) ? 1 : 0); if (kind === 'signup') await expect(page.locator('.information-heading')).toHaveText('How to get involved'); if (kind === 'news-placeholder') await expect(page.locator('.information-heading')).toHaveText('Gaming news / Sample headlines'); if (kind === 'photo-placeholder') await expect(page.locator('.information-heading')).toHaveText('Photo spotlight · Placeholder');
    await expect(page.locator(['announcement', 'hours', 'countdown', 'rankings', 'signup', 'news-placeholder', 'photo-placeholder'].includes(kind) ? '#announcement-brand > header' : 'body > header')).toHaveCount(1);
    if (['hours', 'countdown', 'rankings', 'signup', 'news-placeholder', 'photo-placeholder'].includes(kind)) { await expect(page.locator('header > div')).toHaveClass('visually-hidden'); await expect(page.locator(kind === 'countdown' ? '#countdown-panel .countdown-notice' : '#display-information .information-notice')).toBeVisible(); }
    else { await expect(page.locator('header > div')).not.toHaveClass(/visually-hidden/); await expect(page.locator('.scope')).toBeVisible(); }
    await advanceDisplay(page, 30000, demo.advance); await rules(page);
  });
}
test('unchanged feed polls never duplicate the fixed public rules heading', async ({ page, demo }) => {
  seed(demo, { ...sample, contentData: { rules: [sample.contentData.rules[0]] } }); await page.goto('/display'); await rules(page);
  for (let i = 0; i < 4; i++) { await refreshDisplay(page); await rules(page); await expect(page.locator('.information-heading')).toHaveCount(1); }
});
test('refused cached rules stay neutral on polls and recover on resize', async ({ page, demo }) => {
  seed(demo); await page.goto('/display'); await rules(page); await page.evaluate(() => { document.documentElement.style.fontSize = '100px'; window.dispatchEvent(new window.Event('resize')); }); await neutral(page);
  await refreshDisplay(page); await neutral(page); await refreshDisplay(page); await neutral(page);
  await page.evaluate(() => { document.documentElement.style.fontSize = ''; window.dispatchEvent(new window.Event('resize')); }); await rules(page);
});
test('fresh visibility restores cached rule numbers only after eligibility and a full dwell', async ({ page, demo }) => {
  seed(demo, { ...sample, contentData: { rules: Array.from({ length: 6 }, (_, i) => `Rule${i}` + 'W'.repeat(115)) } }); await page.goto('/display'); await rules(page); await advanceDisplay(page, 30000, demo.advance);
  const before = await page.locator('#display-status').textContent(); const retained = await entries(page); const numbers = await markers(page); let release; const gate = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/display-feed', async (route) => { await gate; await route.fulfill({ contentType: 'application/json', body: JSON.stringify(demo.store.displayEnvelope()) }); });
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new window.Event('visibilitychange')); });
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new window.Event('visibilitychange')); window.dispatchEvent(new window.Event('resize')); });
  try { await neutral(page); } finally { release(); }
  await displayIdle(page); await rules(page); expect(await entries(page)).toEqual(retained); expect(await markers(page)).toEqual(numbers);
  await advanceDisplay(page, 29999, demo.advance); await expect(page.locator('#display-status')).toHaveText(before); await advanceDisplay(page, 1, demo.advance); await expect(page.locator('#display-status')).not.toHaveText(before);
});
test('failure and withdrawal restore neutral rules disclosures and recover automatically', async ({ page, demo }) => {
  const d = seed(demo); await page.goto('/display'); await rules(page); await page.route('**/api/display-feed', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })); await refreshDisplay(page); await neutral(page);
  await page.unroute('**/api/display-feed'); await advanceDisplay(page, 10000, demo.advance); await rules(page); demo.store.withdraw(d.id, 1); await refreshDisplay(page); await neutral(page);
});
test('unsupported portrait and short views remain neutral then recover the rules panel', async ({ page, demo }) => {
  seed(demo); await page.goto('/display'); await rules(page); for (const [width, height] of [[360, 800], [1280, 500]]) { await page.setViewportSize({ width, height }); await neutral(page); }
  await page.setViewportSize({ width: 1280, height: 720 }); await rules(page);
});
test('literal HTML-looking title intro and rules cannot create images scripts or extra headings', async ({ page, demo }) => {
  const input = { ...sample, title: '<script>window.rulesXss=1</script>', body: '<img src=x onerror="window.rulesXss=1">', contentData: { rules: ['<h3 class="information-heading">Forged heading</h3>', '<img src=x onerror="window.rulesXss=1">'] } };
  seed(demo, input); await page.goto('/display'); await rules(page); await expect(page.locator('#announcement-title')).toHaveText(input.title); await expect(page.locator('#announcement-body')).toHaveText(input.body); expect(await entries(page)).toEqual(input.contentData.rules);
  await expect(page.locator('#announcement .copy img,#display-information img,#announcement script')).toHaveCount(0); expect(await page.evaluate(() => window.rulesXss)).toBeUndefined();
});
test('late hidden-era feed and resize never flash withdrawn rules', async ({ page, demo }) => {
  const d = seed(demo, { ...sample, contentData: { rules: ['WITHDRAWN RULE COPY'] } }); seed(demo, other('announcement', demo.now())); await page.goto('/display'); await rules(page);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new window.Event('visibilitychange')); });
  let captured; let release; let count = 0; const ready = new Promise((resolve) => { captured = resolve; }); const gate = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/display-feed', async (route) => { count++; if (count === 1) { const response = await route.fetch(); captured(); await gate; await route.fulfill({ response }); } else await route.continue(); });
  await page.evaluate(() => window.dispatchEvent(new window.Event('online'))); await ready; demo.store.withdraw(d.id, 1);
  await page.evaluate(() => { window.visibleRuleText = []; new window.MutationObserver(() => { window.visibleRuleText.push(document.querySelector('#display-information').textContent); }).observe(document.querySelector('#display-information'), { childList: true, subtree: true, characterData: true }); Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new window.Event('visibilitychange')); });
  try { await neutral(page); await page.setViewportSize({ width: 1366, height: 768 }); await neutral(page); } finally { release(); }
  await displayIdle(page); await page.clock.runFor(1); await displayIdle(page); await expect(page.locator('#announcement-title')).toHaveText('Fictional announcement'); expect((await page.evaluate(() => window.visibleRuleText)).every((text) => !text.includes('WITHDRAWN RULE COPY'))).toBe(true);
});
test('private rule edits never alter the public ordered list before explicit publication', async ({ page, demo }) => {
  const d = seed(demo); await page.goto('/display'); await rules(page); const edited = { ...sample, contentData: { rules: ['PRIVATE changed guidance'] } };
  const original = await entries(page); demo.store.update(d.id, edited, 1); await refreshDisplay(page); expect(await entries(page)).toEqual(original); demo.store.publish(d.id, 2, 1, 4); await refreshDisplay(page); await rules(page); expect(await entries(page)).toEqual(edited.contentData.rules); expect(await markers(page)).toEqual([1]);
});
