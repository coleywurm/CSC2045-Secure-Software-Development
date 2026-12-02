import { test as base, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { AnnouncementDraftStore } from '../src/storage/announcement-drafts.js';
import { hashPassword } from '../src/auth/password.js';
import { DEMO_SESSION_MS } from '../src/auth/demo-auth.js';
const username = 'synthetic-countdown';
const password = 'Synthetic countdown browser password only!';
const passwordHash = await hashPassword(password);
const text = { title: 'Fictional release', body: 'Synthetic countdown only.', startsAt: null, endsAt: null };
const test = base.extend({
  demo: async ({}, use) => {
    const directory = mkdtempSync(join(tmpdir(), 'pcc-countdown-browser-'));
    const filename = join(directory, 'test.sqlite'); const server = createServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    let now = Date.now();
    const app = createApp({ demoAuth: { username, passwordHash, sessionSecret: randomBytes(32).toString('hex'), origin }, draftDatabasePath: filename, now: () => now });
    const store = new AnnouncementDraftStore({ filename, now: () => now });
    server.on('request', app);
    try { await use({ store, origin, now: () => now, advance: (ms) => { now += ms; } }); }
    finally {
      store.close(); app.locals.closeResources();
      await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
      rmSync(directory, { recursive: true, force: true });
    }
  },
  baseURL: async ({ demo }, use) => { await use(demo.origin); },
  page: async ({ page }, use) => {
    const errors = []; page.on('pageerror', (error) => errors.push(error.message));
    await use(page); expect(errors).toEqual([]);
  },
});
function seed(demo, extra = {}) {
  const draft = demo.store.create({ ...text, contentType: 'countdown', targetAt: demo.now() + 3000, ...extra });
  demo.store.publish(draft.id, 1, 0, 2); return draft;
}
async function freeze(page) {
  await page.clock.install({ time: new Date('2040-01-01T00:00:00Z') });
  await page.clock.pauseAt(new Date('2040-01-01T00:00:01Z'));
}
async function refresh(page) {
  await page.getByRole('button', { name: 'Refresh published content', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Refresh published content', exact: true })).toBeEnabled();
}
async function editor(page) {
  await page.goto('/auth/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
  await page.getByLabel('Demo username', { exact: true }).fill(username);
  await page.getByLabel('Demo password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('link', { name: 'Open announcement drafts', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save draft', exact: true })).toBeEnabled();
}
async function review(page) {
  await page.getByRole('button', { name: 'Review publication', exact: true }).click();
  await expect(page.locator('#publication-review')).toBeVisible();
}
async function publish(page) {
  await page.getByLabel('I want to publish this saved version.', { exact: true }).check();
  await page.getByRole('button', { name: 'Publish reviewed version', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('published as a separate copy');
}

test('server-anchored countdown ticks during paused rotation despite wrong display calendar and completes at zero', async ({ page, demo }) => {
  seed(demo); await freeze(page); await page.goto('/display');
  await expect(page.getByRole('timer')).toHaveText('0d 00h 00m 03s');
  await expect(page.getByRole('timer')).toHaveAttribute('aria-live', 'off');
  await page.getByRole('button', { name: 'Pause rotation', exact: true }).click();
  demo.advance(1000); await page.clock.runFor(1000);
  await expect(page.getByRole('timer')).toHaveText('0d 00h 00m 02s');
  demo.advance(2000); await page.clock.runFor(2000);
  await expect(page.getByRole('timer')).toHaveText('Countdown complete');
  demo.advance(2000); await page.clock.runFor(2000);
  await expect(page.getByRole('timer')).toHaveText('Countdown complete');
  await expect(page.getByRole('status')).toContainText('Rotation paused');
});

test('saved target edits and type conversion do not change the public countdown until republished', async ({ page, demo }) => {
  const draft = seed(demo, { targetAt: demo.now() + 60000 }); const original = draft.targetAt;
  await freeze(page); await page.goto('/display');
  await expect(page.locator('#countdown-target')).toContainText(new Date(original).toISOString());
  demo.store.update(draft.id, { ...text, contentType: 'countdown', targetAt: original + 60000 }, 1);
  await refresh(page); await expect(page.locator('#countdown-target')).toContainText(new Date(original).toISOString());
  demo.store.publish(draft.id, 2, 1, 2); await refresh(page);
  await expect(page.locator('#countdown-target')).toContainText(new Date(original + 60000).toISOString());
  demo.store.update(draft.id, { ...text, contentType: 'announcement' }, 2); await refresh(page); await expect(page.getByRole('timer')).toBeVisible();
  demo.store.publish(draft.id, 3, 2); await refresh(page);
  await expect(page.locator('#countdown')).toBeHidden(); await expect(page.locator('#countdown')).toHaveText('');
  demo.advance(1000); await page.clock.runFor(1000); await expect(page.locator('#countdown')).toHaveText('');
});

test('a past target is complete only inside its display schedule and expiry clears timer even while paused', async ({ page, demo }) => {
  seed(demo, { targetAt: 0, startsAt: demo.now() + 1000, endsAt: demo.now() + 2000 });
  await freeze(page); await page.goto('/display');
  await expect(page.getByRole('status')).toContainText('No published announcements');
  demo.advance(1000); await refresh(page); await expect(page.getByRole('timer')).toHaveText('Countdown complete');
  await expect(page.getByRole('status')).toContainText('Rotation paused');
  demo.advance(1000); await refresh(page);
  await expect(page.getByRole('status')).toContainText('No published announcements');
  await expect(page.locator('#countdown')).toHaveText('');
});

test('invalid countdown response or missing server clock clears timer/list; fresh recovery uses a new anchor', async ({ page, demo }) => {
  seed(demo, { targetAt: demo.now() + 60000 }); await freeze(page); await page.goto('/display');
  await expect(page.getByRole('timer')).toBeVisible();
  for (const kind of ['bad target', 'missing server', 'private field']) {
    await page.route('**/api/display-feed', (route) => {
      const payload = demo.store.displayEnvelope();
      if (kind === 'bad target') payload.items[0].targetAt = '2000';
      if (kind === 'missing server') delete payload.serverNow;
      if (kind === 'private field') payload.items[0].sourceVersion = 1;
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(payload) });
    });
    await refresh(page);
    await expect(page.getByRole('status')).toContainText('Display unavailable');
    await expect(page.locator('#countdown')).toHaveText('');
    demo.advance(1000); await page.clock.runFor(1000); await expect(page.locator('#countdown')).toHaveText('');
    await page.unroute('**/api/display-feed'); await refresh(page); await expect(page.getByRole('timer')).toBeVisible();
    await expect(page.getByRole('status')).toContainText('Rotation paused');
  }
});

test('real staff UTC target review, invalidation and republish work across separate publisher/viewer contexts', async ({ page, browser, demo }) => {
  const staffContext = await browser.newContext({ baseURL: demo.origin, timezoneId: 'America/Denver' });
  try {
    const staff = await staffContext.newPage(); await editor(staff);
    const target = demo.now() + 3600000; const iso = new Date(target).toISOString();
    await staff.getByLabel('Content type', { exact: true }).selectOption('countdown');
    await staff.getByLabel('Countdown target (UTC)', { exact: true }).fill(iso.slice(0, -1));
    await staff.getByLabel('Title', { exact: true }).fill(text.title);
    await staff.getByLabel('Announcement text', { exact: true }).fill(text.body);
    await staff.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(staff.getByRole('status')).toHaveText('Draft saved. Not published.');
    await page.goto('/display'); await expect(page.getByRole('status')).toContainText('No published announcements');
    await review(staff); await expect(staff.locator('#publication-review-type')).toContainText(iso);
    await expect(staff.getByLabel('I want to publish this saved version.', { exact: true })).not.toBeChecked();
    await publish(staff); await refresh(page); await expect(page.locator('#countdown-target')).toContainText(iso);
    await review(staff);
    const nextIso = new Date(target + 3600000).toISOString();
    await staff.getByLabel('Countdown target (UTC)', { exact: true }).fill(nextIso.slice(0, -1));
    await expect(staff.locator('#publication-review')).toBeHidden();
    await refresh(page); await expect(page.locator('#countdown-target')).toContainText(iso);
    await staff.getByRole('button', { name: 'Save changes', exact: true }).click();
    await expect(staff.getByRole('status')).toHaveText('Draft saved. Not published.');
    await refresh(page); await expect(page.locator('#countdown-target')).toContainText(iso);
    await review(staff); await expect(staff.locator('#publication-review-type')).toContainText(nextIso);
    await publish(staff); await refresh(page); await expect(page.locator('#countdown-target')).toContainText(nextIso);
    staff.once('dialog', (dialog) => dialog.accept());
    await staff.getByRole('button', { name: 'Withdraw published copy', exact: true }).click();
    await expect(staff.getByRole('status')).toContainText('withdrawn'); await refresh(page);
    await expect(page.locator('#countdown')).toHaveText('');
  } finally { await staffContext.close(); }
});

test('unrepresentable target load leaves selected type, target and typed text unchanged', async ({ page, demo }) => {
  await editor(page);
  const iso = new Date(demo.now() + 3600000).toISOString().slice(0, -1);
  await page.getByLabel('Content type', { exact: true }).selectOption('countdown');
  await page.getByLabel('Countdown target (UTC)', { exact: true }).fill(iso);
  await page.getByLabel('Title', { exact: true }).fill(text.title);
  await page.getByLabel('Announcement text', { exact: true }).fill(text.body);
  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Draft saved. Not published.');
  const originalTarget = await page.getByLabel('Countdown target (UTC)', { exact: true }).inputValue();
  await page.getByLabel('Announcement text', { exact: true }).fill('Keep my private typing.');
  demo.store.create({ ...text, title: 'Unsupported target', contentType: 'countdown', targetAt: -8640000000000000 });
  await page.getByRole('button', { name: 'Refresh list', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('List refreshed');
  await page.getByRole('button', { name: 'Unsupported target (draft #2)', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('previous draft and typed fields are unchanged');
  await expect(page.getByLabel('Content type', { exact: true })).toHaveValue('countdown');
  await expect(page.getByLabel('Countdown target (UTC)', { exact: true })).toHaveValue(originalTarget);
  await expect(page.getByLabel('Announcement text', { exact: true })).toHaveValue('Keep my private typing.');
});

test('mixed rotation hides old countdown timer and returning to it uses elapsed server time, not a restarted clock', async ({ page, demo }) => {
  seed(demo, { targetAt: demo.now() + 60000 });
  const announcement = demo.store.create({ ...text, title: 'Ordinary announcement' });
  demo.store.publish(announcement.id, 1, 0);
  await freeze(page); await page.goto('/display');
  await expect(page.getByRole('timer')).toHaveText('0d 00h 01m 00s');
  for (let i = 0; i < 6; i += 1) {
    demo.advance(5000); await page.clock.runFor(5000);
    await expect(page.getByRole('button', { name: 'Refresh published content' })).toBeEnabled();
  }
  await expect(page.locator('#announcement-title')).toHaveText('Ordinary announcement');
  await expect(page.locator('#countdown')).toHaveText('');
  demo.advance(1000); await page.clock.runFor(1000);
  await page.getByRole('button', { name: 'Next announcement', exact: true }).click();
  await expect(page.getByRole('timer')).toHaveText('0d 00h 00m 29s');
  await expect(page.getByRole('status')).toContainText('Rotation paused');
});

test('offline clears active countdown timer and no clock tick can restore stale data before a fresh read', async ({ page, demo, context }) => {
  seed(demo); await freeze(page); await page.goto('/display');
  await expect(page.getByRole('timer')).toHaveText('0d 00h 00m 03s');
  await context.setOffline(true);
  await expect(page.getByRole('status')).toContainText('Display unavailable');
  demo.advance(1000); await page.clock.runFor(1000);
  await expect(page.locator('#countdown')).toHaveText('');
  await context.setOffline(false);
  await expect(page.getByRole('timer')).toHaveText('0d 00h 00m 02s');
  await expect(page.getByRole('status')).toContainText('Rotation paused');
});

for (const [width, height] of [[1920, 1080], [1366, 768], [1280, 720], [360, 800]]) {
  test(`countdown remains literal, keyboard accessible and without horizontal clipping at ${width}x${height}`, async ({ page, demo }) => {
    seed(demo, { title: '<img src=x onerror="window.countdownXss=1">', body: 'W'.repeat(2000) });
    await page.setViewportSize({ width, height }); await page.emulateMedia({ reducedMotion: 'reduce' });
    await freeze(page); await page.goto('/display');
    await expect(page.getByRole('timer')).toHaveText('0d 00h 00m 03s');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(await page.locator('#announcement img').count()).toBe(0);
    expect(await page.evaluate(() => window.countdownXss)).toBeUndefined();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Resume rotation', exact: true })).toBeFocused();
  });
}

test('expired staff session clears target and review and cannot publish saved countdown', async ({ page, demo }) => {
  await editor(page);
  await page.getByLabel('Content type', { exact: true }).selectOption('countdown');
  await page.getByLabel('Countdown target (UTC)', { exact: true }).fill(new Date(demo.now() + 3600000).toISOString().slice(0, -1));
  await page.getByLabel('Title', { exact: true }).fill(text.title);
  await page.getByLabel('Announcement text', { exact: true }).fill(text.body);
  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Draft saved. Not published.');
  await review(page); demo.advance(DEMO_SESSION_MS); await page.getByLabel('I want to publish this saved version.', { exact: true }).check();
  await page.getByRole('button', { name: 'Publish reviewed version', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('session ended');
  await expect(page.locator('#draft-target')).toHaveValue('');
  await expect(page.locator('#publication-review-type')).toHaveText('');
  expect(demo.store.displayFeed()).toEqual([]);
});
