import { test as base, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { AnnouncementDraftStore } from '../src/storage/announcement-drafts.js';
import { hashPassword } from '../src/auth/password.js';
import { freezeDisplayClock, displayIdle, advanceDisplay, refreshDisplay, visibleDisplayText } from './content-page-helpers.js';
const START = 1800000000000;
const passwordHash = await hashPassword('Synthetic bounded expiry regression fixture only!');
const test = base.extend({
  fixture: async ({}, use) => {
    const dir = mkdtempSync(join(process.env.PI_SCRATCHPAD_DIR ?? tmpdir(), 'expiry-fix-fixture-'));
    const filename = join(dir, 'synthetic.sqlite'); const server = createServer(); let now = START;
    let app, store; const requests = [];
    try {
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const origin = `http://127.0.0.1:${server.address().port}`;
      app = createApp({ demoAuth: { username: 'synthetic-expiry', passwordHash,
        sessionSecret: randomBytes(32).toString('hex'), origin }, draftDatabasePath: filename, now: () => now });
      store = new AnnouncementDraftStore({ filename, now: () => now });
      server.on('request', (request, response) => { requests.push({ path: request.url, method: request.method, cookie: request.headers.cookie }); app(request, response); });
      await use({ store, origin, requests, now: () => now, advance: (ms) => { now += ms; }, setNow: (value) => { now = value; } });
    } finally {
      store?.close(); app?.locals.closeResources();
      await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
      rmSync(dir, { recursive: true, force: true });
    }
  },
  page: async ({ page, fixture: f }, use) => {
    const errors = [], external = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => { if (!r.url().startsWith(f.origin + '/')) external.push(r.url()); });
    await freezeDisplayClock(page); await use(page);
    expect(errors).toEqual([]); expect(external).toEqual([]);
    expect(f.requests.every((r) => r.method === 'GET' && !r.cookie && !/^\/(auth|staff)/.test(r.path))).toBe(true);
  },
});
const kinds = ['announcement', 'hours', 'rules', 'countdown', 'rankings', 'signup', 'news-placeholder', 'photo-placeholder'];
function input(kind = 'announcement', now = START) {
  const value = { title: `Fictional expiring ${kind}`, body: 'Synthetic schedule regression only.', startsAt: null, endsAt: now + 1000 };
  if (kind === 'announcement') return value;
  if (kind === 'countdown') return { ...value, contentType: kind, targetAt: now + 600000 };
  const data = { hours: { rows: [{ label: 'Fictional day', hours: 'Sample hours' }] }, rules: { rules: ['Fictional guidance.'] },
    rankings: { rows: [{ team: 'Fictional team', points: 0 }] }, signup: { steps: ['Fictional information.'] },
    'news-placeholder': { headlines: ['Fictional headline.'] }, 'photo-placeholder': {} };
  return { ...value, contentType: kind, contentData: data[kind] };
}
function seed(f, data = input()) {
  const d = f.store.create(data); const p = f.store.publish(d.id, 1, 0, 4); return { draft: d, publicId: p.publicId };
}
const feeds = (f) => f.requests.filter((r) => r.path === '/api/display-feed');
async function neutral(page) {
  await expect(page.locator('#holding')).toBeVisible(); await expect(page.locator('#announcement')).toBeHidden();
  for (const s of ['#announcement-title', '#announcement-body', '#display-information', '#countdown', '#countdown-target']) await expect(page.locator(s)).toHaveText('');
  await expect(page.locator('.photo-art,.photo-caption,.information-heading')).toHaveCount(0);
  await expect(page.locator('body')).not.toHaveClass(/rally-/); await expect(page.locator('body > header')).toHaveCount(1);
  await expect(page.locator('button,nav,a,input,form,[tabindex]')).toHaveCount(0);
  expect(await visibleDisplayText(page)).not.toMatch(/Item \d+|Page \d+|expired|clock|Display unavailable/i);
}
async function open(page, f, value = input()) {
  const saved = seed(f, value); await page.goto(f.origin + '/display');
  await expect(page.locator('#announcement-title')).toHaveText(value.title); await displayIdle(page);
  expect(feeds(f)).toHaveLength(1); return saved;
}
async function watch(page) {
  return page.evaluate(() => {
    window.expiryPaints = []; const origin = window.performance.now();
    new window.MutationObserver(() => window.expiryPaints.push({ at: window.performance.now() - origin,
      title: document.querySelector('#announcement-title').textContent,
      body: document.querySelector('#announcement-body').textContent,
      information: document.querySelector('#display-information').textContent,
      timer: document.querySelector('#countdown').textContent,
      art: !!document.querySelector('.photo-art') })).observe(document.querySelector('#announcement'), { childList: true, subtree: true, characterData: true });
    return origin;
  });
}
for (const kind of kinds) {
  test(`${kind} clears all known-ended content between polls and cannot revive on resize`, async ({ page, fixture: f }) => {
    const value = input(kind); await open(page, f, value); const before = JSON.stringify(f.store.displayFeed()); await watch(page);
    await advanceDisplay(page, 999, f.advance); await expect(page.locator('#announcement-title')).toHaveText(value.title);
    await advanceDisplay(page, 2001, f.advance); await neutral(page);
    expect(feeds(f)).toHaveLength(1); expect(f.store.displayFeed()).toEqual([]);
    await page.setViewportSize({ width: 1366, height: 600 }); await neutral(page);
    const states = await page.evaluate(() => window.expiryPaints.filter((p) => p.at >= 2000));
    expect(states.every((p) => !p.title && !p.body && !p.information && !p.timer && !p.art)).toBe(true);
    expect(before).toContain(value.title); await advanceDisplay(page, 7000, f.advance); await neutral(page); expect(feeds(f)).toHaveLength(2);
  });
}
test('completed countdown still expires independently of its stopped target tick', async ({ page, fixture: f }) => {
  const value = { ...input('countdown'), targetAt: START - 1 }; await open(page, f, value);
  await expect(page.getByRole('timer')).toHaveText('Countdown complete'); await advanceDisplay(page, 2000, f.advance); await neutral(page); expect(feeds(f)).toHaveLength(1);
});
test('multi-page expiry preempts the page but gives its eligible successor a full30second dwell', async ({ page, fixture: f }) => {
  const value = { ...input(), body: 'Fictional complete sentence. '.repeat(65).trim() }; seed(f, value);
  seed(f, { ...input(), title: 'Fictional eligible second', endsAt: null }); seed(f, { ...input(), title: 'Fictional eligible third', endsAt: null });
  await page.setViewportSize({ width: 1366, height: 600 }); await page.goto(f.origin + '/display'); await expect(page.locator('#announcement-title')).toHaveText(value.title);
  expect(Number((await page.locator('#display-status').textContent()).match(/of (\d+)\. Automatic/)[1])).toBeGreaterThan(1);
  await advanceDisplay(page, 1000, f.advance); await expect(page.locator('#announcement-title')).toHaveText('Fictional eligible second');
  await advanceDisplay(page, 29999, f.advance); await expect(page.locator('#announcement-title')).toHaveText('Fictional eligible second');
  await advanceDisplay(page, 1, f.advance); await expect(page.locator('#announcement-title')).toHaveText('Fictional eligible third');
});
test('expired cached successor is never painted during a delayed poll at the rotation boundary', async ({ page, fixture: f }) => {
  seed(f, { ...input(), title: 'Fictional unbounded first', endsAt: null });
  const old = { ...input(), title: 'EXPIRED cached successor', endsAt: START + 29000 }; seed(f, old);
  seed(f, { ...input(), title: 'Fictional eligible third', endsAt: null });
  await page.goto(f.origin + '/display'); await expect(page.locator('#announcement-title')).toHaveText('Fictional unbounded first'); await watch(page);
  await advanceDisplay(page, 20000, f.advance);
  let release, ready; const gate = new Promise((resolve) => { release = resolve; }); const captured = new Promise((resolve) => { ready = resolve; });
  await page.route('**/api/display-feed', async (route) => { const response = await route.fetch(); ready(); await gate; await route.fulfill({ response }); });
  try {
    f.advance(10000); await page.clock.runFor(10000); await captured;
    await expect(page.locator('#announcement-title')).toHaveText('Fictional eligible third');
    f.advance(2000); await page.clock.runFor(2000); await expect(page.locator('#announcement-title')).toHaveText('Fictional eligible third');
    expect((await page.evaluate(() => window.expiryPaints)).every((p) => p.title !== 'EXPIRED cached successor')).toBe(true);
  } finally { release(); }
  await displayIdle(page); await expect(page.locator('#announcement-title')).toHaveText('Fictional eligible third');
});
test('initial delayed response cannot paint a short window whose uncertainty includes its end', async ({ page, fixture: f }) => {
  seed(f); let release, ready; const gate = new Promise((resolve) => { release = resolve; }); const captured = new Promise((resolve) => { ready = resolve; });
  await page.route('**/api/display-feed', async (route) => { const response = await route.fetch(); ready(); await gate; await route.fulfill({ response }); });
  await page.goto(f.origin + '/display'); await captured; await watch(page);
  try { f.advance(3000); await page.clock.runFor(3000); await neutral(page); } finally { release(); }
  await displayIdle(page); await neutral(page);
  expect((await page.evaluate(() => window.expiryPaints)).every((p) => !p.title && !p.body && !p.art)).toBe(true);
});
test('late old response cannot reanchor backward and transiently resurrect locally expired copy', async ({ page, fixture: f }) => {
  await open(page, f); await watch(page); await advanceDisplay(page, 500, f.advance);
  let release, ready; const gate = new Promise((resolve) => { release = resolve; }); const captured = new Promise((resolve) => { ready = resolve; });
  await page.route('**/api/display-feed', async (route) => { const response = await route.fetch(); ready(); await gate; await route.fulfill({ response }); });
  await page.evaluate(() => window.dispatchEvent(new window.Event('online'))); await captured;
  try { f.advance(2500); await page.clock.runFor(2500); await neutral(page); } finally { release(); }
  await displayIdle(page); await neutral(page); await page.setViewportSize({ width: 1366, height: 768 }); await neutral(page);
  expect((await page.evaluate(() => window.expiryPaints.filter((p) => p.at >= 2000))).every((p) => !p.title && !p.body && !p.information && !p.timer && !p.art)).toBe(true);
});
test('resize reevaluates expiry between watcher ticks before fitting or painting', async ({ page, fixture: f }) => {
  const value = { ...input('photo-placeholder'), endsAt: START + 1500 }; await open(page, f, value);
  await advanceDisplay(page, 1600, f.advance); expect(f.store.displayFeed()).toEqual([]);
  // Last eligibility tick was1000ms; next is2000ms. Explicit repaint must not wait for it.
  await expect(page.locator('#announcement-title')).toHaveText(value.title);
  await page.setViewportSize({ width: 1366, height: 600 }); await neutral(page); expect(feeds(f)).toHaveLength(1);
});
for (const failure of [false, true]) {
  test(`older zero-delay response cannot reset expiry bounds${failure ? ' after a failed feed' : ''}`, async ({ page, fixture: f }) => {
    await open(page, f); const stale = f.store.displayEnvelope(); await watch(page);
    await advanceDisplay(page, 2000, f.advance); await neutral(page);
    if (failure) {
      await page.route('**/api/display-feed', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
      await refreshDisplay(page); await neutral(page); await page.unroute('**/api/display-feed');
    }
    await page.route('**/api/display-feed', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(stale) }));
    await refreshDisplay(page); await neutral(page);
    expect((await page.evaluate(() => window.expiryPaints.filter((p) => p.at >= 2000))).every((p) => !p.title && !p.body && !p.art)).toBe(true);
  });
}
test('same public ID may legitimately return after explicitly reviewed republish extends its schedule', async ({ page, fixture: f }) => {
  const { draft, publicId } = await open(page, f); await advanceDisplay(page, 2000, f.advance); await neutral(page);
  f.store.update(draft.id, { ...input(), title: 'Fictional reviewed extension', endsAt: START + 60000 }, 1); f.store.publish(draft.id, 2, 1, 4);
  await refreshDisplay(page); await expect(page.locator('#announcement-title')).toHaveText('Fictional reviewed extension'); expect(f.store.displayFeed()[0].id).toBe(publicId);
});
for (const now of [0, -10000]) {
  test(`known ends with server epoch ${now} expire despite an unrelated browser wall calendar`, async ({ page, fixture: f }) => {
    f.setNow(now); await open(page, f, { ...input(), startsAt: now, endsAt: now + 1000 });
    expect(await page.evaluate(() => Date.now())).not.toBe(now); await advanceDisplay(page, 2000, f.advance); await neutral(page);
  });
}
test('unexpired unchanged polls preserve DOM identities raw order and the full dwell', async ({ page, fixture: f }) => {
  seed(f, { ...input('photo-placeholder'), endsAt: null }); seed(f, { ...input(), title: 'Fictional next', endsAt: null });
  const original = JSON.stringify(f.store.displayFeed()); await page.goto(f.origin + '/display'); await expect(page.locator('.photo-art')).toBeVisible();
  await page.evaluate(() => { window.oldArt = document.querySelector('.photo-art'); window.oldLabel = document.querySelector('.photo-label'); });
  await advanceDisplay(page, 29999, f.advance); await expect(page.locator('.photo-art')).toBeVisible();
  expect(await page.evaluate(() => window.oldArt === document.querySelector('.photo-art') && window.oldLabel === document.querySelector('.photo-label'))).toBe(true);
  expect(JSON.stringify(f.store.displayFeed())).toBe(original); expect(feeds(f)).toHaveLength(3);
  await advanceDisplay(page, 1, f.advance); await expect(page.locator('#announcement-title')).toHaveText('Fictional next');
});
test('failed fresh poll keeps neutral expired content then a genuinely eligible feed recovers', async ({ page, fixture: f }) => {
  await open(page, f); await advanceDisplay(page, 2000, f.advance); await neutral(page);
  await page.route('**/api/display-feed', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })); await refreshDisplay(page); await neutral(page);
  seed(f, { ...input(), title: 'Fictional recovery', endsAt: null }); await page.unroute('**/api/display-feed'); await refreshDisplay(page); await expect(page.locator('#announcement-title')).toHaveText('Fictional recovery');
});
test('hidden and bfcache lifecycle never revive expired cached content or duplicate rotation', async ({ page, fixture: f }) => {
  await open(page, f);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new window.Event('visibilitychange')); });
  await advanceDisplay(page, 2000, f.advance);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new window.Event('visibilitychange')); }); await displayIdle(page); await neutral(page);
  await page.evaluate(() => window.dispatchEvent(new window.PageTransitionEvent('pagehide', { persisted: true })));
  seed(f, { ...input(), title: 'Fictional bfcache recovery', endsAt: null }); seed(f, { ...input(), title: 'Fictional bfcache next', endsAt: null });
  await advanceDisplay(page, 30000, f.advance); await neutral(page);
  await page.evaluate(() => window.dispatchEvent(new window.PageTransitionEvent('pageshow', { persisted: true }))); await displayIdle(page);
  await expect(page.locator('#announcement-title')).toHaveText('Fictional bfcache recovery');
  await advanceDisplay(page, 29999, f.advance); await expect(page.locator('#announcement-title')).toHaveText('Fictional bfcache recovery');
  await advanceDisplay(page, 1, f.advance); await expect(page.locator('#announcement-title')).toHaveText('Fictional bfcache next');
});
test('nonfinite clock reading refuses display and a restored trusted sample recovers', async ({ page, fixture: f }) => {
  await open(page, f, { ...input(), endsAt: null });
  await page.evaluate(() => { window.originalNow = window.performance.now.bind(window.performance); window.performance.now = () => NaN; window.dispatchEvent(new window.Event('resize')); }); await neutral(page);
  await page.evaluate(() => { window.performance.now = window.originalNow; }); await refreshDisplay(page); await expect(page.locator('#announcement-title')).toHaveText('Fictional expiring announcement');
});
