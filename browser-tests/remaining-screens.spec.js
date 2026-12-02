import { readContentPages } from './content-page-helpers.js';
import { test as base, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { URL } from 'node:url';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { AnnouncementDraftStore } from '../src/storage/announcement-drafts.js';
import { hashPassword } from '../src/auth/password.js';
import { DEMO_SESSION_MS } from '../src/auth/demo-auth.js';
const username = 'synthetic-screens'; const password = 'Synthetic remaining screens password only!';
const passwordHash = await hashPassword(password);
const text = { title: 'Fictional demo screen', body: 'Synthetic content only.', startsAt: null, endsAt: null };
const examples = { rankings: { rows: [{ team: 'Orbit', points: 0 }, { team: 'Aurora', points: 200 }] },
  signup: { steps: ['Talk to staff.', 'Ask for approved details.'] }, 'news-placeholder': { headlines: ['Fictional co-op headline.', 'Sample club story.'] }, 'photo-placeholder': {} };
const test = base.extend({
  demo: async ({}, use) => {
    const directory = mkdtempSync(join(tmpdir(), 'pcc-screens-browser-')); const filename = join(directory, 'test.sqlite');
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
function seed(demo, kind, contentData = examples[kind]) {
  const draft = demo.store.create({ ...text, contentType: kind, contentData }); demo.store.publish(draft.id, 1, 0, 4); return draft;
}
async function refresh(page) { await page.getByRole('button', { name: 'Refresh published content', exact: true }).click(); await expect(page.getByRole('button', { name: 'Refresh published content', exact: true })).toBeEnabled(); }
async function editor(page) {
  await page.goto('/auth/sign-in'); await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
  await page.getByLabel('Demo username', { exact: true }).fill(username); await page.getByLabel('Demo password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click(); await page.getByRole('link', { name: 'Open announcement drafts', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save draft', exact: true })).toBeEnabled();
}
async function fill(page, kind) {
  await page.getByLabel('Content type', { exact: true }).selectOption(kind);
  await page.getByLabel('Title', { exact: true }).fill(text.title); await page.getByLabel('Announcement text', { exact: true }).fill(text.body);
  if (kind === 'rankings') {
    await page.getByLabel('Team 1', { exact: true }).fill('Orbit'); await page.getByLabel('Points 1', { exact: true }).fill('0');
    await page.getByRole('button', { name: 'Add team', exact: true }).click();
    await page.getByLabel('Team 2', { exact: true }).fill('Aurora'); await page.getByLabel('Points 2', { exact: true }).fill('200');
  } else if (kind === 'signup' || kind === 'news-placeholder') {
    const label = kind === 'signup' ? 'Step' : 'Sample headline'; const action = kind === 'signup' ? 'Add step' : 'Add sample headline';
    const entries = kind === 'signup' ? examples.signup.steps : examples['news-placeholder'].headlines;
    await page.getByLabel(`${label} 1`, { exact: true }).fill(entries[0]); await page.getByRole('button', { name: action, exact: true }).click();
    await page.getByLabel(`${label} 2`, { exact: true }).fill(entries[1]);
  }
}
async function review(page) { await page.getByRole('button', { name: 'Review publication', exact: true }).click(); await expect(page.locator('#publication-review')).toBeVisible(); }
async function publish(page) { await page.getByLabel('I want to publish this saved version.', { exact: true }).check(); await page.getByRole('button', { name: 'Publish reviewed version', exact: true }).click(); await expect(page.getByRole('status')).toContainText('published as a separate copy'); }
for (const kind of Object.keys(examples)) {
  test(`${kind} real editor complete review/private edits/republish/withdraw reaches anonymous screen`, async ({ page, browser, demo }) => {
    const context = await browser.newContext({ baseURL: demo.origin });
    try {
      const staff = await context.newPage(); await editor(staff); await fill(staff, kind);
      await staff.getByRole('button', { name: 'Save draft', exact: true }).click(); await expect(staff.getByRole('status')).toHaveText('Draft saved. Not published.');
      await page.goto('/display'); await expect(page.getByRole('status')).toContainText('No published announcements');
      await review(staff); await expect(staff.getByLabel('I want to publish this saved version.', { exact: true })).not.toBeChecked();
      const selector = kind === 'rankings' ? 'tbody tr' : kind === 'signup' ? 'ol li' : kind === 'news-placeholder' ? 'ul li' : '[role="img"]';
      await expect(staff.locator(`#publication-review-information ${selector}`)).toHaveCount(kind === 'photo-placeholder' ? 1 : 2);
      await publish(staff); await refresh(page); await expect(page.locator(`#display-information ${selector}`)).toHaveCount(kind === 'photo-placeholder' ? 1 : 2);
      expect(await page.locator('#display-information a, #display-information input, #display-information form, #display-information img').count()).toBe(0);
      if (kind === 'rankings') await expect(page.locator('#display-information tbody tr').first()).toContainText('Orbit0');
      if (kind === 'news-placeholder') await expect(page.locator('#display-information')).toContainText('RSS NOT CONNECTED');
      if (kind === 'photo-placeholder') await expect(page.locator('#display-information')).toContainText('Uploads NOT CONNECTED');
      await review(staff); await staff.getByLabel('Announcement text', { exact: true }).fill('Private revised introduction.');
      await expect(staff.locator('#publication-review')).toBeHidden(); await refresh(page);
      await expect(page.locator('#announcement-body')).toHaveText(text.body);
      await staff.getByRole('button', { name: 'Save changes', exact: true }).click(); await expect(staff.getByRole('status')).toHaveText('Draft saved. Not published.');
      await refresh(page); await expect(page.locator('#announcement-body')).toHaveText(text.body);
      await review(staff); await publish(staff); await refresh(page); await expect(page.locator('#announcement-body')).toHaveText('Private revised introduction.');
      staff.once('dialog', (dialog) => dialog.accept()); await staff.getByRole('button', { name: 'Withdraw published copy', exact: true }).click();
      await expect(staff.getByRole('status')).toContainText('withdrawn'); await refresh(page); await expect(page.locator('#display-information')).toHaveText('');
    } finally { await context.close(); }
  });
}
test('empty points cannot silently become zero; zero is valid and record switches clear numeric defaults', async ({ page, demo }) => {
  await editor(page); await page.getByLabel('Content type', { exact: true }).selectOption('rankings');
  await page.getByLabel('Title', { exact: true }).fill(text.title); await page.getByLabel('Announcement text', { exact: true }).fill(text.body);
  await page.getByLabel('Team 1', { exact: true }).fill('Orbit'); await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  expect(demo.store.list()).toHaveLength(0); expect(await page.getByLabel('Points 1', { exact: true }).evaluate((node) => node.validity.valueMissing)).toBe(true);
  // Exercise JS validation too, independently of the browser's native required check.
  await page.locator('#draft-form').evaluate((node) => node.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
  await expect(page.getByRole('alert')).toContainText('whole points'); expect(demo.store.list()).toHaveLength(0);
  await page.getByLabel('Points 1', { exact: true }).fill('0'); await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Draft saved. Not published.'); expect(demo.store.get(1).contentData.rows[0].points).toBe(0);
  demo.store.create({ ...text, title: 'Unrelated announcement' }); await page.getByRole('button', { name: 'Refresh list', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('List refreshed'); await page.getByRole('button', { name: 'Unrelated announcement (draft #2)', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Edit draft #2', exact: true })).toBeVisible(); await page.getByLabel('Content type', { exact: true }).selectOption('rankings');
  await expect(page.getByLabel('Team 1', { exact: true })).toHaveValue(''); await expect(page.getByLabel('Points 1', { exact: true })).toHaveValue('');
});
test('row controls bound teams/steps/headlines and photo mode has no upload controls', async ({ page }) => {
  await editor(page); await page.getByLabel('Content type', { exact: true }).selectOption('rankings');
  for (let i = 0; i < 9; i += 1) await page.getByRole('button', { name: 'Add team', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Add team', exact: true })).toBeDisabled(); await expect(page.getByLabel('Points 10', { exact: true })).toHaveAttribute('max', '999999');
  for (const [kind, action] of [['signup','Add step'], ['news-placeholder','Add sample headline']]) {
    await page.getByLabel('Content type', { exact: true }).selectOption(kind);
    await page.getByRole('button', { name: action, exact: true }).click(); await page.getByRole('button', { name: action, exact: true }).click();
    await expect(page.getByRole('button', { name: action, exact: true })).toBeDisabled();
  }
  await page.getByLabel('Content type', { exact: true }).selectOption('photo-placeholder');
  await expect(page.getByRole('region', { name: 'Photo placeholder restrictions', exact: true })).toContainText('Uploads NOT CONNECTED');
  expect(await page.locator('input[type=file]').count()).toBe(0);
});
test('stale reviewed team points cannot publish changed private scores', async ({ page, demo }) => {
  const draft = seed(demo, 'rankings'); await editor(page); await page.getByRole('button', { name: `${text.title} (draft #1)`, exact: true }).click(); await review(page);
  demo.store.update(draft.id, { ...text, contentType: 'rankings', contentData: { rows: [{ team: 'Orbit', points: 999 }] } }, 1);
  await page.getByLabel('I want to publish this saved version.', { exact: true }).check(); await page.getByRole('button', { name: 'Publish reviewed version', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('changed'); expect(demo.store.displayFeed()[0].contentData.rows[0].points).toBe(0);
});
test('all eight demo concepts rotate through validated snapshots without external fetches or stale template fragments', async ({ page, demo }) => {
  const all = [{ ...text, title: 'Fictional event notice' }, { ...text, contentType: 'countdown', targetAt: demo.now() + 600000 },
    { ...text, contentType: 'hours', contentData: { rows: [{ label: 'Monday', hours: 'Closed' }] } },
    { ...text, contentType: 'rules', contentData: { rules: ['Sample rule.'] } },
    ...Object.entries(examples).map(([contentType, contentData]) => ({ ...text, title: contentType, contentType, contentData }))];
  for (const input of all) { const draft = demo.store.create(input); demo.store.publish(draft.id, 1, 0, 4); }
  const requests = []; page.on('request', (request) => requests.push(request.url()));
  await page.clock.install({ time: new Date('2040-01-01T00:00:00Z') }); await page.clock.pauseAt(new Date('2040-01-01T00:00:01Z'));
  await page.goto('/display'); await expect(page.locator('#announcement-title')).toHaveText(all[0].title);
  for (let index = 1; index < all.length; index += 1) {
    for (let step = 0; step < 6; step += 1) { demo.advance(5000); await page.clock.runFor(5000); await expect(page.getByRole('button', { name: 'Refresh published content' })).toBeEnabled(); }
    await expect(page.locator('#announcement-title')).toHaveText(all[index].title);
    if (all[index].contentType !== 'countdown') await expect(page.locator('#countdown')).toHaveText('');
  }
  await expect(page.locator('#display-information')).toContainText('Uploads NOT CONNECTED');
  expect(requests.every((url) => url.startsWith(demo.origin + '/'))).toBe(true);
  expect(requests.some((url) => /\/staff|\/auth|\/uploads|\/register|\/rss/.test(new URL(url).pathname))).toBe(false);
});
test('bad later ranking data clears the entire public list/cache until a fresh validated feed arrives', async ({ page, demo }) => {
  seed(demo, 'signup'); seed(demo, 'rankings'); await page.goto('/display'); await expect(page.locator('#display-information ol')).toBeVisible();
  await page.route('**/api/display-feed', (route) => { const payload = demo.store.displayEnvelope(); payload.items[1].contentData.rows[0].points = '0'; return route.fulfill({ contentType: 'application/json', body: JSON.stringify(payload) }); });
  await refresh(page); await expect(page.getByRole('status')).toContainText('Display unavailable'); await expect(page.locator('#display-information')).toHaveText('');
  await expect(page.getByRole('button', { name: 'Next announcement', exact: true })).toBeDisabled(); await page.unroute('**/api/display-feed'); await refresh(page);
  await expect(page.locator('#display-information ol')).toBeVisible(); await expect(page.getByRole('status')).toContainText('Rotation paused');
});
for (const kind of Object.keys(examples)) {
  for (const [width, height] of [[1920,1080], [1366,768], [1280,720], [360,800]]) {
    test(`${kind} bounded layout and literal text at ${width}x${height}`, async ({ page, demo }) => {
      const content = kind === 'rankings' ? { rows: Array.from({ length: 10 }, (_, index) => ({ team: '<b>Team</b>' + 'T'.repeat(29), points: index })) }
        : kind === 'signup' ? { steps: Array(3).fill('<b>Step</b>' + 'S'.repeat(109)) }
          : kind === 'news-placeholder' ? { headlines: Array(3).fill('<b>Sample</b>' + 'H'.repeat(107)) } : {};
      seed(demo, kind, content); await page.setViewportSize({ width, height }); await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto('/display');
      await expect(page.locator('#display-information')).toBeVisible(); expect(await page.locator('#display-information b, #display-information img, #display-information form, #display-information a').count()).toBe(0);
      if (kind === 'rankings') await expect(page.locator('#display-information tbody tr').first()).toContainText('<b>Team</b>');
      if (kind === 'news-placeholder') await expect(page.locator('#display-information')).toContainText('RSS NOT CONNECTED');
      if (kind === 'photo-placeholder') await expect(page.getByRole('img', { name: 'Illustrative placeholder only. No student photo.', exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.keyboard.press('Tab'); await expect(page.getByRole('button', { name: 'Resume rotation', exact: true })).toBeFocused();
      if (kind === 'signup' || kind === 'news-placeholder') {
        const entries = (await readContentPages(page, () => page.locator('#display-information li').allTextContents())).flat();
        expect(entries).toEqual(kind === 'signup' ? content.steps : content.headlines);
      }
      if (kind === 'rankings') {
        const rows = (await readContentPages(page, () => page.locator('#display-information tbody tr').evaluateAll((nodes) => nodes.map((node) => ({ rank: Number(node.querySelector('th').textContent), team: node.querySelector('td').textContent, points: Number(node.querySelectorAll('td')[1].textContent) }))))).flat();
        expect(rows).toEqual(content.rows.map((row, index) => ({ rank: index + 1, ...row })));
      }
    });
  }
}
test('session expiry erases numeric/structured editor defaults and saved review', async ({ page, demo }) => {
  seed(demo, 'rankings'); await editor(page); await page.getByRole('button', { name: `${text.title} (draft #1)`, exact: true }).click(); await review(page);
  demo.advance(DEMO_SESSION_MS); await page.getByLabel('I want to publish this saved version.', { exact: true }).check(); await page.getByRole('button', { name: 'Publish reviewed version', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('session ended');
  expect(await page.locator('#rankings-rows input').evaluateAll((nodes) => nodes.map((node) => node.value))).toEqual(['', '']);
  await expect(page.locator('#publication-review-information')).toHaveText('');
});
