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
const passwordHash = await hashPassword('Synthetic signup composition fixture only!');
const notice = 'Course demo · Information only. No registration collection or destination is connected.';
const sample = { contentType: 'signup', title: 'Your team starts here.', body: 'Competitive player or first-time teammate? Explore fictional demo steps with staff.', startsAt: null, endsAt: null, contentData: { steps: ['Talk to staff in the E Sports Lab.', 'Ask about sample games and sessions.', 'Learn where approved details will be announced.'] } };
const maximum = { ...sample, title: 'M'.repeat(120), body: 'W'.repeat(240), contentData: { steps: Array.from({ length: 3 }, (_, i) => `Step${i}` + 'W'.repeat(115)) } };
const test = base.extend({
  demo: async ({}, use) => {
    const dir = mkdtempSync(join(process.env.PI_SCRATCHPAD_DIR ?? tmpdir(), 'pcc-signup-poster-')); const filename = join(dir, 'test.sqlite'); const server = createServer(); await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve)); const origin = `http://127.0.0.1:${server.address().port}`; let now = Date.now();
    const app = createApp({ demoAuth: { username: 'synthetic-signup', passwordHash, sessionSecret: randomBytes(32).toString('hex'), origin }, draftDatabasePath: filename, now: () => now }); const store = new AnnouncementDraftStore({ filename, now: () => now }); server.on('request', app);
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
  try { const { nodes } = await session.send('Accessibility.getFullAXTree'); return nodes.filter((n) => !n.ignored && n.role?.value === 'ListMarker').map((n) => { expect(n.name?.value).toMatch(/^0[1-3]\.\s*$/); return Number(n.name.value.trim().slice(0, -1)); }); }
  finally { await session.detach(); }
}
async function poster(page) {
  await expect(page.locator('body')).toHaveClass(/rally-signup/); await expect(page.locator('body')).not.toHaveClass(/rally-announcement|rally-hours|rally-rules|rally-countdown|rally-rankings/); await expect(page.locator('#announcement')).toBeVisible(); await expect(page.locator('#announcement-brand > header')).toHaveCount(1);
  await expect(page.locator('header')).toHaveCount(1); await expect(page.locator('img')).toHaveCount(1); await expect(page.locator('header > div')).toHaveClass('visually-hidden'); await expect(page.locator('.information-notice')).toBeVisible(); await expect(page.locator('.information-notice')).toHaveText(notice); await expect(page.locator('.information-notice')).toHaveCSS('clip-path', 'none');
  await expect(page.locator('body')).toHaveCSS('background-image', 'linear-gradient(120deg, rgb(142, 9, 38) 61%, rgb(16, 14, 13) 61%)');
  const count = await page.locator('#display-information li').count(); await expect(page.locator('.information-heading')).toHaveCount(count ? 1 : 0);
  if (count) { await expect(page.locator('.information-heading')).toHaveText('How to get involved'); await expect(page.locator('#display-information ol')).toHaveCSS('list-style-type', 'decimal-leading-zero'); await expect(page.locator('.eyebrow')).toHaveText('Find your squad / Join the community'); }
  const g = await page.evaluate(() => {
    const { innerWidth, innerHeight } = window; const getComputedStyle = (node) => window.getComputedStyle(node);
    const p = document.querySelector('#announcement'); const copy = p.querySelector('.copy').getBoundingClientRect(); const h = document.querySelector('header').getBoundingClientRect(); const info = document.querySelector('#display-information').getBoundingClientRect(); const img = document.querySelector('.brand-logo'); const logo = img.getBoundingClientRect(); const n = document.querySelector('.information-notice').getBoundingClientRect(); const list = document.querySelector('#display-information ol')?.getBoundingClientRect();
    return { safe: [copy, h, info, logo, n].every((r) => r.left >= innerWidth * .05 - 1 && r.right <= innerWidth * .95 + 1 && r.top >= innerHeight * .05 - 1 && r.bottom <= innerHeight * .95 + 1), gap: Math.min(h.left, info.left) - copy.right, verticalGap: info.top - h.bottom, loaded: img.complete && img.naturalWidth > 0, aspect: Math.abs(logo.width / logo.height - img.naturalWidth / img.naturalHeight), fits: p.scrollHeight <= p.clientHeight + 1 && p.scrollWidth <= p.clientWidth + 1, noScroll: document.documentElement.scrollHeight <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth + 1,
      clipped: [p, document.querySelector('.copy'), document.querySelector('#display-information')].some((node) => ['hidden', 'clip'].includes(getComputedStyle(node).overflowY)), cautionAfterList: !list || n.top >= list.bottom + 11,
      entriesFit: [...document.querySelectorAll('#display-information li')].every((node) => { const r = node.getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(node); const t = range.getBoundingClientRect(); const s = getComputedStyle(node); return r.height >= 20 && s.visibility === 'visible' && s.opacity === '1' && r.left >= info.left - 1 && r.right <= info.right + 1 && t.left >= r.left - 1 && t.right <= r.right + 1 && t.top >= r.top - 1 && t.bottom <= r.bottom + 1 && node.scrollWidth <= node.clientWidth + 1; }) };
  });
  expect(g.safe).toBe(true); expect(g.gap).toBeGreaterThanOrEqual(31); expect(g.verticalGap).toBeGreaterThanOrEqual(11); expect(g.loaded).toBe(true); expect(g.aspect).toBeLessThan(.03); expect(g.fits).toBe(true); expect(g.noScroll).toBe(true); expect(g.clipped).toBe(false); expect(g.entriesFit).toBe(true); expect(g.cautionAfterList).toBe(true);
  await expect(page.locator('button,nav,a,input,form,[tabindex],canvas,svg')).toHaveCount(0); expect(await visibleDisplayText(page)).not.toMatch(/Page \d+ of|Item \d+ of|rotation|viewport|Refresh published|All skill levels welcome|Example interest session/i);
}
async function neutral(page) {
  await expect(page.locator('#holding')).toBeVisible(); await expect(page.locator('body')).not.toHaveClass(/rally-signup|rally-rankings|rally-countdown|rally-rules|rally-hours|rally-announcement/); await expect(page.locator('body > header')).toHaveCount(1); await expect(page.locator('header > div')).not.toHaveClass(/visually-hidden/); await expect(page.locator('.scope')).toBeVisible(); await expect(page.locator('#display-information')).toHaveText(''); await expect(page.locator('#announcement-title')).toHaveText(''); await expect(page.locator('#announcement-body')).toHaveText('');
}
for (const [width, height] of [[1920, 1080], [1366, 768], [1280, 720], [1366, 600]]) {
  for (const max of [false, true]) {
    test(`signup ${max ? 'MAXIMUM' : 'sample'} preserve full text and native global step numbers at ${width}x${height}`, async ({ page, demo }) => {
      const input = max ? maximum : sample; seed(demo, input); await page.setViewportSize({ width, height }); await page.goto('/display'); let next = 1;
      const chunks = await readContentPages(page, async () => { await poster(page); await expect(page.locator('#announcement-title')).toHaveText(input.title); const text = await entries(page); expect(await markers(page)).toEqual(text.map((_, i) => next + i)); if (text.length) expect(await page.locator('#display-information ol').evaluate((n) => n.start)).toBe(next); next += text.length; return { text, body: await page.locator('#announcement-body').textContent() }; });
      expect(chunks.flatMap((c) => c.text)).toEqual(input.contentData.steps); expect(chunks.some((c) => c.body === input.body)).toBe(true); expect(chunks.every((c) => c.body === '' || c.body === input.body)).toBe(true);
      if (max && height === 600) { expect(chunks.length).toBeGreaterThan(1); expect(chunks.filter((c) => c.text.length).length).toBeGreaterThan(1); }
      if (!max) { expect(chunks.length).toBe(1); await expect(page.locator('#announcement')).not.toHaveClass(/compact-type/); }
    });
  }
}
const kinds = ['announcement', 'hours', 'rules', 'countdown', 'rankings', 'news-placeholder', 'photo-placeholder'];
function other(kind, now) {
  const x = { title: `Fictional ${kind}`, body: 'Fictional introduction.', startsAt: null, endsAt: null }; if (kind === 'announcement') return x; if (kind === 'countdown') return { ...x, contentType: kind, targetAt: now + 600000 };
  const data = { hours: { rows: [{ label: 'Sample day', hours: 'Sample hours' }] }, rules: { rules: ['Sample guidance.'] }, rankings: { rows: [{ team: 'Fictional team', points: 1240 }] }, 'news-placeholder': { headlines: ['Fictional headline.'] }, 'photo-placeholder': {} }; return { ...x, contentType: kind, contentData: data[kind] };
}
for (const kind of kinds) {
  test(`signup to ${kind} and back retain full dwell and restore independent composition`, async ({ page, demo }) => {
    seed(demo, { ...sample, contentData: { steps: [sample.contentData.steps[0]] } }); seed(demo, other(kind, demo.now())); await page.goto('/display'); await poster(page); await advanceDisplay(page, 29999, demo.advance); await expect(page.locator('#announcement-title')).toHaveText(sample.title); await advanceDisplay(page, 1, demo.advance); await expect(page.locator('#announcement-title')).toHaveText(`Fictional ${kind}`); await expect(page.locator('body')).not.toHaveClass(/rally-signup/);
    await expect(page.locator(['announcement', 'hours', 'rules', 'countdown', 'rankings', 'news-placeholder', 'photo-placeholder'].includes(kind) ? '#announcement-brand > header' : 'body > header')).toHaveCount(1); await expect(page.locator('.information-heading')).toHaveCount(['rules', 'news-placeholder', 'photo-placeholder'].includes(kind) ? 1 : 0); if (kind === 'rules') await expect(page.locator('.information-heading')).toHaveText('In our shared space'); if (kind === 'news-placeholder') await expect(page.locator('.information-heading')).toHaveText('Gaming news / Sample headlines'); if (kind === 'photo-placeholder') await expect(page.locator('.information-heading')).toHaveText('Photo spotlight · Placeholder');
    if (['hours', 'rules', 'countdown', 'rankings', 'news-placeholder', 'photo-placeholder'].includes(kind)) { await expect(page.locator('header > div')).toHaveClass('visually-hidden'); await expect(page.locator(kind === 'countdown' ? '.countdown-notice' : '.information-notice')).toBeVisible(); } else { await expect(page.locator('header > div')).not.toHaveClass(/visually-hidden/); await expect(page.locator('.scope')).toBeVisible(); }
    await advanceDisplay(page, 30000, demo.advance); await poster(page); expect(await markers(page)).toEqual([1]);
  });
}
test('duplicate and distinct steps retain exact entered order without deduplication', async ({ page, demo }) => {
  const input = { ...sample, contentData: { steps: ['Duplicate unchanged.', 'Second exact.', 'Duplicate unchanged.'] } }; seed(demo, input); await page.goto('/display'); await poster(page); expect(await entries(page)).toEqual(input.contentData.steps); expect(await markers(page)).toEqual([1, 2, 3]);
});
test('unchanged polls never duplicate the public heading or mutate raw steps and schedules', async ({ page, demo }) => {
  seed(demo); await page.goto('/display'); await poster(page); const before = JSON.stringify(demo.store.displayFeed()); for (let i = 0; i < 4; i++) { await refreshDisplay(page); await poster(page); await expect(page.locator('.information-heading')).toHaveCount(1); expect(await entries(page)).toEqual(sample.contentData.steps); } expect(JSON.stringify(demo.store.displayFeed())).toBe(before);
});
test('refused cached signup stays neutral across polls then recovers on resize', async ({ page, demo }) => {
  seed(demo); await page.goto('/display'); await poster(page); await page.evaluate(() => { document.documentElement.style.fontSize = '100px'; window.dispatchEvent(new window.Event('resize')); }); await neutral(page); await refreshDisplay(page); await neutral(page); await refreshDisplay(page); await neutral(page); await page.evaluate(() => { document.documentElement.style.fontSize = ''; window.dispatchEvent(new window.Event('resize')); }); await poster(page);
});
test('fresh visibility and resize restore cached native numbers only after eligibility and full dwell', async ({ page, demo }) => {
  seed(demo, maximum); await page.setViewportSize({ width: 1366, height: 600 }); await page.goto('/display'); await poster(page); await expect(page.locator('#display-status')).toHaveText(/Page 1 of [2-9]\./); await advanceDisplay(page, 30000, demo.advance); const before = await page.locator('#display-status').textContent(); const retained = await entries(page); const numbers = await markers(page); let release; const gate = new Promise((resolve) => { release = resolve; }); await page.route('**/api/display-feed', async (route) => { await gate; await route.fulfill({ contentType: 'application/json', body: JSON.stringify(demo.store.displayEnvelope()) }); });
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new window.Event('visibilitychange')); }); await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new window.Event('visibilitychange')); window.dispatchEvent(new window.Event('resize')); }); try { await neutral(page); } finally { release(); } await displayIdle(page); await poster(page); expect(await entries(page)).toEqual(retained); expect(await markers(page)).toEqual(numbers); await advanceDisplay(page, 29999, demo.advance); await expect(page.locator('#display-status')).toHaveText(before); await advanceDisplay(page, 1, demo.advance); await expect(page.locator('#display-status')).not.toHaveText(before);
});
test('network failure and withdrawal clear signup then valid feeds recover automatically', async ({ page, demo }) => {
  const d = seed(demo); await page.goto('/display'); await poster(page); await page.route('**/api/display-feed', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })); await refreshDisplay(page); await neutral(page); await page.unroute('**/api/display-feed'); await advanceDisplay(page, 10000, demo.advance); await poster(page); demo.store.withdraw(d.id, 1); await refreshDisplay(page); await neutral(page);
});
test('unsupported portrait and short signup layouts remain neutral then recover', async ({ page, demo }) => {
  seed(demo); await page.goto('/display'); await poster(page); for (const [width, height] of [[360, 800], [1280, 500]]) { await page.setViewportSize({ width, height }); await neutral(page); } await page.setViewportSize({ width: 1280, height: 720 }); await poster(page);
});
test('literal HTML-looking title intro and steps cannot create images headings links forms or scripts', async ({ page, demo }) => {
  const input = { ...sample, title: '<script>window.signupXss=1</script>', body: '<img src=x onerror="window.signupXss=1">', contentData: { steps: ['<h3 class="information-heading">Forged heading</h3>', '<form><a href="https://example.invalid">Not a destination</a></form>'] } }; seed(demo, input); await page.goto('/display'); await poster(page); await expect(page.locator('#announcement-title')).toHaveText(input.title); await expect(page.locator('#announcement-body')).toHaveText(input.body); expect(await entries(page)).toEqual(input.contentData.steps); await expect(page.locator('#announcement .copy img,#display-information img,#announcement script')).toHaveCount(0); expect(await page.evaluate(() => window.signupXss)).toBeUndefined();
});
test('late hidden-era feed and resize cannot transiently flash withdrawn signup steps', async ({ page, demo }) => {
  const d = seed(demo, { ...sample, contentData: { steps: ['WITHDRAWN SIGNUP STEP'] } }); seed(demo, other('announcement', demo.now())); await page.goto('/display'); await poster(page); await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new window.Event('visibilitychange')); }); let captured; let release; let count = 0; const ready = new Promise((resolve) => { captured = resolve; }); const gate = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/display-feed', async (route) => { count++; if (count === 1) { const response = await route.fetch(); captured(); await gate; await route.fulfill({ response }); } else await route.continue(); }); await page.evaluate(() => window.dispatchEvent(new window.Event('online'))); await ready; demo.store.withdraw(d.id, 1);
  await page.evaluate(() => { window.signupPaints = []; new window.MutationObserver(() => { window.signupPaints.push(document.querySelector('#display-information').textContent); }).observe(document.querySelector('#display-information'), { childList: true, subtree: true, characterData: true }); Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new window.Event('visibilitychange')); }); try { await neutral(page); await page.setViewportSize({ width: 1366, height: 768 }); await neutral(page); } finally { release(); } await displayIdle(page); await page.clock.runFor(1); await displayIdle(page); await expect(page.locator('#announcement-title')).toHaveText('Fictional announcement'); expect((await page.evaluate(() => window.signupPaints)).every((text) => !text.includes('WITHDRAWN SIGNUP STEP'))).toBe(true);
});
test('private step edits remain private until explicit saved-version publication', async ({ page, demo }) => {
  const d = seed(demo); await page.goto('/display'); await poster(page); const edited = { ...sample, contentData: { steps: ['PRIVATE changed step'] } }; const before = await entries(page); demo.store.update(d.id, edited, 1); await refreshDisplay(page); expect(await entries(page)).toEqual(before); demo.store.publish(d.id, 2, 1, 4); await refreshDisplay(page); await poster(page); expect(await entries(page)).toEqual(edited.contentData.steps); expect(await markers(page)).toEqual([1]);
});
test('controlled introduction-only page retains its visible disclosure and full timed reconstruction', async ({ page, demo }) => {
  seed(demo); await page.setViewportSize({ width: 1366, height: 600 }); await page.goto('/display'); await poster(page);
  // Force the shared planner's separate-introduction branch without changing it.
  await page.evaluate(() => { document.styleSheets[1].insertRule('.rally-signup #announcement:not(.context-page):has(#announcement-body:not(:empty)) #display-information { padding-bottom: 800px; }'); window.dispatchEvent(new window.Event('resize')); });
  await expect(page.locator('#announcement')).toHaveClass(/context-page/); await expect(page.locator('#display-information li')).toHaveCount(0); await expect(page.locator('#display-status')).toContainText('Page 1 of 2.');
  const chunks = await readContentPages(page, async () => { await poster(page); await expect(page.locator('#announcement-title')).toHaveText(sample.title); return { body: await page.locator('#announcement-body').textContent(), text: await entries(page), numbers: await markers(page) }; });
  expect(chunks).toEqual([{ body: sample.body, text: [], numbers: [] }, { body: '', text: sample.contentData.steps, numbers: [1, 2, 3] }]);
});
test('combining emoji and mixed-script signup text reconstructs exactly across real timed pages', async ({ page, demo }) => {
  const input = { ...sample, body: '👩🏽‍💻é漢字\n'.repeat(15), contentData: { steps: ['👩🏽‍💻é漢字 '.repeat(8), 'Second\nline\tand spaces.', '👩🏽‍💻é漢字 '.repeat(8)] } }; seed(demo, input); await page.setViewportSize({ width: 1366, height: 600 }); await page.goto('/display'); const chunks = await readContentPages(page, async () => { await poster(page); return { body: await page.locator('#announcement-body').textContent(), text: await entries(page) }; }); expect(chunks.flatMap((c) => c.text)).toEqual(input.contentData.steps.map((s) => s.trim())); expect(chunks.some((c) => c.body === input.body.trim())).toBe(true);
});
