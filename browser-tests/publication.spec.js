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
const password = 'Synthetic publication browser password only!';
const passwordHash = await hashPassword(password);
const test = base.extend({
  demo: async ({}, use) => {
    const directory = mkdtempSync(join(tmpdir(), 'pcc-publication-browser-'));
    const server = createServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    let now = Date.now();
    const configuration = { username, passwordHash, sessionSecret: randomBytes(32).toString('hex'), origin };
    const makeApp = () => createApp({
      demoAuth: configuration, draftDatabasePath: join(directory, 'test.sqlite'), now: () => now,
    });
    let app = makeApp();
    server.on('request', (request, response) => app(request, response));
    try {
      await use({ origin, now: () => now, advance: (ms) => { now += ms; },
        restart: () => { app.locals.closeResources(); app = makeApp(); } });
    } finally {
      app.locals.closeResources();
      await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
      rmSync(directory, { recursive: true, force: true });
    }
  },
  baseURL: async ({ demo }, use) => { await use(demo.origin); },
  publicApi: async ({ playwright, demo }, use) => {
    const anonymous = await playwright.request.newContext({ baseURL: demo.origin });
    try { await use(anonymous); } finally { await anonymous.dispose(); }
  },
  page: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await use(page);
    expect(errors).toEqual([]);
  },
});

async function openEditor(page) {
  await page.goto('/auth/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
  await page.getByLabel('Demo username', { exact: true }).fill(username);
  await page.getByLabel('Demo password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('link', { name: 'Open announcement drafts', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save draft', exact: true })).toBeEnabled();
}
async function createDraft(page, title = 'Snapshot A', body = 'Saved copy A.') {
  await page.getByLabel('Title', { exact: true }).fill(title);
  await page.getByLabel('Announcement text', { exact: true }).fill(body);
  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Draft saved. Not published.');
}
async function review(page) {
  await page.getByRole('button', { name: 'Review publication', exact: true }).click();
  await expect(page.locator('#publication-review')).toBeVisible();
  await page.getByLabel('I want to publish this saved version.', { exact: true }).check();
}
async function publish(page) {
  await review(page);
  const written = page.waitForResponse((response) => response.url().endsWith('/publish') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Publish reviewed version', exact: true }).click();
  expect((await written).status()).toBe(200);
  await expect(page.getByRole('status')).toContainText('published as a separate copy');
}
async function feed(publicApi) { return (await (await publicApi.get('/api/display-feed')).json()).items; }
async function state(page) { return (await (await page.request.get('/staff/api/drafts/1/publication')).json()); }
async function withdraw(page, accept = true) {
  page.once('dialog', (dialog) => accept ? dialog.accept() : dialog.dismiss());
  await page.getByRole('button', { name: 'Withdraw published copy', exact: true }).click();
}

test('publication requires saved review and unchecked-by-default consent; reviewing alone exposes nothing', async ({ page, publicApi }) => {
  await openEditor(page);
  await expect(page.locator('#publication-panel')).toBeHidden();
  await createDraft(page);
  expect(await feed(publicApi)).toEqual([]);
  await page.getByRole('button', { name: 'Review publication', exact: true }).click();
  await expect(page.locator('#publication-review-title')).toHaveText('Snapshot A');
  await expect(page.locator('#publication-review-body')).toHaveText('Saved copy A.');
  await expect(page.getByLabel('I want to publish this saved version.', { exact: true })).not.toBeChecked();
  await expect(page.getByRole('button', { name: 'Publish reviewed version', exact: true })).toBeDisabled();
  expect(await feed(publicApi)).toEqual([]);
  await page.getByLabel('I want to publish this saved version.', { exact: true }).check();
  await page.getByRole('button', { name: 'Publish reviewed version', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('published as a separate copy');
  const [item] = await feed(publicApi);
  expect(item.title).toBe('Snapshot A');
  expect(Object.keys(item).sort()).toEqual(['body', 'endsAt', 'id', 'startsAt', 'title']);
  expect((await state(page)).publicationVersion).toBe(1);
});

test('saving new edits leaves the public copy untouched until deliberate republish', async ({ page, publicApi }) => {
  await openEditor(page); await createDraft(page); await publish(page);
  const before = await feed(publicApi);
  await page.getByLabel('Title', { exact: true }).fill('Private draft B');
  await page.getByLabel('Announcement text', { exact: true }).fill('Private copy B.');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Draft saved. Not published.');
  expect(await feed(publicApi)).toEqual(before);
  await expect(page.locator('#publication-status')).toContainText('Current draft version 2 has not replaced that copy');
  await publish(page);
  const [after] = await feed(publicApi);
  expect(after.id).toBe(before[0].id);
  expect(after.body).toBe('Private copy B.');
  expect((await state(page)).sourceVersion).toBe(2);
});

test('unsaved edits cannot be reviewed and typing invalidates an earlier confirmed review', async ({ page, publicApi }) => {
  await openEditor(page); await createDraft(page);
  await page.getByLabel('Announcement text', { exact: true }).fill('Unsaved private text.');
  await page.getByRole('button', { name: 'Review publication', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Save or reload your typed changes');
  await expect(page.locator('#publication-review')).toBeHidden();
  expect(await feed(publicApi)).toEqual([]);
  await page.getByRole('button', { name: 'Reload saved version', exact: true }).click();
  await expect(page.getByLabel('Announcement text', { exact: true })).toHaveValue('Saved copy A.');
  await review(page);
  await page.getByLabel('Title', { exact: true }).fill('Typed after review');
  await expect(page.locator('#publication-review')).toBeHidden();
  await expect(page.locator('#confirm-publication')).toBeDisabled();
  expect(await feed(publicApi)).toEqual([]);
});

test('stale review cannot publish changes saved in another tab', async ({ page, context, publicApi }) => {
  await openEditor(page); await createDraft(page); await review(page);
  const other = await context.newPage();
  await other.goto('/staff/drafts');
  await other.getByRole('button', { name: 'Snapshot A (draft #1)', exact: true }).click();
  await other.getByLabel('Announcement text', { exact: true }).fill('Unreviewed newer version.');
  await other.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(other.getByRole('status')).toHaveText('Draft saved. Not published.');
  await page.getByRole('button', { name: 'Publish reviewed version', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Draft or publication changed');
  await expect(page.getByLabel('Announcement text', { exact: true })).toHaveValue('Saved copy A.');
  expect(await feed(publicApi)).toEqual([]);
  expect((await state(page)).publicationVersion).toBe(0);
});

test('stale withdrawal cannot remove a newer publication from another tab', async ({ page, context, publicApi }) => {
  await openEditor(page); await createDraft(page); await publish(page);
  const other = await context.newPage();
  await other.goto('/staff/drafts');
  await other.getByRole('button', { name: 'Snapshot A (draft #1)', exact: true }).click();
  await expect(other.getByRole('button', { name: 'Withdraw published copy', exact: true })).toBeEnabled();
  await publish(page); // Same draft, explicitly newer publication version.
  await withdraw(other);
  await expect(other.getByRole('alert')).toContainText('Draft or publication changed');
  expect((await feed(publicApi)).length).toBe(1);
  expect((await state(page)).publicationVersion).toBe(2);
});

test('withdrawal asks for confirmation and never saves dirty private text', async ({ page, publicApi }) => {
  await openEditor(page); await createDraft(page); await publish(page);
  await page.getByLabel('Announcement text', { exact: true }).fill('Unsaved text must stay unsaved.');
  await withdraw(page, false);
  expect((await feed(publicApi)).length).toBe(1);
  expect((await state(page)).publicationVersion).toBe(1);
  await withdraw(page);
  await expect(page.getByRole('status')).toHaveText('Published copy withdrawn. The private draft is unchanged.');
  expect(await feed(publicApi)).toEqual([]);
  await expect(page.getByLabel('Announcement text', { exact: true })).toHaveValue('Unsaved text must stay unsaved.');
  const stored = await (await page.request.get('/staff/api/drafts/1')).json();
  expect(stored.body).toBe('Saved copy A.');
  expect(stored.version).toBe(1);
  expect(stored.publication.publicationVersion).toBe(2);
});

test('lost publish response requires status inspection and cannot automatically publish twice', async ({ page, publicApi }) => {
  await openEditor(page); await createDraft(page); await review(page);
  const lose = async (route) => { await route.fetch(); await route.abort('failed'); };
  await page.route('**/staff/api/drafts/1/publish', lose);
  await page.getByRole('button', { name: 'Publish reviewed version', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Publication result is unconfirmed');
  expect((await feed(publicApi)).length).toBe(1);
  await page.unroute('**/staff/api/drafts/1/publish', lose);
  await page.getByRole('button', { name: 'Reconnect and reload', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Publication result is unknown');
  await expect(page.getByRole('button', { name: 'Review publication', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Refresh publication status', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Publication status refreshed');
  await expect(page.getByRole('button', { name: 'Review publication', exact: true })).toBeEnabled();
  expect((await state(page)).publicationVersion).toBe(1);
  expect((await feed(publicApi)).length).toBe(1);
});

test('lost withdrawal response is not retried and refreshed state remains withdrawn', async ({ page, publicApi }) => {
  await openEditor(page); await createDraft(page); await publish(page);
  const lose = async (route) => { await route.fetch(); await route.abort('failed'); };
  await page.route('**/staff/api/drafts/1/withdraw', lose);
  await withdraw(page);
  await expect(page.getByRole('alert')).toContainText('Publication result is unconfirmed');
  expect(await feed(publicApi)).toEqual([]);
  await page.unroute('**/staff/api/drafts/1/withdraw', lose);
  await page.getByRole('button', { name: 'Reconnect and reload', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Publication result is unknown');
  await page.getByRole('button', { name: 'Refresh publication status', exact: true }).click();
  await expect(page.locator('#publication-status')).toContainText('Published copy withdrawn');
  await expect(page.getByRole('button', { name: 'Withdraw published copy', exact: true })).toBeDisabled();
  expect((await state(page)).publicationVersion).toBe(2);
});

test('a published future window enters/exits the anonymous feed on server-clock boundaries', async ({ page, demo, publicApi }) => {
  await openEditor(page);
  const start = demo.now() + 60_000;
  const end = start + 60_000;
  await page.getByLabel('Starts at (UTC)', { exact: true }).fill(new Date(start).toISOString().slice(0, -1));
  await page.getByLabel('Ends at (UTC)', { exact: true }).fill(new Date(end).toISOString().slice(0, -1));
  await createDraft(page); await publish(page);
  expect((await state(page)).isPublished).toBe(true);
  expect(await feed(publicApi)).toEqual([]);
  demo.advance(60_000); expect((await feed(publicApi)).length).toBe(1);
  demo.advance(60_000); expect(await feed(publicApi)).toEqual([]);
});

test('snapshot and withdrawn state persist across fresh app instances without retaining login', async ({ page, demo, publicApi }) => {
  await openEditor(page); await createDraft(page); await publish(page);
  const before = await feed(publicApi);
  demo.restart();
  expect(await feed(publicApi)).toEqual(before);
  await page.reload();
  await expect(page).toHaveURL(/\/auth\/sign-in$/);
  await openEditor(page);
  await page.getByRole('button', { name: 'Snapshot A (draft #1)', exact: true }).click();
  await expect(page.locator('#publication-status')).toContainText('is published');
  await withdraw(page);
  await expect(page.getByRole('status')).toContainText('Published copy withdrawn');
  demo.restart();
  expect(await feed(publicApi)).toEqual([]);
});

test('review renders hostile-looking text literally and JSON feed never becomes an HTML renderer', async ({ page, publicApi }) => {
  await openEditor(page);
  const title = '<img src=x onerror=alert(1)>';
  const body = '</p><script>window.injected=true</script>';
  await createDraft(page, title, body); await review(page);
  await expect(page.locator('#publication-review-title')).toHaveText(title);
  await expect(page.locator('#publication-review-body')).toHaveText(body);
  await expect(page.locator('#publication-review img, #publication-review script')).toHaveCount(0);
  await page.getByRole('button', { name: 'Publish reviewed version', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('published as a separate copy');
  const response = await publicApi.get('/api/display-feed');
  expect(response.headers()['content-type']).toContain('application/json');
  expect((await response.json()).items[0].body).toBe(body);
  expect(await page.evaluate(() => window.injected)).toBeUndefined();
});

test('expired staff session cannot confirm an earlier review or expose its draft', async ({ page, demo, publicApi }) => {
  await page.clock.install();
  await openEditor(page); await createDraft(page); await review(page);
  demo.advance(DEMO_SESSION_MS);
  await page.getByRole('button', { name: 'Publish reviewed version', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Your session ended');
  await expect(page.locator('#editor-workspace')).toBeHidden();
  await expect(page.locator('#publication-review-body')).toBeEmpty();
  expect(await feed(publicApi)).toEqual([]);
});

test('a mismatched success response cannot falsely confirm publication of a different saved version', async ({ page, publicApi }) => {
  await openEditor(page); await createDraft(page); await review(page);
  await page.route('**/staff/api/drafts/1/publish', (route) => route.fulfill({
    json: { isPublished: true, sourceVersion: 99, publicationVersion: 1 },
  }));
  await page.getByRole('button', { name: 'Publish reviewed version', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Publication result is unconfirmed');
  expect(await feed(publicApi)).toEqual([]);
  await page.unroute('**/staff/api/drafts/1/publish');
  await page.getByRole('button', { name: 'Reconnect and reload', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Publication result is unknown');
  await page.getByRole('button', { name: 'Refresh publication status', exact: true }).click();
  await expect(page.locator('#publication-status')).toContainText('No published copy');
});

test('keyboard consent and confirmation fit a narrow reduced-motion editor', async ({ page, publicApi }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openEditor(page); await createDraft(page);
  await page.getByRole('button', { name: 'Review publication', exact: true }).click();
  await expect(page.getByLabel('I want to publish this saved version.', { exact: true })).toBeFocused();
  await page.keyboard.press('Space');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Publish reviewed version', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toContainText('published as a separate copy');
  expect((await feed(publicApi)).length).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
