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
import { DEMO_SESSION_MS } from '../src/auth/demo-auth.js';
const username = 'synthetic-information';
const password = 'Synthetic information browser password only!';
const passwordHash = await hashPassword(password);
const text = { title: 'Sample lab information', body: 'Synthetic course guidance.', startsAt: null, endsAt: null };
const data = { hours: { rows: [{ label: 'Monday', hours: 'Sample: 1–2 PM' }, { label: 'Friday', hours: 'Closed' }] },
  rules: { rules: ['Respect every player.', 'Ask staff for help.'] } };
const test = base.extend({
  demo: async ({}, use) => {
    const directory = mkdtempSync(join(tmpdir(), 'pcc-info-browser-')); const filename = join(directory, 'test.sqlite');
    const server = createServer(); await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.address().port}`; let now = Date.now();
    const app = createApp({ demoAuth: { username, passwordHash, sessionSecret: randomBytes(32).toString('hex'), origin }, draftDatabasePath: filename, now: () => now });
    const store = new AnnouncementDraftStore({ filename, now: () => now }); server.on('request', app);
    try { await use({ store, origin, now: () => now, advance: (ms) => { now += ms; } }); }
    finally { store.close(); app.locals.closeResources(); await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }); rmSync(directory, { recursive: true, force: true }); }
  },
  baseURL: async ({ demo }, use) => { await use(demo.origin); },
  page: async ({ page }, use) => { const errors = []; page.on('pageerror', (error) => errors.push(error.message)); await use(page); expect(errors).toEqual([]); },
});
function seed(demo, kind, contentData = data[kind]) {
  const draft = demo.store.create({ ...text, contentType: kind, contentData }); demo.store.publish(draft.id, 1, 0, 3); return draft;
}
async function refresh(page) {
  await page.getByRole('button', { name: 'Refresh published content', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Refresh published content', exact: true })).toBeEnabled();
}
async function editor(page) {
  await page.goto('/auth/sign-in'); await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
  await page.getByLabel('Demo username', { exact: true }).fill(username); await page.getByLabel('Demo password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('link', { name: 'Open announcement drafts', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save draft', exact: true })).toBeEnabled();
}
async function enter(page, kind) {
  await page.getByLabel('Content type', { exact: true }).selectOption(kind);
  await page.getByLabel('Title', { exact: true }).fill(text.title); await page.getByLabel('Announcement text', { exact: true }).fill(text.body);
  if (kind === 'hours') {
    await page.getByLabel('Day/label 1', { exact: true }).fill(data.hours.rows[0].label);
    await page.getByLabel('Hours text 1', { exact: true }).fill(data.hours.rows[0].hours);
    await page.getByRole('button', { name: 'Add hours row', exact: true }).click();
    await page.getByLabel('Day/label 2', { exact: true }).fill(data.hours.rows[1].label);
    await page.getByLabel('Hours text 2', { exact: true }).fill(data.hours.rows[1].hours);
  } else {
    await page.getByLabel('Rule 1', { exact: true }).fill(data.rules.rules[0]);
    await page.getByRole('button', { name: 'Add rule', exact: true }).click();
    await page.getByLabel('Rule 2', { exact: true }).fill(data.rules.rules[1]);
  }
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
for (const kind of ['hours', 'rules']) {
  test(`real ${kind} editor reviews every saved entry and keeps later edits private until republish/withdraw`, async ({ page, browser, demo }) => {
    const context = await browser.newContext({ baseURL: demo.origin });
    try {
      const staff = await context.newPage(); await editor(staff); await enter(staff, kind);
      await staff.getByRole('button', { name: 'Save draft', exact: true }).click();
      await expect(staff.getByRole('status')).toHaveText('Draft saved. Not published.');
      await page.goto('/display'); await expect(page.getByRole('status')).toContainText('No published announcements');
      await review(staff);
      const selector = kind === 'hours' ? 'tbody tr' : 'ol li';
      await expect(staff.locator(`#publication-review-information ${selector}`)).toHaveCount(2);
      await expect(staff.getByLabel('I want to publish this saved version.', { exact: true })).not.toBeChecked();
      await publish(staff); await refresh(page);
      await expect(page.locator(`#display-information ${selector}`)).toHaveCount(2);
      if (kind === 'hours') await expect(page.locator('#display-information tbody td')).toHaveText(data.hours.rows.map((row) => row.hours));
      else await expect(page.locator('#display-information li')).toHaveText(data.rules.rules);
      await review(staff);
      await staff.getByLabel(kind === 'hours' ? 'Hours text 1' : 'Rule 1', { exact: true }).fill('Private revised information.');
      await expect(staff.locator('#publication-review')).toBeHidden();
      await refresh(page); expect(await page.locator('#display-information').textContent()).not.toContain('Private revised information.');
      await staff.getByRole('button', { name: 'Save changes', exact: true }).click();
      await expect(staff.getByRole('status')).toHaveText('Draft saved. Not published.');
      await refresh(page); expect(await page.locator('#display-information').textContent()).not.toContain('Private revised information.');
      await review(staff); await expect(staff.locator('#publication-review-information')).toContainText('Private revised information.');
      await publish(staff); await refresh(page); await expect(page.locator('#display-information')).toContainText('Private revised information.');
      staff.once('dialog', (dialog) => dialog.accept()); await staff.getByRole('button', { name: 'Withdraw published copy', exact: true }).click();
      await expect(staff.getByRole('status')).toContainText('withdrawn'); await refresh(page);
      await expect(page.locator('#display-information')).toBeHidden(); await expect(page.locator('#display-information')).toHaveText('');
    } finally { await context.close(); }
  });
}
test('structured row controls enforce bounds, preserve ordered typing and require active fields', async ({ page }) => {
  await editor(page); await page.getByLabel('Content type', { exact: true }).selectOption('hours');
  await page.getByLabel('Day/label 1', { exact: true }).fill('Keep first row');
  for (let i = 0; i < 6; i += 1) await page.getByRole('button', { name: 'Add hours row', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Add hours row', exact: true })).toBeDisabled();
  await expect(page.getByLabel('Day/label 7', { exact: true })).toHaveJSProperty('required', true);
  await expect(page.getByLabel('Day/label 1', { exact: true })).toHaveValue('Keep first row');
  for (let i = 0; i < 6; i += 1) await page.getByRole('button', { name: 'Remove last hours row', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Remove last hours row', exact: true })).toBeDisabled();
  await page.getByLabel('Content type', { exact: true }).selectOption('rules');
  await expect(page.locator('#hours-rows input').first()).toBeDisabled();
  for (let i = 0; i < 5; i += 1) await page.getByRole('button', { name: 'Add rule', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Add rule', exact: true })).toBeDisabled();
  await expect(page.getByLabel('Rule 6', { exact: true })).toHaveJSProperty('required', true);
  await expect(page.getByLabel('Announcement text', { exact: true })).toHaveAttribute('maxlength', '240');
});
test('changing selected record clears inactive structured defaults instead of carrying rows into another draft', async ({ page, demo }) => {
  seed(demo, 'hours'); const announcement = demo.store.create({ ...text, title: 'Unrelated announcement' });
  await editor(page); await page.getByRole('button', { name: `${text.title} (draft #1)`, exact: true }).click();
  await expect(page.getByLabel('Day/label 1', { exact: true })).toHaveValue('Monday');
  await page.getByRole('button', { name: `${announcement.title} (draft #2)`, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Edit draft #2', exact: true })).toBeVisible();
  await page.getByLabel('Content type', { exact: true }).selectOption('hours');
  await expect(page.getByLabel('Day/label 1', { exact: true })).toHaveValue('');
  await expect(page.locator('#hours-rows .information-row')).toHaveCount(1);
});
test('malformed structured load cannot partially change selected record or private typed entries', async ({ page, demo }) => {
  seed(demo, 'hours'); seed(demo, 'rules'); await editor(page);
  await page.getByRole('button', { name: `${text.title} (draft #1)`, exact: true }).click();
  await page.getByLabel('Hours text 1', { exact: true }).fill('Keep private typing.');
  await page.route('**/staff/api/drafts/2', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({
    ...demo.store.get(2), contentData: { rules: [{ private: true }] }, publication: demo.store.publicationStatus(2),
  }) }));
  await page.getByRole('button', { name: `${text.title} (draft #2)`, exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Connection interrupted');
  await expect(page.locator('#draft-type')).toHaveValue('hours');
  await expect(page.getByLabel('Hours text 1', { exact: true })).toHaveValue('Keep private typing.');
  await page.getByRole('button', { name: 'Reconnect and reload', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Edit draft #1', exact: true })).toBeVisible();
  await expect(page.getByLabel('Hours text 1', { exact: true })).toHaveValue('Keep private typing.');
});
test('stale saved structured review cannot publish another tab’s row changes', async ({ page, demo }) => {
  const draft = seed(demo, 'hours'); await editor(page);
  await page.getByRole('button', { name: `${text.title} (draft #1)`, exact: true }).click(); await review(page);
  demo.store.update(draft.id, { ...text, contentType: 'hours', contentData: { rows: [{ label: 'Tuesday', hours: 'Private change.' }] } }, 1);
  await page.getByLabel('I want to publish this saved version.', { exact: true }).check();
  await page.getByRole('button', { name: 'Publish reviewed version', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('changed');
  expect(demo.store.displayFeed()[0].contentData).toEqual(data.hours);
});
test('malformed later information entry clears entire rendered list/cache and cannot be navigated after failure', async ({ page, demo }) => {
  seed(demo, 'hours'); seed(demo, 'rules'); await page.goto('/display');
  await expect(page.locator('#display-information table')).toBeVisible();
  await page.route('**/api/display-feed', (route) => {
    const payload = demo.store.displayEnvelope(); payload.items[1].contentData.rules.push({ private: true });
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(payload) });
  });
  await refresh(page); await expect(page.getByRole('status')).toContainText('Display unavailable');
  await expect(page.locator('#display-information')).toHaveText('');
  await expect(page.getByRole('button', { name: 'Next announcement', exact: true })).toBeDisabled();
  await page.locator('#next').evaluate((node) => node.dispatchEvent(new window.Event('click')));
  await expect(page.locator('#display-information')).toHaveText('');
  await page.unroute('**/api/display-feed'); await refresh(page);
  await expect(page.locator('#display-information table')).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Rotation paused');
});
test('mixed information/countdown rotation and manual wraps clear the previous template', async ({ page, demo }) => {
  seed(demo, 'hours'); seed(demo, 'rules');
  const countdown = demo.store.create({ ...text, contentType: 'countdown', targetAt: demo.now() + 60000 }); demo.store.publish(countdown.id, 1, 0, 2);
  await page.clock.install({ time: new Date('2030-01-01T00:00:00Z') }); await page.clock.pauseAt(new Date('2030-01-01T00:00:01Z'));
  await page.goto('/display'); await expect(page.locator('#display-information table')).toBeVisible();
  for (let index = 0; index < 12; index += 1) {
    demo.advance(5000); await page.clock.runFor(5000);
    await expect(page.getByRole('button', { name: 'Refresh published content' })).toBeEnabled();
    if (index === 5) { await expect(page.locator('#display-information ol')).toBeVisible(); await expect(page.locator('#display-information table')).toHaveCount(0); }
  }
  await expect(page.getByRole('timer')).toBeVisible(); await expect(page.locator('#display-information')).toHaveText('');
  await page.getByRole('button', { name: 'Next announcement', exact: true }).click();
  await expect(page.locator('#display-information table')).toBeVisible(); await expect(page.locator('#countdown')).toHaveText('');
  await expect(page.getByRole('status')).toContainText('Rotation paused');
});
for (const kind of ['hours', 'rules']) {
  for (const [width, height] of [[1920,1080], [1366,768], [1280,720], [360,800]]) {
    test(`${kind} maximum entries preserve literal order and avoid horizontal clipping at ${width}x${height}`, async ({ page, demo }) => {
      const content = kind === 'hours' ? { rows: Array.from({ length: 7 }, (_, index) => ({ label: `${index} ` + 'L'.repeat(38), hours: 'H'.repeat(80) })) }
        : { rules: Array.from({ length: 6 }, (_, index) => `${index} <b>Sample</b> ` + 'R'.repeat(100)) };
      seed(demo, kind, content); await page.setViewportSize({ width, height }); await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/display'); await expect(page.locator('#display-information')).toBeVisible();
      await page.keyboard.press('Tab'); await expect(page.getByRole('button', { name: 'Resume rotation', exact: true })).toBeFocused();
      const entries = (await readContentPages(page, async () => {
        expect(await page.locator('#display-information b').count()).toBe(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        return kind === 'hours' ? page.locator('#display-information tbody tr').evaluateAll((nodes) => nodes.map((node) => ({ label: node.querySelector('th').textContent, hours: node.querySelector('td').textContent })))
          : page.locator('#display-information ol li').allTextContents();
      })).flat();
      expect(entries).toEqual(kind === 'hours' ? content.rows : content.rules);
      await expect(page.locator('#display-information')).toContainText('Course demo');
    });
  }
}
test('unchanged information poll preserves DOM instead of repeatedly rewriting the table', async ({ page, demo }) => {
  seed(demo, 'hours');
  await page.clock.install({ time: new Date('2030-01-01T00:00:00Z') }); await page.clock.pauseAt(new Date('2030-01-01T00:00:01Z'));
  await page.goto('/display'); await expect(page.locator('#display-information table')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Refresh published content' })).toBeEnabled();
  await page.evaluate(() => {
    window.informationMutations = 0;
    new window.MutationObserver(() => { window.informationMutations += 1; })
      .observe(document.querySelector('#display-information'), { childList: true, subtree: true, characterData: true });
  });
  const response = page.waitForResponse((value) => value.url().endsWith('/api/display-feed'));
  demo.advance(10000); await page.clock.runFor(10000); await response;
  await expect(page.getByRole('button', { name: 'Refresh published content' })).toBeEnabled();
  expect(await page.evaluate(() => window.informationMutations)).toBe(0);
});

test('expired session clears typed structured rows and saved review instead of leaving hidden private data', async ({ page, demo }) => {
  seed(demo, 'hours'); await editor(page); await page.getByRole('button', { name: `${text.title} (draft #1)`, exact: true }).click(); await review(page);
  demo.advance(DEMO_SESSION_MS); await page.getByLabel('I want to publish this saved version.', { exact: true }).check();
  await page.getByRole('button', { name: 'Publish reviewed version', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('session ended');
  expect(await page.locator('#hours-rows input').evaluateAll((nodes) => nodes.map((node) => node.value))).toEqual(['', '']);
  await expect(page.locator('#publication-review-information')).toHaveText('');
});
