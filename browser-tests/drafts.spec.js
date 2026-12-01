import { test as base, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/auth/password.js';
import { DEMO_SESSION_MS } from '../src/auth/demo-auth.js';

const username = 'demo-publisher';
const password = 'Synthetic editor browser password only!';
const passwordHash = await hashPassword(password);

const test = base.extend({
  demo: async ({}, use) => {
    const directory = mkdtempSync(join(tmpdir(), 'pcc-editor-browser-'));
    const filename = join(directory, 'test.sqlite');
    let clock = Date.now();
    const server = createServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const config = { username, passwordHash, sessionSecret: randomBytes(32).toString('hex'), origin };
    const makeApp = () => createApp({ demoAuth: config, draftDatabasePath: filename, now: () => clock });
    let app = makeApp();
    server.on('request', (request, response) => app(request, response));
    try {
      await use({
        origin, advance: (ms) => { clock += ms; },
        restart: () => { app.locals.closeResources(); app = makeApp(); },
      });
    } finally {
      app.locals.closeResources();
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

test.use({ timezoneId: 'America/Denver' });

async function openEditor(page) {
  await page.goto('/auth/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
  await page.getByLabel('Demo username', { exact: true }).fill(username);
  await page.getByLabel('Demo password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('link', { name: 'Open announcement drafts', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Announcement drafts', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save draft', exact: true })).toBeEnabled();
}
async function createDraft(page, title = 'Synthetic event', body = 'Fictional announcement.') {
  await page.getByLabel('Title', { exact: true }).fill(title);
  await page.getByLabel('Announcement text', { exact: true }).fill(body);
  const written = page.waitForResponse((response) => response.request().method() === 'POST'
    && response.url().endsWith('/staff/api/drafts'));
  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  expect((await written).status()).toBe(201);
  await expect(page.getByRole('status')).toHaveText('Draft saved. Not published.');
}

async function saveChanges(page) {
  const written = page.waitForResponse((response) => response.request().method() === 'PUT'
    && /\/staff\/api\/drafts\/\d+$/.test(response.url()));
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  expect((await written).status()).toBe(200);
  await expect(page.getByRole('status')).toHaveText('Draft saved. Not published.');
}

async function savedDrafts(page) {
  return (await (await page.request.get('/staff/api/drafts')).json()).drafts;
}

test('anonymous editor navigation returns to sign in and actual API writes are denied', async ({ page }) => {
  await page.goto('/staff/drafts');
  await expect(page).toHaveURL(/\/auth\/sign-in$/);
  expect((await page.request.get('/staff/api/drafts')).status()).toBe(401);
  const status = await page.evaluate(async () => {
    const token = (await (await fetch('/auth/csrf')).json()).csrfToken;
    return (await fetch('/staff/api/drafts', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': token },
      body: JSON.stringify({ title: 'Unauthorized', body: 'Must not be saved.' }),
    })).status;
  });
  expect(status).toBe(401);
});

test('configured publisher can create/edit a scheduled draft without publishing it', async ({ page }) => {
  await openEditor(page);
  await expect(page.getByText('No drafts saved yet.', { exact: true })).toBeVisible();
  const publicBefore = await (await page.request.get('/')).text();
  await page.getByLabel('Starts at (UTC)', { exact: true }).fill('2026-12-01T20:30');
  await page.getByLabel('Ends at (UTC)', { exact: true }).fill('2026-12-01T21:30');
  await createDraft(page);
  let [saved] = await savedDrafts(page);
  expect(saved.startsAt).toBe(Date.parse('2026-12-01T20:30:00.000Z'));
  expect(saved.endsAt).toBe(Date.parse('2026-12-01T21:30:00.000Z'));
  expect(saved.version).toBe(1);
  expect(saved).not.toHaveProperty('published');
  await page.getByLabel('Title', { exact: true }).fill('Edited event');
  await page.getByLabel('Announcement text', { exact: true }).fill('Saved edited text.');
  await saveChanges(page);
  [saved] = await savedDrafts(page);
  expect(saved.version).toBe(2);
  expect(saved.title).toBe('Edited event');
  expect(await (await page.request.get('/')).text()).toBe(publicBefore);
  expect((await page.request.get('/display/feed')).status()).toBe(404);
  await page.reload();
  await page.getByRole('button', { name: 'Edited event (draft #1)', exact: true }).click();
  await expect(page.getByLabel('Announcement text', { exact: true })).toHaveValue('Saved edited text.');
  await expect(page.locator('#draft-version')).toContainText('loaded version 2');
});

test('a fresh app instance loses login but retains saved drafts and edits', async ({ page, demo }) => {
  await openEditor(page);
  await createDraft(page);
  await page.getByLabel('Announcement text', { exact: true }).fill('Persist across app restart.');
  await saveChanges(page);
  demo.restart();
  await page.reload();
  await expect(page).toHaveURL(/\/auth\/sign-in$/);
  await openEditor(page);
  await page.getByRole('button', { name: 'Synthetic event (draft #1)', exact: true }).click();
  await expect(page.getByLabel('Announcement text', { exact: true })).toHaveValue('Persist across app restart.');
  expect((await savedDrafts(page))[0].version).toBe(2);
});

test('HTML-looking titles and text remain literal in both list and form', async ({ page }) => {
  await openEditor(page);
  const title = '<img src=x onerror=alert(1)>';
  const body = '</textarea><script>alert("not executable")</script>';
  await createDraft(page, title, body);
  await expect(page.locator('#draft-list img')).toHaveCount(0);
  await expect(page.locator('#draft-body')).toHaveValue(body);
  await page.getByRole('button', { name: `${title} (draft #1)`, exact: true }).click();
  await expect(page.locator('#draft-body')).toHaveValue(body);
  await expect(page.locator('#editor-workspace script')).toHaveCount(0);
  expect((await savedDrafts(page))[0].body).toBe(body);
});

test('two-tab conflict preserves typed text and requires deliberate reload before another save', async ({ page, context }) => {
  await openEditor(page);
  await createDraft(page);
  const other = await context.newPage();
  await other.goto('/staff/drafts');
  await other.getByRole('button', { name: 'Synthetic event (draft #1)', exact: true }).click();
  await other.getByLabel('Announcement text', { exact: true }).fill('Stale tab typed text.');
  await page.getByLabel('Announcement text', { exact: true }).fill('Newer saved text.');
  await saveChanges(page);
  await other.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(other.getByRole('alert')).toContainText('changed in another tab');
  await expect(other.getByLabel('Announcement text', { exact: true })).toHaveValue('Stale tab typed text.');
  expect((await savedDrafts(page))[0].body).toBe('Newer saved text.');
  await other.getByRole('button', { name: 'Reload saved version', exact: true }).click();
  await expect(other.getByLabel('Announcement text', { exact: true })).toHaveValue('Newer saved text.');
  await other.getByLabel('Announcement text', { exact: true }).fill('Reviewed follow-up edit.');
  await saveChanges(other);
  expect((await savedDrafts(page))[0].version).toBe(3);
});

test('invalid UTC schedule keeps previous saved data and preserves typed edits', async ({ page }) => {
  await openEditor(page);
  await createDraft(page);
  await page.getByLabel('Announcement text', { exact: true }).fill('Unsaved text stays in the form.');
  await page.getByLabel('Starts at (UTC)', { exact: true }).fill('2026-12-02T20:30');
  await page.getByLabel('Ends at (UTC)', { exact: true }).fill('2026-12-01T20:30');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('End must be later than start.');
  await expect(page.getByLabel('Announcement text', { exact: true })).toHaveValue('Unsaved text stays in the form.');
  const [saved] = await savedDrafts(page);
  expect(saved.version).toBe(1);
  expect(saved.body).toBe('Fictional announcement.');
});

test('expired session cannot save and clears visible unsaved content', async ({ page, demo }) => {
  await page.clock.install();
  await openEditor(page);
  await createDraft(page);
  await page.getByLabel('Announcement text', { exact: true }).fill('Must not save after expiry.');
  demo.advance(DEMO_SESSION_MS);
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Your session ended');
  await expect(page.locator('#editor-workspace')).toBeHidden();
  await expect(page.locator('#draft-body')).toHaveValue('');
  expect((await page.request.get('/staff/api/drafts')).status()).toBe(401);
  await openEditor(page);
  expect((await savedDrafts(page))[0].body).toBe('Fictional announcement.');
});

test('read connection loss retains typed text only in the tab until access is reverified', async ({ page }) => {
  await openEditor(page);
  await createDraft(page);
  await page.getByLabel('Announcement text', { exact: true }).fill('Retained unsaved edits.');
  const fail = (route) => route.abort('failed');
  await page.route('**/staff/api/drafts', fail);
  await page.getByRole('button', { name: 'Refresh list', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Connection interrupted');
  await expect(page.locator('#editor-workspace')).toBeHidden();
  await page.unroute('**/staff/api/drafts', fail);
  await page.getByRole('button', { name: 'Reconnect and reload', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Retained edits have not been saved');
  await expect(page.getByLabel('Announcement text', { exact: true })).toHaveValue('Retained unsaved edits.');
  expect((await savedDrafts(page))[0].body).toBe('Fictional announcement.');
  expect(await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length })))
    .toEqual({ local: 0, session: 0 });
});

test('lost create response requires inspecting saved data before any duplicate retry', async ({ page }) => {
  await openEditor(page);
  await page.getByLabel('Title', { exact: true }).fill('Unconfirmed create');
  await page.getByLabel('Announcement text', { exact: true }).fill('Saved on server, response lost.');
  const loseResponse = async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    await route.fetch();
    await route.abort('failed');
  };
  await page.route('**/staff/api/drafts', loseResponse);
  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Save result is unconfirmed');
  await page.unroute('**/staff/api/drafts', loseResponse);
  await page.getByRole('button', { name: 'Reconnect and reload', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Previous save result is unknown');
  await expect(page.getByRole('button', { name: 'Save draft', exact: true })).toBeDisabled();
  expect((await savedDrafts(page)).length).toBe(1);
  await page.getByRole('button', { name: 'Unconfirmed create (draft #1)', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save changes', exact: true })).toBeEnabled();
  expect((await savedDrafts(page)).length).toBe(1);
});

test('editor sign out revokes access without deleting saved drafts', async ({ page }) => {
  await openEditor(page);
  await createDraft(page);
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL(/\/auth\/sign-in$/);
  expect((await page.request.get('/staff/api/drafts')).status()).toBe(401);
  await openEditor(page);
  expect((await savedDrafts(page)).length).toBe(1);
});

test('narrow reduced-motion editor preserves focus and avoids horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openEditor(page);
  await page.getByRole('button', { name: 'New draft', exact: true }).click();
  await expect(page.getByLabel('Title', { exact: true })).toBeFocused();
  await page.keyboard.type('Narrow viewport draft');
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Announcement text', { exact: true })).toBeFocused();
  await page.keyboard.type('Synthetic narrow-screen text.');
  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Draft saved. Not published.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('a new save replaces the previous success message until its actual response arrives', async ({ page }) => {
  await openEditor(page);
  await createDraft(page);
  await page.getByLabel('Announcement text', { exact: true }).fill('Delayed update.');
  let release;
  const paused = new Promise((resolve) => { release = resolve; });
  await page.route('**/staff/api/drafts/1', async (route) => {
    if (route.request().method() === 'PUT') await paused;
    await route.continue();
  });
  try {
    await page.getByRole('button', { name: 'Save changes', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Saving draft…');
    await expect(page.getByRole('button', { name: 'Save changes', exact: true })).toBeDisabled();
    expect((await savedDrafts(page))[0].version).toBe(1);
  } finally { release(); }
  await expect(page.getByRole('status')).toHaveText('Draft saved. Not published.');
  expect((await savedDrafts(page))[0].version).toBe(2);
});

test('background session verification does not disable focused draft inputs', async ({ page }) => {
  await page.clock.install();
  await openEditor(page);
  await page.getByLabel('Announcement text', { exact: true }).fill('Keep my typing focus.');
  const checked = page.waitForResponse((response) => response.url().endsWith('/auth/session'));
  await page.clock.fastForward(60_000);
  await checked;
  await expect(page.getByLabel('Announcement text', { exact: true })).toBeFocused();
  await expect(page.getByLabel('Announcement text', { exact: true })).toBeEnabled();
  await expect(page.getByLabel('Announcement text', { exact: true })).toHaveValue('Keep my typing focus.');
});

test('an unrepresentable saved schedule cannot partially change a different draft’s typed fields', async ({ page }) => {
  await openEditor(page);
  await createDraft(page);
  await page.getByLabel('Announcement text', { exact: true }).fill('Previous unsaved text.');
  await page.getByLabel('Starts at (UTC)', { exact: true }).fill('2026-12-01T20:30');
  const created = await page.evaluate(async () => {
    const token = (await (await fetch('/auth/csrf')).json()).csrfToken;
    return (await fetch('/staff/api/drafts', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': token },
      body: JSON.stringify({ title: 'Unrepresentable schedule', body: 'Synthetic edge case.', startsAt: -8640000000000000 }),
    })).status;
  });
  expect(created).toBe(201);
  await page.getByRole('button', { name: 'Refresh list', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('List refreshed');
  await page.getByRole('button', { name: 'Unrepresentable schedule (draft #2)', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('previous draft and typed fields are unchanged');
  await expect(page.getByRole('heading', { name: 'Edit draft #1', exact: true })).toBeVisible();
  await expect(page.getByLabel('Announcement text', { exact: true })).toHaveValue('Previous unsaved text.');
  await expect(page.getByLabel('Starts at (UTC)', { exact: true })).toHaveValue('2026-12-01T20:30');
});
