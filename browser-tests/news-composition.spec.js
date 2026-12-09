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
const passwordHash = await hashPassword('Synthetic disconnected news composition fixture only!');
const notice = 'Course demo · Fictional sample headlines. RSS NOT CONNECTED — placeholder only.';
const sample = { contentType: 'news-placeholder', title: 'Next up in gaming.', body: 'A fictional look at teamwork, creativity and play beyond the lab.', startsAt: null, endsAt: null, contentData: { headlines: ['Co-op worlds put teamwork at the center', 'Indie showcase highlights new adventures', 'Fictional teams explore a new season'] } };
const maximum = { ...sample, title: 'M'.repeat(120), body: 'W'.repeat(240), contentData: { headlines: Array.from({ length: 3 }, (_, i) => `Headline${i}` + 'W'.repeat(111)) } };
const test = base.extend({
  demo: async ({}, use) => {
    const dir = mkdtempSync(join(process.env.PI_SCRATCHPAD_DIR ?? tmpdir(), 'pcc-news-poster-')); const filename = join(dir, 'test.sqlite'); const server = createServer(); await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve)); const origin = `http://127.0.0.1:${server.address().port}`; let now = Date.now();
    const app = createApp({ demoAuth: { username: 'synthetic-news', passwordHash, sessionSecret: randomBytes(32).toString('hex'), origin }, draftDatabasePath: filename, now: () => now }); const store = new AnnouncementDraftStore({ filename, now: () => now }); server.on('request', app);
    try { await use({ store, origin, now: () => now, advance: (ms) => { now += ms; } }); }
    finally { store.close(); app.locals.closeResources(); await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }); rmSync(dir, { recursive: true, force: true }); }
  },
  baseURL: async ({ demo }, use) => { await use(demo.origin); },
  page: async ({ page, demo }, use) => { const errors = []; const external = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('request', (r) => { if (!r.url().startsWith(demo.origin + '/')) external.push(r.url()); }); await freezeDisplayClock(page); await use(page); expect(errors).toEqual([]); expect(external).toEqual([]); },
});
function seed(demo, value = sample) { const d = demo.store.create(value); demo.store.publish(d.id, 1, 0, 4); return d; }
async function entries(page) { return page.locator('#display-information .news-headline').allTextContents(); }
async function numbers(page) { return page.locator('#display-information .news-position').allTextContents(); }
async function poster(page) {
  await expect(page.locator('body')).toHaveClass(/rally-news-placeholder/); await expect(page.locator('body')).not.toHaveClass(/rally-announcement|rally-hours|rally-rules|rally-countdown|rally-rankings|rally-signup/); await expect(page.locator('#announcement')).toBeVisible(); await expect(page.locator('#announcement-brand > header')).toHaveCount(1);
  await expect(page.locator('header')).toHaveCount(1); await expect(page.locator('img')).toHaveCount(1); await expect(page.locator('header > div')).toHaveClass('visually-hidden'); await expect(page.locator('.information-notice')).toBeVisible(); await expect(page.locator('.information-notice')).toHaveText(notice); await expect(page.locator('.information-notice')).toHaveCSS('clip-path', 'none');
  await expect(page.locator('body')).toHaveCSS('background-image', 'linear-gradient(120deg, rgb(142, 9, 38) 61%, rgb(16, 14, 13) 61%)');
  const count = await page.locator('#display-information li').count(); await expect(page.locator('.information-heading')).toHaveCount(count ? 1 : 0); await expect(page.locator('.news-position')).toHaveCount(count); await expect(page.locator('.news-headline')).toHaveCount(count);
  if (count) { await expect(page.locator('.information-heading')).toHaveText('Gaming news / Sample headlines'); await expect(page.locator('.eyebrow')).toHaveText('Around the gaming world'); await expect(page.locator('#display-information ul')).toHaveAttribute('role', 'list'); await expect(page.locator('#display-information ol')).toHaveCount(0); expect(await page.locator('.news-position').evaluateAll((nodes) => nodes.every((n) => n.getAttribute('aria-hidden') === 'true'))).toBe(true); }
  const g = await page.evaluate(() => {
    const p = document.querySelector('#announcement'); const copy = p.querySelector('.copy').getBoundingClientRect(); const h = document.querySelector('header').getBoundingClientRect(); const info = document.querySelector('#display-information').getBoundingClientRect(); const img = document.querySelector('.brand-logo'); const logo = img.getBoundingClientRect(); const n = document.querySelector('.information-notice').getBoundingClientRect(); const list = document.querySelector('#display-information ul')?.getBoundingClientRect();
    return { safe: [copy, h, info, logo, n].every((r) => r.left >= window.innerWidth * .05 - 1 && r.right <= window.innerWidth * .95 + 1 && r.top >= window.innerHeight * .05 - 1 && r.bottom <= window.innerHeight * .95 + 1), gap: Math.min(h.left, info.left) - copy.right, verticalGap: info.top - h.bottom, loaded: img.complete && img.naturalWidth > 0, aspect: Math.abs(logo.width / logo.height - img.naturalWidth / img.naturalHeight), fits: p.scrollHeight <= p.clientHeight + 1 && p.scrollWidth <= p.clientWidth + 1, noScroll: document.documentElement.scrollHeight <= window.innerHeight + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1,
      clipped: [p, document.querySelector('.copy'), document.querySelector('#display-information')].some((node) => ['hidden', 'clip'].includes(window.getComputedStyle(node).overflowY)), cautionAfterList: !list || n.top >= list.bottom + 11,
      rowsFit: [...document.querySelectorAll('#display-information li')].every((row) => { const cells = [...row.children]; const rects = cells.map((cell) => cell.getBoundingClientRect()); return cells.length === 2 && rects[0].right < rects[1].left && cells.every((cell) => { const r = cell.getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(cell); const t = range.getBoundingClientRect(); const s = window.getComputedStyle(cell); return r.height > 10 && s.visibility === 'visible' && s.opacity === '1' && r.left >= info.left - 1 && r.right <= info.right + 1 && t.left >= r.left - 1 && t.right <= r.right + 1 && t.top >= r.top - 1 && t.bottom <= r.bottom + 1 && cell.scrollWidth <= cell.clientWidth + 1; }); }) };
  });
  expect(g.safe).toBe(true); expect(g.gap).toBeGreaterThanOrEqual(31); expect(g.verticalGap).toBeGreaterThanOrEqual(11); expect(g.loaded).toBe(true); expect(g.aspect).toBeLessThan(.03); expect(g.fits).toBe(true); expect(g.noScroll).toBe(true); expect(g.clipped).toBe(false); expect(g.rowsFit).toBe(true); expect(g.cautionAfterList).toBe(true);
  await expect(page.locator('button,nav,a,input,form,[tabindex],canvas,svg,time,.news-source,.news-byline')).toHaveCount(0); expect(await visibleDisplayText(page)).not.toMatch(/Page \d+ of|Item \d+ of|rotation|viewport|Refresh published|Demo Gaming Wire|Demo Indie Desk|Demo Esports Brief/i);
}
async function neutral(page) {
  await expect(page.locator('#holding')).toBeVisible(); await expect(page.locator('body')).not.toHaveClass(/rally-news-placeholder|rally-signup|rally-rankings|rally-countdown|rally-rules|rally-hours|rally-announcement/); await expect(page.locator('body > header')).toHaveCount(1); await expect(page.locator('header > div')).not.toHaveClass(/visually-hidden/); await expect(page.locator('.scope')).toBeVisible(); await expect(page.locator('#display-information')).toHaveText(''); await expect(page.locator('#announcement-title')).toHaveText(''); await expect(page.locator('#announcement-body')).toHaveText('');
}
for (const [width, height] of [[1920, 1080], [1366, 768], [1280, 720], [1366, 600]]) {
  for (const max of [false, true]) {
    test(`news ${max ? 'MAXIMUM' : 'sample'} preserve full text and global decorative positions at ${width}x${height}`, async ({ page, demo }) => {
      const input = max ? maximum : sample; seed(demo, input); await page.setViewportSize({ width, height }); await page.goto('/display'); let next = 1;
      const chunks = await readContentPages(page, async () => { await poster(page); await expect(page.locator('#announcement-title')).toHaveText(input.title); const text = await entries(page); expect(await numbers(page)).toEqual(text.map((_, i) => String(next + i).padStart(2, '0'))); next += text.length; return { text, body: await page.locator('#announcement-body').textContent() }; });
      expect(chunks.flatMap((c) => c.text)).toEqual(input.contentData.headlines); expect(chunks.some((c) => c.body === input.body)).toBe(true); expect(chunks.every((c) => c.body === '' || c.body === input.body)).toBe(true);
      if (max && height === 600) { expect(chunks.length).toBeGreaterThan(1); expect(chunks.filter((c) => c.text.length).length).toBeGreaterThan(1); }
      if (!max) { expect(chunks.length).toBe(1); await expect(page.locator('#announcement')).not.toHaveClass(/compact-type/); expect(await page.locator('.information-notice').evaluate((n) => Number.parseFloat(window.getComputedStyle(n).fontSize))).toBeGreaterThanOrEqual(16); }
    });
  }
}
const kinds = ['announcement', 'hours', 'rules', 'countdown', 'rankings', 'signup', 'photo-placeholder'];
function other(kind, now) {
  const x = { title: `Fictional ${kind}`, body: 'Fictional introduction.', startsAt: null, endsAt: null }; if (kind === 'announcement') return x; if (kind === 'countdown') return { ...x, contentType: kind, targetAt: now + 600000 };
  const data = { hours: { rows: [{ label: 'Sample day', hours: 'Sample hours' }] }, rules: { rules: ['Sample guidance.'] }, rankings: { rows: [{ team: 'Fictional team', points: 1240 }] }, signup: { steps: ['Ask staff for sample details.'] }, 'photo-placeholder': {} }; return { ...x, contentType: kind, contentData: data[kind] };
}
for (const kind of kinds) {
  test(`news to ${kind} and back retain full dwell and independent composition`, async ({ page, demo }) => {
    seed(demo, { ...sample, contentData: { headlines: [sample.contentData.headlines[0]] } }); seed(demo, other(kind, demo.now())); await page.goto('/display'); await poster(page); await advanceDisplay(page, 29999, demo.advance); await expect(page.locator('#announcement-title')).toHaveText(sample.title); await advanceDisplay(page, 1, demo.advance); await expect(page.locator('#announcement-title')).toHaveText(`Fictional ${kind}`); await expect(page.locator('body')).not.toHaveClass(/rally-news-placeholder/); await expect(page.locator('.news-position,.news-headline')).toHaveCount(0);
    await expect(page.locator('#announcement-brand > header')).toHaveCount(1); await expect(page.locator('.information-heading')).toHaveCount(['rules', 'signup', 'photo-placeholder'].includes(kind) ? 1 : 0); if (kind === 'rules') await expect(page.locator('.information-heading')).toHaveText('In our shared space'); if (kind === 'signup') await expect(page.locator('.information-heading')).toHaveText('How to get involved'); if (kind === 'photo-placeholder') await expect(page.locator('.information-heading')).toHaveText('Photo spotlight · Placeholder');
    if (['hours', 'rules', 'countdown', 'rankings', 'signup', 'photo-placeholder'].includes(kind)) { await expect(page.locator('header > div')).toHaveClass('visually-hidden'); await expect(page.locator(kind === 'countdown' ? '.countdown-notice' : '.information-notice')).toBeVisible(); } else { await expect(page.locator('header > div')).not.toHaveClass(/visually-hidden/); await expect(page.locator('.scope')).toBeVisible(); }
    await advanceDisplay(page, 30000, demo.advance); await poster(page); expect(await numbers(page)).toEqual(['01']);
  });
}
test('duplicate and distinct fictional headlines retain exact entered order without deduplication', async ({ page, demo }) => {
  const input = { ...sample, contentData: { headlines: ['Repeated fictional headline', 'Second entered headline', 'Repeated fictional headline'] } }; seed(demo, input); await page.goto('/display'); await poster(page); expect(await entries(page)).toEqual(input.contentData.headlines); expect(await numbers(page)).toEqual(['01', '02', '03']);
});
test('unchanged polls preserve raw feed and node identities without duplicating headlines numbers or heading', async ({ page, demo }) => {
  seed(demo); await page.goto('/display'); await poster(page); const before = JSON.stringify(demo.store.displayFeed()); await page.evaluate(() => { window.newsNodes = [...document.querySelectorAll('.news-position,.news-headline,.information-heading')]; });
  for (let i = 0; i < 4; i++) { await refreshDisplay(page); await poster(page); expect(await entries(page)).toEqual(sample.contentData.headlines); expect(await numbers(page)).toEqual(['01', '02', '03']); expect(await page.evaluate(() => { const nodes = [...document.querySelectorAll('.news-position,.news-headline,.information-heading')]; return nodes.length === window.newsNodes.length && nodes.every((n, i) => n === window.newsNodes[i]); })).toBe(true); }
  expect(JSON.stringify(demo.store.displayFeed())).toBe(before); expect(demo.store.displayFeed()[0].contentData).toEqual(sample.contentData);
});
test('refused cached news stays neutral across polls then recovers on resize', async ({ page, demo }) => {
  seed(demo); await page.goto('/display'); await poster(page); await page.evaluate(() => { document.documentElement.style.fontSize = '100px'; window.dispatchEvent(new window.Event('resize')); }); await neutral(page); await refreshDisplay(page); await neutral(page); await refreshDisplay(page); await neutral(page); await page.evaluate(() => { document.documentElement.style.fontSize = ''; window.dispatchEvent(new window.Event('resize')); }); await poster(page);
});
test('fresh visibility and resize restore cached headline positions only after eligibility and full dwell', async ({ page, demo }) => {
  seed(demo, maximum); await page.setViewportSize({ width: 1366, height: 600 }); await page.goto('/display'); await poster(page); await expect(page.locator('#display-status')).toHaveText(/Page 1 of [2-9]\./); await advanceDisplay(page, 30000, demo.advance); const before = await page.locator('#display-status').textContent(); const retained = await entries(page); const positions = await numbers(page); let release; const gate = new Promise((resolve) => { release = resolve; }); await page.route('**/api/display-feed', async (route) => { await gate; await route.fulfill({ contentType: 'application/json', body: JSON.stringify(demo.store.displayEnvelope()) }); });
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new window.Event('visibilitychange')); }); await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new window.Event('visibilitychange')); window.dispatchEvent(new window.Event('resize')); }); try { await neutral(page); } finally { release(); } await displayIdle(page); await poster(page); expect(await entries(page)).toEqual(retained); expect(await numbers(page)).toEqual(positions); await advanceDisplay(page, 29999, demo.advance); await expect(page.locator('#display-status')).toHaveText(before); await advanceDisplay(page, 1, demo.advance); await expect(page.locator('#display-status')).not.toHaveText(before);
});
test('network failure and withdrawal clear fictional news then valid feed recovers automatically', async ({ page, demo }) => {
  const d = seed(demo); await page.goto('/display'); await poster(page); await page.route('**/api/display-feed', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })); await refreshDisplay(page); await neutral(page); await page.unroute('**/api/display-feed'); await advanceDisplay(page, 10000, demo.advance); await poster(page); demo.store.withdraw(d.id, 1); await refreshDisplay(page); await neutral(page);
});
test('unsupported portrait and short news layouts remain neutral then recover', async ({ page, demo }) => {
  seed(demo); await page.goto('/display'); await poster(page); for (const [width, height] of [[360, 800], [1280, 500]]) { await page.setViewportSize({ width, height }); await neutral(page); } await page.setViewportSize({ width: 1280, height: 720 }); await poster(page);
});
test('literal HTML-looking copy cannot create source attribution images headings links forms or scripts', async ({ page, demo }) => {
  const input = { ...sample, title: '<script>window.newsXss=1</script>', body: '<img src=x onerror="window.newsXss=1">', contentData: { headlines: ['<h3 class="information-heading">Forged source</h3>', '<form><a href="https://example.invalid">Not a source link</a></form>'] } }; seed(demo, input); await page.goto('/display'); await poster(page); await expect(page.locator('#announcement-title')).toHaveText(input.title); await expect(page.locator('#announcement-body')).toHaveText(input.body); expect(await entries(page)).toEqual(input.contentData.headlines); await expect(page.locator('#announcement .copy img,#display-information img,#announcement script')).toHaveCount(0); expect(await page.evaluate(() => window.newsXss)).toBeUndefined();
});
test('late hidden-era feed and resize cannot transiently flash withdrawn fictional headlines', async ({ page, demo }) => {
  const d = seed(demo, { ...sample, contentData: { headlines: ['WITHDRAWN FICTIONAL HEADLINE'] } }); seed(demo, other('announcement', demo.now())); await page.goto('/display'); await poster(page); await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new window.Event('visibilitychange')); }); let captured; let release; let count = 0; const ready = new Promise((resolve) => { captured = resolve; }); const gate = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/display-feed', async (route) => { count++; if (count === 1) { const response = await route.fetch(); captured(); await gate; await route.fulfill({ response }); } else await route.continue(); }); await page.evaluate(() => window.dispatchEvent(new window.Event('online'))); await ready; demo.store.withdraw(d.id, 1);
  await page.evaluate(() => { window.newsPaints = []; new window.MutationObserver(() => { window.newsPaints.push(document.querySelector('#display-information').textContent); }).observe(document.querySelector('#display-information'), { childList: true, subtree: true, characterData: true }); Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new window.Event('visibilitychange')); }); try { await neutral(page); await page.setViewportSize({ width: 1366, height: 768 }); await neutral(page); } finally { release(); } await displayIdle(page); await page.clock.runFor(1); await displayIdle(page); await expect(page.locator('#announcement-title')).toHaveText('Fictional announcement'); expect((await page.evaluate(() => window.newsPaints)).every((text) => !text.includes('WITHDRAWN FICTIONAL HEADLINE'))).toBe(true);
});
test('private headline edits remain private until explicit saved-version publication', async ({ page, demo }) => {
  const d = seed(demo); await page.goto('/display'); await poster(page); const edited = { ...sample, contentData: { headlines: ['PRIVATE changed headline'] } }; const before = await entries(page); demo.store.update(d.id, edited, 1); await refreshDisplay(page); expect(await entries(page)).toEqual(before); demo.store.publish(d.id, 2, 1, 4); await refreshDisplay(page); await poster(page); expect(await entries(page)).toEqual(edited.contentData.headlines); expect(await numbers(page)).toEqual(['01']);
});
test('controlled introduction-only news page retains disconnected disclosure and timed reconstruction', async ({ page, demo }) => {
  seed(demo); await page.setViewportSize({ width: 1366, height: 600 }); await page.goto('/display'); await poster(page);
  await page.evaluate(() => { document.styleSheets[1].insertRule('.rally-news-placeholder #announcement:not(.context-page):has(#announcement-body:not(:empty)) #display-information { padding-bottom: 800px; }'); window.dispatchEvent(new window.Event('resize')); });
  await expect(page.locator('#announcement')).toHaveClass(/context-page/); await expect(page.locator('#display-information li')).toHaveCount(0); await expect(page.locator('#display-status')).toContainText('Page 1 of 2.');
  const chunks = await readContentPages(page, async () => { await poster(page); await expect(page.locator('#announcement-title')).toHaveText(sample.title); return { body: await page.locator('#announcement-body').textContent(), text: await entries(page), positions: await numbers(page) }; });
  expect(chunks).toEqual([{ body: sample.body, text: [], positions: [] }, { body: '', text: sample.contentData.headlines, positions: ['01', '02', '03'] }]);
});
test('combining emoji and mixed-script fictional news reconstructs exactly across timed pages', async ({ page, demo }) => {
  const input = { ...sample, body: '👩🏽‍💻é漢字\n'.repeat(15), contentData: { headlines: ['👩🏽‍💻é漢字 '.repeat(8), 'Second\nline\tand spaces.', '👩🏽‍💻é漢字 '.repeat(8)] } }; seed(demo, input); await page.setViewportSize({ width: 1366, height: 600 }); await page.goto('/display'); const chunks = await readContentPages(page, async () => { await poster(page); return { body: await page.locator('#announcement-body').textContent(), text: await entries(page) }; }); expect(chunks.flatMap((c) => c.text)).toEqual(input.contentData.headlines.map((s) => s.trim())); expect(chunks.some((c) => c.body === input.body.trim())).toBe(true);
});
test('decorative positions stay out of the accessibility tree while original headlines remain a semantic list', async ({ page, demo }) => {
  seed(demo); await page.goto('/display'); await poster(page); await expect(page.getByRole('list')).toHaveCount(1); await expect(page.getByRole('listitem')).toHaveCount(3); const session = await page.context().newCDPSession(page);
  try { const { nodes } = await session.send('Accessibility.getFullAXTree'); const text = nodes.filter((n) => !n.ignored && n.role?.value === 'StaticText').map((n) => n.name?.value); for (const headline of sample.contentData.headlines) expect(text).toContain(headline); expect(text.some((s) => ['01', '02', '03'].includes(s))).toBe(false); }
  finally { await session.detach(); }
});
