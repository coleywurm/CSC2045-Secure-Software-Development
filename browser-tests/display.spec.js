import { freezeDisplayClock, displayIdle, advanceDisplay, refreshDisplay as refresh, readContentPages, visibleDisplayText } from './content-page-helpers.js';
import { test as base, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { AnnouncementDraftStore } from '../src/storage/announcement-drafts.js';
import { hashPassword } from '../src/auth/password.js';
const password = 'Synthetic player test password only!'; const passwordHash = await hashPassword(password);
const input = { title: 'Synthetic lab announcement', body: 'Fictional community night.\nAsk staff for details.', startsAt: null, endsAt: null };
const test = base.extend({
  demo: async ({}, use) => {
    const directory = mkdtempSync(join(tmpdir(), 'pcc-display-browser-')); const filename = join(directory, 'test.sqlite'); const server = createServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve)); const origin = `http://127.0.0.1:${server.address().port}`; let now = 1000;
    const app = createApp({ demoAuth: { username: 'synthetic-publisher', passwordHash, sessionSecret: randomBytes(32).toString('hex'), origin }, draftDatabasePath: filename, now: () => now });
    const store = new AnnouncementDraftStore({ filename, now: () => now }); const requests = [];
    server.on('request', (request, response) => { requests.push({ path: request.url, method: request.method, cookie: request.headers.cookie }); app(request, response); });
    try { await use({ origin, store, requests, setNow: (value) => { now = value; } }); }
    finally { store.close(); app.locals.closeResources(); await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }); rmSync(directory, { recursive: true, force: true }); }
  },
  baseURL: async ({ demo }, use) => { await use(demo.origin); },
  page: async ({ page }, use) => { const errors = []; page.on('pageerror', (error) => errors.push(error.message)); await freezeDisplayClock(page); await use(page); expect(errors).toEqual([]); },
});
function published(demo, data = input) { const draft = demo.store.create(data); const publication = demo.store.publish(draft.id, draft.version, 0); return { draft, publication }; }
function pair(demo) { return { first: published(demo), second: published(demo, { ...input, title: 'Second synthetic item' }) }; }
async function unavailable(page) {
  await expect(page.locator('#display-status')).toContainText('Display unavailable'); await expect(page.locator('#holding')).toBeVisible();
  await expect(page.locator('#announcement')).toBeHidden(); await expect(page.locator('#announcement-title')).toHaveText(''); await expect(page.locator('#announcement-body')).toHaveText('');
  await expect(page.locator('button, nav, input, a, [tabindex]')).toHaveCount(0);
  expect(await page.locator('#display-status').evaluate((node) => node.getBoundingClientRect().width)).toBe(1);
}
test('anonymous empty screen has only branded holding content, never private APIs/cookies/storage', async ({ page, demo, context }) => {
  demo.store.create({ ...input, body: 'Unpublished private fiction.' }); await context.addCookies([{ name: 'synthetic-cookie', value: 'not-a-session', url: demo.origin }]);
  await page.goto('/display'); await expect(page.locator('#display-status')).toHaveText('No published announcements are currently eligible.');
  await expect(page.locator('#holding')).toBeVisible(); await expect(page.locator('#announcement')).toBeHidden();
  const calls = demo.requests.filter((r) => r.path === '/api/display-feed'); expect(calls).toHaveLength(1); expect(calls[0].cookie).toBeUndefined();
  expect(demo.requests.some((r) => r.path.startsWith('/staff') || r.path.startsWith('/auth'))).toBe(false); expect(demo.requests.every((r) => r.method === 'GET')).toBe(true);
  expect((await context.cookies()).map((c) => c.name)).toEqual(['synthetic-cookie']); expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0,0]);
  expect(await page.locator('body').textContent()).not.toContain('Unpublished private fiction.'); await expect(page.locator('button, nav, a, input')).toHaveCount(0);
});
test('published content stays unchanged by private saves until deliberate republish', async ({ page, demo }) => {
  const { draft } = published(demo); await page.goto('/display'); await expect(page.locator('#announcement-title')).toHaveText(input.title);
  demo.store.update(draft.id, { ...input, title: 'Private revised title', body: 'Unreviewed private text.' }, 1); await refresh(page);
  await expect(page.locator('#announcement-body')).toHaveText(input.body); expect(await page.locator('body').textContent()).not.toContain('Unreviewed private text.');
  demo.store.publish(draft.id, 2, 1); await refresh(page); await expect(page.locator('#announcement-title')).toHaveText('Private revised title'); await expect(page.locator('#announcement-body')).toHaveText('Unreviewed private text.');
});
test('real protected editor publication and withdrawal reach an unattended anonymous viewer', async ({ page, browser, demo }) => {
  demo.setNow(Date.now()); await page.goto('/display'); await expect(page.locator('#holding')).toBeVisible();
  const context = await browser.newContext({ baseURL: demo.origin });
  try {
    const staff = await context.newPage(); await staff.goto('/auth/sign-in'); await expect(staff.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
    await staff.getByLabel('Demo username', { exact: true }).fill('synthetic-publisher'); await staff.getByLabel('Demo password', { exact: true }).fill(password);
    await staff.getByRole('button', { name: 'Sign in', exact: true }).click(); await staff.getByRole('link', { name: 'Open announcement drafts', exact: true }).click();
    await staff.getByLabel('Title', { exact: true }).fill(input.title); await staff.getByLabel('Announcement text', { exact: true }).fill(input.body);
    await staff.getByRole('button', { name: 'Save draft', exact: true }).click(); await expect(staff.getByRole('status')).toHaveText('Draft saved. Not published.');
    await refresh(page); await expect(page.locator('#holding')).toBeVisible();
    await staff.getByRole('button', { name: 'Review publication', exact: true }).click(); await expect(staff.getByLabel('I want to publish this saved version.', { exact: true })).not.toBeChecked();
    await staff.getByLabel('I want to publish this saved version.', { exact: true }).check(); await staff.getByRole('button', { name: 'Publish reviewed version', exact: true }).click(); await expect(staff.getByRole('status')).toContainText('published as a separate copy');
    await advanceDisplay(page, 10000); await expect(page.locator('#announcement-body')).toHaveText(input.body); await expect(page.locator('button, nav')).toHaveCount(0);
    staff.once('dialog', (d) => d.accept()); await staff.getByRole('button', { name: 'Withdraw published copy', exact: true }).click(); await expect(staff.getByRole('status')).toContainText('withdrawn');
    await advanceDisplay(page, 10000); await expect(page.locator('#holding')).toBeVisible(); await expect(page.locator('#announcement-body')).toHaveText('');
  } finally { await context.close(); }
});
test('deterministic first snapshot has no transport or visible diagnostic UI', async ({ page, demo }) => {
  pair(demo); await page.goto('/display'); await expect(page.locator('#announcement-title')).toHaveText(input.title);
  await expect(page.locator('button, nav, input, a, form, [tabindex]')).toHaveCount(0);
  const visible = await visibleDisplayText(page); expect(visible).not.toMatch(/Item \d+ of|Page \d+ of|rotation|Feed check|Published announcements|Refresh published|Loading signage/i);
  await expect(page.locator('#holding')).toBeHidden(); await expect(page.locator('#display-status')).toHaveAttribute('aria-live', 'polite');
});
test('poll observes withdrawal and explicit republish recovers and rotates automatically', async ({ page, demo }) => {
  const { draft } = published(demo); published(demo, { ...input, title: 'Other' }); await page.goto('/display'); await expect(page.locator('#announcement-title')).toHaveText(input.title);
  demo.store.withdraw(draft.id, 1); await advanceDisplay(page, 10000); await expect(page.locator('#announcement-title')).toHaveText('Other');
  demo.store.publish(draft.id, 1, 2); await advanceDisplay(page, 10000); await expect(page.locator('#announcement-title')).toHaveText('Other');
  await advanceDisplay(page, 29999); await expect(page.locator('#announcement-title')).toHaveText('Other');
  await advanceDisplay(page, 1); await expect(page.locator('#announcement-title')).toHaveText(input.title);
});
test('unchanged automatic poll neither rewrites text nor repeatedly announces status', async ({ page, demo }) => {
  published(demo); await page.goto('/display'); await expect(page.locator('#announcement-title')).toHaveText(input.title);
  await page.evaluate(() => { window.playerMutations = 0; const o = new window.MutationObserver(() => { window.playerMutations++; }); for (const s of ['#announcement','#display-status']) o.observe(document.querySelector(s), { childList: true, characterData: true, subtree: true }); });
  await advanceDisplay(page, 10000); expect(demo.requests.filter((r) => r.path === '/api/display-feed')).toHaveLength(2); expect(await page.evaluate(() => window.playerMutations)).toBe(0);
});
test('JavaScript-disabled display is a static branded holding screen, not buttons/errors/embedded data', async ({ browser, demo }) => {
  published(demo); const context = await browser.newContext({ javaScriptEnabled: false });
  try { const page = await context.newPage(); await page.goto(demo.origin + '/display'); await expect(page.locator('#holding')).toBeVisible(); await expect(page.locator('#announcement')).toBeHidden();
    await expect(page.locator('button, nav, a, input')).toHaveCount(0); expect(await visibleDisplayText(page)).not.toMatch(/JavaScript|unavailable|Loading/i);
    expect(await page.locator('body').textContent()).not.toContain(input.body); expect(demo.requests.some((r) => r.path === '/api/display-feed')).toBe(false);
  } finally { await context.close(); }
});
test('server eligibility remains start-inclusive/end-exclusive despite an incorrect viewer calendar', async ({ page, demo }) => {
  published(demo, { ...input, startsAt: 1100, endsAt: 1200 }); await page.goto('/display'); await expect(page.locator('#holding')).toBeVisible();
  demo.setNow(1100); await refresh(page); await expect(page.locator('#announcement-title')).toHaveText(input.title);
  demo.setNow(1200); await refresh(page); await expect(page.locator('#holding')).toBeVisible(); await expect(page.locator('#announcement-body')).toHaveText('');
});
test('malicious-looking public title/body remain literal and preserve newlines', async ({ page, demo }) => {
  const data = { ...input, title: '<img src=x onerror="window.playerXss=1">', body: '<script>window.playerXss=1</script>\nLiteral second line.' }; published(demo, data); await page.goto('/display');
  await expect(page.locator('#announcement-title')).toHaveText(data.title); await expect(page.locator('#announcement-body')).toHaveText(data.body);
  expect(await page.locator('#announcement .copy img, #announcement script, #announcement img:not(.brand-logo)').count()).toBe(0);
  await expect(page.locator('#announcement img')).toHaveCount(1);
  await expect(page.locator('#announcement-brand header > img.brand-logo')).toHaveAttribute('src', '/display-assets/panthers-logo.png');
  expect(await page.evaluate(() => window.playerXss)).toBeUndefined();
  expect(await page.locator('#announcement-body').evaluate((node) => window.getComputedStyle(node).whiteSpace)).toBe('pre-wrap');
});
for (const failure of ['503','404','malformed JSON','private fields','wrong MIME','bad later item','redirect']) {
  test(`${failure} clears all content and valid recovery resumes unattended rotation`, async ({ page, demo }) => {
    pair(demo); await page.goto('/display'); await expect(page.locator('#announcement-title')).toHaveText(input.title);
    await page.route('**/api/display-feed', (route) => {
      if (failure === 'redirect') return route.fulfill({ status: 302, headers: { location: '/staff/api/drafts' } });
      const safe = demo.store.displayFeed()[0]; const items = failure === 'private fields' ? [{ ...safe, version: 1 }] : failure === 'bad later item' ? [safe, { ...safe, id: '00000000-63ba-4a97-a6cd-a4119d4ff165', body: '' }] : [safe];
      return route.fulfill({ status: ['503','404'].includes(failure) ? Number(failure) : 200, contentType: failure === 'wrong MIME' ? 'text/html' : 'application/json', body: failure === 'malformed JSON' ? '{bad' : JSON.stringify({ items, limit: 100, serverNow: 1000 }) });
    });
    await refresh(page); await unavailable(page); expect(demo.requests.some((r) => r.path.startsWith('/staff'))).toBe(false);
    await page.unroute('**/api/display-feed'); await advanceDisplay(page, 10000); await expect(page.locator('#announcement-title')).toHaveText(input.title);
    await advanceDisplay(page, 29999); await expect(page.locator('#announcement-title')).toHaveText(input.title);
    await advanceDisplay(page, 1); await expect(page.locator('#announcement-title')).toHaveText('Second synthetic item');
  });
}
test('stalled requests time out and remove stale content with no retry button', async ({ page, demo }) => {
  published(demo); await page.goto('/display'); await expect(page.locator('#announcement-title')).toHaveText(input.title);
  let entered; const ready = new Promise((resolve) => { entered = resolve; }); await page.route('**/api/display-feed', () => entered());
  await page.evaluate(() => window.dispatchEvent(new window.Event('online'))); await ready; await page.clock.runFor(5000); await unavailable(page); await displayIdle(page);
});
test('offline clears text, reconnect automatically fetches and restarts full30second dwell', async ({ page, demo, context }) => {
  pair(demo); await page.goto('/display'); await expect(page.locator('#announcement-title')).toHaveText(input.title);
  await advanceDisplay(page, 15000); await context.setOffline(true); await unavailable(page); await context.setOffline(false);
  await expect(page.locator('#announcement-title')).toHaveText(input.title); await displayIdle(page);
  await advanceDisplay(page, 29999); await expect(page.locator('#announcement-title')).toHaveText(input.title); await advanceDisplay(page, 1); await expect(page.locator('#announcement-title')).toHaveText('Second synthetic item');
});
test('bursts of reconnect events queue one fresh request without concurrent polling', async ({ page, demo }) => {
  published(demo); await page.goto('/display'); await expect(page.locator('#announcement-title')).toHaveText(input.title);
  let count = 0; let active = 0; let peak = 0; let release; let entered;
  const ready = new Promise((resolve) => { entered = resolve; }); const gate = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/display-feed', async (route) => { count++; active++; peak = Math.max(peak, active); if (count === 1) { entered(); await gate; } await route.continue(); active--; });
  await page.evaluate(() => window.dispatchEvent(new window.Event('online'))); await ready;
  await page.evaluate(() => { window.dispatchEvent(new window.Event('online')); window.dispatchEvent(new window.Event('online')); }); expect(count).toBe(1); release();
  await displayIdle(page); await page.clock.runFor(1); await displayIdle(page); await expect.poll(() => count).toBe(2); expect(peak).toBe(1);
});
for (const [width,height] of [[1920,1080],[1366,768],[1280,720]]) {
  test(`maximum2000character text auto-pages without omission or overflow at${width}x${height}`, async ({ page, demo }) => {
    published(demo, { ...input, title: 'T'.repeat(120), body: 'W'.repeat(2000) }); await page.setViewportSize({ width,height }); await page.goto('/display');
    const chunks = await readContentPages(page, async () => { expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && document.documentElement.scrollHeight <= window.innerHeight + 1)).toBe(true); return page.locator('#announcement-body').textContent(); });
    expect(chunks.join('')).toBe('W'.repeat(2000)); await expect(page.locator('button, nav, input, a')).toHaveCount(0);
  });
}
test('30second autoplay wraps and unchanged10second polls do not starve dwell', async ({ page,demo }) => {
  pair(demo); await page.goto('/display'); await expect(page.locator('#announcement-title')).toHaveText(input.title); await advanceDisplay(page,29999); await expect(page.locator('#announcement-title')).toHaveText(input.title);
  await advanceDisplay(page,1); await expect(page.locator('#announcement-title')).toHaveText('Second synthetic item'); await advanceDisplay(page,30000); await expect(page.locator('#announcement-title')).toHaveText(input.title);
});
test('selected republish resets dwell, unrelated additions do not', async ({ page,demo }) => {
  const { first }=pair(demo); await page.goto('/display'); await expect(page.locator('#announcement-title')).toHaveText(input.title); await advanceDisplay(page,5000);
  demo.store.update(first.draft.id,{ ...input,title:'Revised public title' },1); demo.store.publish(first.draft.id,2,1); await refresh(page); await advanceDisplay(page,10000);
  published(demo,{ ...input,title:'Third' }); await refresh(page); await advanceDisplay(page,19999); await expect(page.locator('#announcement-title')).toHaveText('Revised public title'); await advanceDisplay(page,1); await expect(page.locator('#announcement-title')).toHaveText('Second synthetic item');
});
test('reduced motion uses instant cuts and never creates a Resume dependency', async ({ page,demo }) => {
  pair(demo); await page.emulateMedia({ reducedMotion:'reduce' }); await page.goto('/display'); await expect(page.locator('#announcement-title')).toHaveText(input.title);
  await advanceDisplay(page,30000); await expect(page.locator('#announcement-title')).toHaveText('Second synthetic item'); await page.emulateMedia({ reducedMotion:'no-preference' }); await page.emulateMedia({ reducedMotion:'reduce' });
  await advanceDisplay(page,30000); await expect(page.locator('#announcement-title')).toHaveText(input.title); expect(await page.locator('#announcement').evaluate((n)=>window.getComputedStyle(n).animationName)).toBe('none'); await expect(page.locator('button')).toHaveCount(0);
});
test('visible return obtains fresh eligibility then automatically resumes instead of showing withdrawn content', async ({ page,demo }) => {
  const { first }=pair(demo); await page.goto('/display'); await expect(page.locator('#announcement-title')).toHaveText(input.title);
  await page.evaluate(()=>{ Object.defineProperty(document,'hidden',{configurable:true,value:true}); document.dispatchEvent(new window.Event('visibilitychange')); });
  await advanceDisplay(page,60000); await expect(page.locator('#announcement-title')).toHaveText(input.title);
  demo.store.withdraw(first.draft.id,1);
  await page.evaluate(()=>{ Object.defineProperty(document,'hidden',{configurable:true,value:false}); document.dispatchEvent(new window.Event('visibilitychange')); });
  await expect(page.locator('#announcement-title')).toHaveText('Second synthetic item');
  published(demo,{...input,title:'Third'}); await refresh(page); await advanceDisplay(page,30000); await expect(page.locator('#announcement-title')).toHaveText('Third');
});
test('a hidden-era response and resize cannot flash withdrawn content before a fresh visible feed', async ({ page,demo }) => {
  const { first } = pair(demo); await page.goto('/display'); await expect(page.locator('#announcement-title')).toHaveText(input.title);
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new window.Event('visibilitychange'));});
  let captured; let release; let count=0; const ready=new Promise((resolve)=>{captured=resolve;}); const gate=new Promise((resolve)=>{release=resolve;});
  await page.route('**/api/display-feed',async(route)=>{count++;if(count===1){const response=await route.fetch();captured();await gate;await route.fulfill({response});}else await route.continue();});
  await page.evaluate(()=>window.dispatchEvent(new window.Event('online'))); await ready;
  demo.store.withdraw(first.draft.id,1);
  await page.evaluate(()=>{window.visibleTitles=[];new window.MutationObserver(()=>{window.visibleTitles.push(document.querySelector('#announcement-title').textContent);}).observe(document.querySelector('#announcement-title'),{childList:true,subtree:true,characterData:true});Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new window.Event('visibilitychange'));});
  await expect(page.locator('#holding')).toBeVisible(); await page.setViewportSize({width:1366,height:768}); await expect(page.locator('#announcement-title')).toHaveText('');
  release(); await displayIdle(page); await page.clock.runFor(1); await displayIdle(page); await expect(page.locator('#announcement-title')).toHaveText('Second synthetic item');
  expect(await page.evaluate(()=>window.visibleTitles)).not.toContain(input.title);
});
test('unsupported small layout shows only branded holding then automatically recovers when resized', async ({ page,demo }) => {
  pair(demo); await page.setViewportSize({width:360,height:800}); await page.goto('/display'); await expect(page.locator('#holding')).toBeVisible(); await expect(page.locator('#announcement-body')).toHaveText('');
  expect(await visibleDisplayText(page)).not.toMatch(/layout|viewport|scroll|rotation|supported|Item \d+|Page \d+/i); await expect(page.locator('button,a,nav')).toHaveCount(0);
  await page.setViewportSize({width:1280,height:720}); await expect(page.locator('#announcement-title')).toHaveText(input.title); await advanceDisplay(page,30000); await expect(page.locator('#announcement-title')).toHaveText('Second synthetic item');
});
