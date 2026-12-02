import { readContentPages } from './content-page-helpers.js';
import { test as base, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { AnnouncementDraftStore } from '../src/storage/announcement-drafts.js';
import { hashPassword } from '../src/auth/password.js';

const password = 'Synthetic player test password only!';
const passwordHash = await hashPassword(password);
const input = { title: 'Synthetic lab announcement', body: 'Fictional community night.\nAsk staff for details.', startsAt: null, endsAt: null };
const test = base.extend({
  demo: async ({}, use) => {
    const directory = mkdtempSync(join(tmpdir(), 'pcc-display-browser-'));
    const filename = join(directory, 'test.sqlite');
    const server = createServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    let now = 1000;
    const configuration = { username: 'synthetic-publisher', passwordHash, sessionSecret: randomBytes(32).toString('hex'), origin };
    const app = createApp({ demoAuth: configuration, draftDatabasePath: filename, now: () => now });
    // Direct fixture seeding is confined to this disposable private database; no production bypass route.
    const store = new AnnouncementDraftStore({ filename, now: () => now });
    const requests = [];
    server.on('request', (request, response) => {
      requests.push({ path: request.url, method: request.method, cookie: request.headers.cookie });
      app(request, response);
    });
    try { await use({ origin, store, requests, setNow: (value) => { now = value; } }); }
    finally {
      store.close(); app.locals.closeResources();
      await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
      rmSync(directory, { recursive: true, force: true });
    }
  },
  baseURL: async ({ demo }, use) => { await use(demo.origin); },
  page: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await use(page);
    expect(errors).toEqual([]);
  },
});
function published(demo, data = input) {
  const draft = demo.store.create(data);
  const publication = demo.store.publish(draft.id, draft.version, 0);
  return { draft, publication };
}
async function refresh(page) { await page.getByRole('button', { name: 'Refresh published content' }).click(); }
async function unavailable(page) {
  await expect(page.getByRole('status')).toContainText('Display unavailable');
  await expect(page.locator('#announcement')).toBeHidden();
  await expect(page.locator('#announcement-title')).toHaveText('');
  await expect(page.locator('#announcement-body')).toHaveText('');
}

test('anonymous empty screen never loads private drafts, staff APIs, sessions or browser storage', async ({ page, demo, context }) => {
  demo.store.create({ ...input, body: 'Unpublished private fiction.' });
  await context.addCookies([{ name: 'synthetic-cookie', value: 'not-a-session', url: demo.origin }]);
  await page.goto('/display');
  await expect(page.getByRole('status')).toHaveText('No published announcements are currently eligible.');
  await expect(page.locator('#announcement')).toBeHidden();
  const calls = demo.requests.filter((r) => r.path === '/api/display-feed');
  expect(calls).toHaveLength(1);
  expect(calls[0].cookie).toBeUndefined();
  expect(demo.requests.some((r) => r.path.startsWith('/staff') || r.path.startsWith('/auth'))).toBe(false);
  expect(demo.requests.every((r) => r.method === 'GET')).toBe(true);
  expect((await context.cookies()).map((c) => c.name)).toEqual(['synthetic-cookie']);
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
  expect(await page.locator('body').textContent()).not.toContain('Unpublished private fiction.');
});

test('actual published snapshot remains unchanged after draft edits until explicit republish', async ({ page, demo }) => {
  const { draft } = published(demo);
  await page.goto('/display');
  await expect(page.locator('#announcement-title')).toHaveText(input.title);
  demo.store.update(draft.id, { ...input, title: 'Private revised title', body: 'Unreviewed private text.' }, 1);
  await refresh(page);
  await expect(page.getByRole('button', { name: 'Refresh published content' })).toBeEnabled();
  await expect(page.locator('#announcement-body')).toHaveText(input.body);
  expect(await page.locator('body').textContent()).not.toContain('Unreviewed private text.');
  demo.store.publish(draft.id, 2, 1);
  await refresh(page);
  await expect(page.locator('#announcement-title')).toHaveText('Private revised title');
  await expect(page.locator('#announcement-body')).toHaveText('Unreviewed private text.');
});

test('real staff create/review/publish/withdraw reaches an anonymous screen without restarting the app', async ({ page, browser, demo }) => {
  demo.setNow(Date.now()); // Real browser cookies need a non-expired synthetic session clock.
  await page.goto('/display');
  await expect(page.getByRole('status')).toContainText('No published announcements');
  const staffContext = await browser.newContext({ baseURL: demo.origin });
  try {
    const staff = await staffContext.newPage();
    await staff.goto('/auth/sign-in');
    await expect(staff.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
    await staff.getByLabel('Demo username', { exact: true }).fill('synthetic-publisher');
    await staff.getByLabel('Demo password', { exact: true }).fill(password);
    await staff.getByRole('button', { name: 'Sign in', exact: true }).click();
    await staff.getByRole('link', { name: 'Open announcement drafts', exact: true }).click();
    await staff.getByLabel('Title', { exact: true }).fill(input.title);
    await staff.getByLabel('Announcement text', { exact: true }).fill(input.body);
    await staff.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(staff.getByRole('status')).toHaveText('Draft saved. Not published.');
    await refresh(page);
    await expect(page.getByRole('button', { name: 'Refresh published content' })).toBeEnabled();
    await expect(page.getByRole('status')).toContainText('No published announcements');
    await staff.getByRole('button', { name: 'Review publication', exact: true }).click();
    await staff.getByLabel('I want to publish this saved version.', { exact: true }).check();
    await staff.getByRole('button', { name: 'Publish reviewed version', exact: true }).click();
    await expect(staff.getByRole('status')).toContainText('published as a separate copy');
    await refresh(page);
    await expect(page.locator('#announcement-body')).toHaveText(input.body);
    staff.once('dialog', (dialog) => dialog.accept());
    await staff.getByRole('button', { name: 'Withdraw published copy', exact: true }).click();
    await expect(staff.getByRole('status')).toContainText('withdrawn');
    await refresh(page);
    await expect(page.getByRole('status')).toContainText('No published announcements');
    await expect(page.locator('#announcement-body')).toHaveText('');
  } finally { await staffContext.close(); }
});

test('initial selection follows deterministic feed order and exposes rotation controls', async ({ page, demo }) => {
  published(demo);
  published(demo, { ...input, title: 'Second synthetic item' });
  await page.goto('/display');
  await expect(page.getByRole('status')).toHaveText('Item 1 of 2. Page 1 of 1. Automatic rotation enabled.');
  await expect(page.locator('#announcement-title')).toHaveText(input.title);
  await expect(page.getByRole('button', { name: 'Pause rotation', exact: true })).toBeEnabled();
});

test('automatic poll observes withdrawal and a later explicit republish recovers without page restart', async ({ page, demo }) => {
  const { draft } = published(demo);
  await page.clock.install();
  await page.goto('/display');
  await expect(page.locator('#announcement-title')).toHaveText(input.title);
  await expect(page.getByRole('button', { name: 'Refresh published content' })).toBeEnabled();
  demo.store.withdraw(draft.id, 1);
  await page.clock.runFor(10000);
  await expect(page.getByRole('status')).toHaveText('No published announcements are currently eligible.');
  await expect(page.locator('#announcement-title')).toHaveText('');
  demo.store.publish(draft.id, 1, 2);
  await refresh(page);
  await expect(page.locator('#announcement-title')).toHaveText(input.title);
});

test('unchanged automatic refresh does not rewrite content or repeatedly announce live status', async ({ page, demo }) => {
  published(demo);
  await page.clock.install();
  await page.goto('/display');
  await expect(page.locator('#announcement-title')).toHaveText(input.title);
  await expect(page.getByRole('button', { name: 'Refresh published content' })).toBeEnabled();
  await page.evaluate(() => {
    window.playerMutations = 0;
    const observer = new window.MutationObserver(() => { window.playerMutations += 1; });
    for (const selector of ['#announcement', '#display-status']) {
      observer.observe(document.querySelector(selector), { childList: true, characterData: true, subtree: true });
    }
  });
  await page.clock.runFor(10000);
  await expect.poll(() => demo.requests.filter((r) => r.path === '/api/display-feed').length).toBe(2);
  await expect(page.getByRole('button', { name: 'Refresh published content' })).toBeEnabled();
  expect(await page.evaluate(() => window.playerMutations)).toBe(0);
});

test('JavaScript-disabled page gives an explicit explanation and contains no embedded snapshot data', async ({ browser, demo }) => {
  published(demo);
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto(demo.origin + '/display');
    await expect(page.locator('noscript p')).toBeVisible();
    await expect(page.locator('noscript p')).toHaveText('JavaScript is required to load published announcements. No content is cached here.');
    await expect(page.getByRole('button', { name: 'Refresh published content' })).toBeDisabled();
    await expect(page.locator('#announcement')).toBeHidden();
    expect(await page.locator('body').textContent()).not.toContain(input.body);
    expect(demo.requests.some((r) => r.path === '/api/display-feed')).toBe(false);
  } finally { await context.close(); }
});

test('server clock, not skewed display clock, controls start-inclusive and end-exclusive content', async ({ page, demo }) => {
  published(demo, { ...input, startsAt: 1100, endsAt: 1200 });
  await page.clock.install({ time: new Date('2040-01-01T00:00:00Z') });
  await page.goto('/display');
  await expect(page.getByRole('status')).toContainText('No published announcements');
  demo.setNow(1100); await refresh(page);
  await expect(page.locator('#announcement-title')).toHaveText(input.title);
  demo.setNow(1200); await refresh(page);
  await expect(page.getByRole('status')).toContainText('No published announcements');
  await expect(page.locator('#announcement-title')).toHaveText('');
});

test('HTML-like saved title/body render literally with preserved newlines and no executable nodes', async ({ page, demo }) => {
  const data = { ...input, title: '<img src=x onerror="window.playerXss=1">', body: '<script>window.playerXss=1</script>\nLiteral second line.' };
  published(demo, data);
  await page.goto('/display');
  await expect(page.locator('#announcement-title')).toHaveText(data.title);
  await expect(page.locator('#announcement-body')).toHaveText(data.body);
  expect(await page.locator('#announcement img, #announcement script').count()).toBe(0);
  expect(await page.evaluate(() => window.playerXss)).toBeUndefined();
  expect(await page.locator('#announcement-body').evaluate((node) => window.getComputedStyle(node).whiteSpace)).toBe('pre-wrap');
});

for (const failure of ['503', '404', 'malformed JSON', 'private fields', 'wrong MIME', 'bad later item', 'redirect']) {
  test(`${failure} clears previously displayed content without fallback; recovery uses only fresh feed`, async ({ page, demo }) => {
    published(demo);
    await page.goto('/display');
    await expect(page.locator('#announcement-title')).toHaveText(input.title);
    await page.route('**/api/display-feed', (route) => {
      if (failure === 'redirect') return route.fulfill({ status: 302, headers: { location: '/staff/api/drafts' } });
      const safe = demo.store.displayFeed()[0];
      const payload = failure === 'private fields' ? { ...safe, version: 1 }
        : failure === 'bad later item' ? [safe, { ...safe, id: '00000000-63ba-4a97-a6cd-a4119d4ff165', body: '' }] : [safe];
      return route.fulfill({ status: ['503', '404'].includes(failure) ? Number(failure) : 200,
        contentType: failure === 'wrong MIME' ? 'text/html' : 'application/json',
        body: failure === 'malformed JSON' ? '{bad' : JSON.stringify({ items: Array.isArray(payload) ? payload : [payload], limit: 100, serverNow: 1000 }) });
    });
    await refresh(page); await unavailable(page);
    expect(demo.requests.some((r) => r.path.startsWith('/staff'))).toBe(false);
    await page.unroute('**/api/display-feed');
    await refresh(page);
    await expect(page.locator('#announcement-title')).toHaveText(input.title);
  });
}

test('a stalled refresh times out and hides the old copy instead of leaving stale content indefinitely', async ({ page, demo }) => {
  published(demo);
  await page.clock.install();
  await page.goto('/display');
  await expect(page.locator('#announcement-title')).toHaveText(input.title);
  let intercepted;
  const requested = new Promise((resolve) => { intercepted = resolve; });
  await page.route('**/api/display-feed', () => { intercepted(); });
  await refresh(page); await requested;
  await page.clock.runFor(5000);
  await unavailable(page);
  await expect(page.getByRole('button', { name: 'Refresh published content' })).toBeEnabled();
});

test('offline detection clears text; a successful fresh request can restore it', async ({ page, demo, context }) => {
  published(demo);
  await page.goto('/display');
  await expect(page.locator('#announcement-title')).toHaveText(input.title);
  await context.setOffline(true);
  await unavailable(page);
  await context.setOffline(false);
  await expect(page.locator('#announcement-title')).toHaveText(input.title);
});

test('duplicate refresh clicks do not start overlapping requests', async ({ page, demo }) => {
  published(demo);
  await page.goto('/display');
  await expect(page.locator('#announcement-title')).toHaveText(input.title);
  let count = 0;
  let release;
  let entered;
  const ready = new Promise((resolve) => { entered = resolve; });
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/display-feed', async (route) => { count += 1; entered(); await gate; await route.continue(); });
  await refresh(page); await ready;
  await expect(page.getByRole('button', { name: 'Refresh published content' })).toBeDisabled();
  await page.locator('#refresh').evaluate((node) => { node.dispatchEvent(new window.Event('click')); node.dispatchEvent(new window.Event('click')); });
  expect(count).toBe(1);
  release();
  await expect(page.getByRole('button', { name: 'Refresh published content' })).toBeEnabled();
});

for (const [width, height] of [[1920, 1080], [1366, 768], [1280, 720], [360, 800]]) {
  test(`maximum text is preserved across pages or reading flow at ${width}x${height}, without horizontal clipping`, async ({ page, demo }) => {
    published(demo, { ...input, title: 'T'.repeat(120), body: 'W'.repeat(2000) });
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/display');
    await expect(page.locator('#announcement')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(await page.locator('#announcement-body').evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Resume rotation', exact: true })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: await page.locator('#previous-page').isVisible() ? 'Previous content page' : 'Refresh published content', exact: true })).toBeFocused();
    const chunks = await readContentPages(page, async () => {
      expect(await page.locator('#announcement-body').evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
      return page.locator('#announcement-body').textContent();
    });
    expect(chunks.join('')).toBe('W'.repeat(2000));
    expect(await page.locator('#announcement').evaluate((node) => window.getComputedStyle(node).animationName)).toBe('none');
  });
}

async function frozenClock(page) {
  await page.clock.install({ time: new Date('2030-01-01T00:00:00Z') });
  await page.clock.pauseAt(new Date('2030-01-01T00:00:01Z'));
}
async function advanceRotation(page, ms) {
  while (ms > 0) {
    const step = Math.min(ms, 5000);
    await page.clock.runFor(step);
    await expect(page.getByRole('button', { name: 'Refresh published content' })).toBeEnabled();
    ms -= step;
  }
}
function pair(demo) {
  const first = published(demo);
  const second = published(demo, { ...input, title: 'Second synthetic item' });
  return { first, second };
}

test('30-second autoplay wraps and unchanged 10-second polls cannot starve its dwell', async ({ page, demo }) => {
  pair(demo);
  await frozenClock(page); await page.goto('/display');
  await expect(page.locator('#announcement-title')).toHaveText(input.title);
  await advanceRotation(page, 29999);
  await expect(page.locator('#announcement-title')).toHaveText(input.title);
  await advanceRotation(page, 1);
  await expect(page.locator('#announcement-title')).toHaveText('Second synthetic item');
  await advanceRotation(page, 30000);
  await expect(page.locator('#announcement-title')).toHaveText(input.title);
});

test('pause/resume and manual forward/back wrap are keyboard operable with a fresh resume dwell', async ({ page, demo }) => {
  pair(demo);
  await frozenClock(page); await page.goto('/display');
  await expect(page.locator('#announcement-title')).toHaveText(input.title);
  const pauseButton = page.getByRole('button', { name: 'Pause rotation', exact: true });
  await pauseButton.focus(); await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Resume rotation', exact: true })).toBeEnabled();
  await expect(page.getByRole('status')).toContainText('Rotation paused.');
  await advanceRotation(page, 20000);
  await expect(page.locator('#announcement-title')).toHaveText(input.title);
  await page.getByRole('button', { name: 'Previous announcement', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#announcement-title')).toHaveText('Second synthetic item');
  await page.getByRole('button', { name: 'Next announcement', exact: true }).click();
  await expect(page.locator('#announcement-title')).toHaveText(input.title);
  await page.getByRole('button', { name: 'Resume rotation', exact: true }).click();
  await advanceRotation(page, 29999);
  await expect(page.locator('#announcement-title')).toHaveText(input.title);
  await advanceRotation(page, 1);
  await expect(page.locator('#announcement-title')).toHaveText('Second synthetic item');
  await page.getByRole('button', { name: 'Next announcement', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Rotation paused.');
});

test('withdrawn selection is removed even while paused and remaining selection survives other removals', async ({ page, demo }) => {
  const { first, second } = pair(demo);
  published(demo, { ...input, title: 'Third synthetic item' });
  await page.goto('/display');
  await page.getByRole('button', { name: 'Next announcement', exact: true }).click();
  await expect(page.locator('#announcement-title')).toHaveText('Second synthetic item');
  demo.store.withdraw(first.draft.id, 1); await refresh(page);
  await expect(page.getByRole('status')).toHaveText('Item 1 of 2. Page 1 of 1. Rotation paused.');
  await expect(page.locator('#announcement-title')).toHaveText('Second synthetic item');
  demo.store.withdraw(second.draft.id, 1); await refresh(page);
  await expect(page.locator('#announcement-title')).toHaveText('Third synthetic item');
  await expect(page.getByRole('button', { name: 'Next announcement', exact: true })).toBeDisabled();
  await expect(page.getByRole('status')).toContainText('Rotation paused.');
});

test('republishing selected content restarts its dwell but an unrelated added item does not reset it', async ({ page, demo }) => {
  const { first } = pair(demo);
  await frozenClock(page); await page.goto('/display');
  await expect(page.locator('#announcement-title')).toHaveText(input.title);
  await advanceRotation(page, 5000);
  demo.store.update(first.draft.id, { ...input, title: 'Revised published title' }, 1);
  demo.store.publish(first.draft.id, 2, 1); await refresh(page);
  await expect(page.locator('#announcement-title')).toHaveText('Revised published title');
  await advanceRotation(page, 10000);
  published(demo, { ...input, title: 'Third synthetic item' }); await refresh(page);
  await expect(page.getByRole('button', { name: 'Refresh published content' })).toBeEnabled();
  await advanceRotation(page, 19999);
  await expect(page.locator('#announcement-title')).toHaveText('Revised published title');
  await advanceRotation(page, 1);
  await expect(page.locator('#announcement-title')).toHaveText('Second synthetic item');
});

test('reduced-motion starts paused, manual navigation still works and explicit resume permits instant cuts', async ({ page, demo }) => {
  pair(demo); await page.emulateMedia({ reducedMotion: 'reduce' });
  await frozenClock(page); await page.goto('/display');
  await expect(page.getByRole('button', { name: 'Resume rotation', exact: true })).toBeEnabled();
  await advanceRotation(page, 20000);
  await expect(page.locator('#announcement-title')).toHaveText(input.title);
  await page.getByRole('button', { name: 'Next announcement', exact: true }).click();
  await expect(page.locator('#announcement-title')).toHaveText('Second synthetic item');
  await page.getByRole('button', { name: 'Resume rotation', exact: true }).click();
  await advanceRotation(page, 30000);
  await expect(page.locator('#announcement-title')).toHaveText(input.title);
  expect(await page.locator('#announcement').evaluate((node) => window.getComputedStyle(node).animationName)).toBe('none');
});

test('visibility and changing motion preference pause without automatic resume', async ({ page, demo }) => {
  pair(demo); await frozenClock(page); await page.goto('/display');
  await expect(page.locator('#announcement-title')).toHaveText(input.title);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new window.Event('visibilitychange'));
  });
  await expect(page.getByRole('button', { name: 'Resume rotation', exact: true })).toBeEnabled();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new window.Event('visibilitychange'));
  });
  await advanceRotation(page, 15000);
  await expect(page.locator('#announcement-title')).toHaveText(input.title);
  await page.getByRole('button', { name: 'Resume rotation', exact: true }).click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.getByRole('button', { name: 'Resume rotation', exact: true })).toBeEnabled();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await advanceRotation(page, 15000);
  await expect(page.locator('#announcement-title')).toHaveText(input.title);
});

test('failed feed erases the whole navigation cache and recovery stays paused until explicit resume', async ({ page, demo }) => {
  pair(demo); await frozenClock(page); await page.goto('/display');
  await expect(page.locator('#announcement-title')).toHaveText(input.title);
  await page.route('**/api/display-feed', (route) => route.fulfill({ status: 503, body: 'Unavailable' }));
  await refresh(page); await unavailable(page);
  for (const name of ['Previous announcement', 'Next announcement', 'Resume rotation']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeDisabled();
  }
  await page.locator('#next').evaluate((node) => node.dispatchEvent(new window.Event('click')));
  await expect(page.locator('#announcement-body')).toHaveText('');
  await page.unroute('**/api/display-feed'); await refresh(page);
  await expect(page.locator('#announcement-title')).toHaveText(input.title);
  await expect(page.getByRole('button', { name: 'Resume rotation', exact: true })).toBeEnabled();
  await advanceRotation(page, 20000);
  await expect(page.locator('#announcement-title')).toHaveText(input.title);
});
