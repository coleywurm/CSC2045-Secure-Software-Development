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
const username = 'synthetic-manager'; const password = 'Synthetic management browser password only!';
const passwordHash = await hashPassword(password);
const text = { title: 'Fictional item', body: 'Public content.', startsAt: null, endsAt: null };
const test = base.extend({
  demo: async ({}, use) => {
    const dir = mkdtempSync(join(tmpdir(), 'pcc-management-browser-')); const filename = join(dir, 'test.sqlite');
    const server = createServer(); await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.address().port}`; let now = Date.now();
    const app = createApp({ demoAuth: { username, passwordHash, sessionSecret: randomBytes(32).toString('hex'), origin }, draftDatabasePath: filename, now: () => now });
    const store = new AnnouncementDraftStore({ filename, now: () => now }); server.on('request', app);
    try { await use({ origin, store, advance: (ms) => { now += ms; }, now: () => now }); }
    finally { store.close(); app.locals.closeResources(); await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }); rmSync(dir, { force: true, recursive: true }); }
  },
  baseURL: async ({ demo }, use) => { await use(demo.origin); },
  page: async ({ page }, use) => { const errors = []; page.on('pageerror', (error) => errors.push(error.message)); await use(page); expect(errors).toEqual([]); },
});
function seed(demo, title = text.title, extra = {}, publish = true) {
  const d = demo.store.create({ ...text, title, ...extra }); if (publish) demo.store.publish(d.id, 1, 0, 4); return d;
}
function expected(store, id) { return { version: store.get(id).version, publicationVersion: store.publicationStatus(id).publicationVersion, managementVersion: store.managementStatus(id).managementVersion }; }
async function login(page) {
  await page.goto('/auth/sign-in'); await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
  await page.getByLabel('Demo username', { exact: true }).fill(username); await page.getByLabel('Demo password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('link', { name: 'Open announcement drafts', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save draft', exact: true })).toBeEnabled();
}
async function manager(page) { await login(page); await page.getByRole('link', { name: 'Playlist ordering and archive', exact: true }).click(); await expect(page.locator('#manage-message')).toContainText('Saved management page loaded'); }
async function choose(page, title = text.title) { await page.locator('#manage-list button').filter({ hasText: title }).click(); await expect(page.locator('#manage-selected')).toBeVisible(); }
async function refreshDisplay(page) { await page.getByRole('button', { name: 'Refresh published content', exact: true }).click(); await expect(page.getByRole('button', { name: 'Refresh published content', exact: true })).toBeEnabled(); }
async function archive(page) { page.once('dialog', (d) => d.accept()); await page.getByRole('button', { name: 'Archive saved record…', exact: true }).click(); await expect(page.locator('#manage-message')).toContainText('Record archived'); }
async function archivedView(page) { await page.getByLabel('View', { exact: true }).selectOption('true'); await expect(page.locator('#manage-page-note')).toContainText('Archived'); }
async function publish(page) {
  await page.getByRole('button', { name: 'Review publication', exact: true }).click();
  await expect(page.getByLabel('I want to publish this saved version.', { exact: true })).not.toBeChecked();
  await page.getByLabel('I want to publish this saved version.', { exact: true }).check();
  await page.getByRole('button', { name: 'Publish reviewed version', exact: true }).click();
  await expect(page.locator('#editor-message')).toContainText('published as a separate copy');
}
test('real two-context priority/archive/restore/review keeps private edits out of snapshots', async ({ page, browser, demo }) => {
  seed(demo, 'First'); const second = seed(demo, 'Second');
  demo.store.update(second.id, { ...text, title: 'Private new title', body: 'Private revised body.' }, 1);
  const context = await browser.newContext({ baseURL: demo.origin });
  try {
    const staff = await context.newPage(); await manager(staff);
    await page.goto('/display'); await expect(page.locator('#announcement-title')).toHaveText('First');
    await choose(staff, 'First'); await staff.getByLabel('Display priority (lower first)', { exact: true }).fill('20');
    await expect(staff.getByText('without republishing content', { exact: true })).toBeVisible();
    expect(demo.store.managementStatus(1).displayPriority).toBe(1); // No autoapply on typing/blur.
    await staff.getByRole('button', { name: 'Apply display priority', exact: true }).click(); await expect(staff.locator('#manage-message')).toContainText('Display priority applied');
    await choose(staff, 'Private new title'); await expect(staff.locator('#manage-public')).toContainText('Last public snapshot title: Second');
    await staff.getByText('Read retained private content (not a public preview)', { exact: true }).click(); await expect(staff.locator('#manage-body')).toHaveText('Private revised body.');
    await refreshDisplay(page); await expect(page.locator('#announcement-title')).toHaveText('First'); // Stable selected UUID.
    await page.getByRole('button', { name: 'Next announcement', exact: true }).click(); await expect(page.locator('#announcement-title')).toHaveText('Second');
    await expect(page.locator('#announcement-body')).toHaveText(text.body);
    await archive(staff); await refreshDisplay(page); await expect(page.locator('#announcement-title')).toHaveText('First');
    await archivedView(staff); await choose(staff, 'Private new title'); await expect(staff.getByLabel('Display priority (lower first)', { exact: true })).toBeDisabled();
    await staff.getByRole('button', { name: 'Restore private draft', exact: true }).click(); await expect(staff.locator('#manage-message')).toContainText('Nothing republished');
    await refreshDisplay(page); await expect(page.locator('#display-status')).toContainText('1 of 1');
    await staff.getByRole('link', { name: 'Private draft editor', exact: true }).click();
    await staff.getByRole('button', { name: 'Private new title (draft #2)', exact: true }).click(); await publish(staff);
    await refreshDisplay(page); await page.getByRole('button', { name: 'Next announcement', exact: true }).click();
    await expect(page.locator('#announcement-title')).toHaveText('Private new title'); await expect(page.locator('#announcement-body')).toHaveText('Private revised body.');
  } finally { await context.close(); }
});
test('archive confirmation can be cancelled and never publishes an unpublished record', async ({ page, demo }) => {
  seed(demo, text.title, {}, false); await manager(page); await choose(page);
  page.once('dialog', async (dialog) => { expect(dialog.message()).toContain('no active public snapshot'); await dialog.dismiss(); });
  await page.getByRole('button', { name: 'Archive saved record…', exact: true }).click(); expect(demo.store.managementStatus(1).isArchived).toBe(false);
  await archive(page); expect(demo.store.publicationStatus(1).publicationVersion).toBe(0);
  await archivedView(page); await choose(page); await page.getByRole('button', { name: 'Restore private draft', exact: true }).click();
  await expect(page.locator('#manage-message')).toContainText('Nothing republished'); expect(demo.store.displayFeed()).toEqual([]);
});
test('numeric blank is rejected by native and JS checks, integer boundaries apply only explicitly', async ({ page, demo }) => {
  seed(demo); await manager(page); await choose(page); const control = page.getByLabel('Display priority (lower first)', { exact: true });
  await control.fill(''); await page.getByRole('button', { name: 'Apply display priority', exact: true }).click();
  expect(await control.evaluate((node) => node.validity.valueMissing)).toBe(true);
  await page.locator('#manage-priority-form').evaluate((node) => node.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
  await expect(page.getByRole('alert')).toContainText('blank is not a priority'); expect(demo.store.managementStatus(1).managementVersion).toBe(1);
  for (const value of ['999999', '1']) {
    await control.fill(value); await page.getByRole('button', { name: 'Apply display priority', exact: true }).click();
    await expect(page.locator('#manage-message')).toContainText('Display priority applied'); expect(demo.store.managementStatus(1).displayPriority).toBe(Number(value));
  }
});
test('keyset active/archive views page to older records and back', async ({ page, demo }) => {
  for (let i = 1; i <= 205; i++) seed(demo, `Record ${String(i).padStart(3, '0')}`, {}, false);
  await manager(page); await expect(page.locator('#manage-list button')).toHaveCount(100); await expect(page.getByRole('button', { name: 'Previous page', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Next page', exact: true }).click(); await expect(page.locator('#manage-page-note')).toContainText('after ID 100');
  await page.getByRole('button', { name: 'Next page', exact: true }).click(); await expect(page.locator('#manage-list button')).toHaveCount(5);
  await expect(page.getByRole('button', { name: 'Next page', exact: true })).toBeDisabled(); await choose(page, 'Record 205'); await archive(page);
  await page.getByRole('button', { name: 'Previous page', exact: true }).click(); await expect(page.locator('#manage-page-note')).toContainText('after ID 100');
  await archivedView(page); await expect(page.locator('#manage-list button')).toHaveCount(1); await choose(page, 'Record 205');
});
test('older records outside the editor cap can be opened read-only, restored and freshly reviewed', async ({ page, demo }) => {
  const first = seed(demo, 'Old retained record', {}, false);
  for (let i = 0; i < 101; i++) seed(demo, `Newer record ${i}`, {}, false);
  expect(demo.store.list().some((d) => d.id === first.id)).toBe(false);
  demo.store.manage(first.id, 'archive', expected(demo.store, first.id));
  await manager(page); await archivedView(page); await choose(page, 'Old retained record');
  await page.getByRole('link', { name: 'Open this saved record in the draft editor', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Edit draft #1', exact: true })).toBeVisible();
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Old retained record');
  await expect(page.getByRole('button', { name: 'Save changes', exact: true })).toBeDisabled();
  await page.getByRole('link', { name: 'Playlist ordering and archive', exact: true }).click();
  await archivedView(page); await choose(page, 'Old retained record'); await page.getByRole('button', { name: 'Restore private draft', exact: true }).click();
  await expect(page.locator('#manage-message')).toContainText('Nothing republished');
  await page.getByLabel('View', { exact: true }).selectOption('false'); await choose(page, 'Old retained record');
  await page.getByRole('link', { name: 'Open this saved record in the draft editor', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Edit draft #1', exact: true })).toBeVisible();
  await publish(page); expect(demo.store.displayFeed()[0].title).toBe('Old retained record');
});
test('dirty content requires explicit discard before leaving editor for management', async ({ page, demo }) => {
  seed(demo); await login(page); await page.getByRole('button', { name: `${text.title} (draft #1)`, exact: true }).click();
  await page.getByLabel('Announcement text', { exact: true }).fill('Unsaved private body.');
  page.once('dialog', (d) => d.dismiss()); await page.getByRole('link', { name: 'Playlist ordering and archive', exact: true }).click();
  await expect(page.getByLabel('Announcement text', { exact: true })).toHaveValue('Unsaved private body.');
  page.once('dialog', (d) => d.accept()); await page.getByRole('link', { name: 'Playlist ordering and archive', exact: true }).click();
  await expect(page.locator('#manage-message')).toContainText('Saved management page loaded'); expect(demo.store.get(1).body).toBe(text.body);
});
test('unapplied priority cannot be overwritten by record selection or refresh without discard', async ({ page, demo }) => {
  seed(demo, 'First'); seed(demo, 'Second'); await manager(page); await choose(page, 'First');
  await page.getByLabel('Display priority (lower first)', { exact: true }).fill('37');
  page.once('dialog', (d) => d.dismiss()); await page.locator('#manage-list button').filter({ hasText: 'Second' }).click();
  await expect(page.locator('#manage-heading')).toHaveText('Saved record #1');
  page.once('dialog', (d) => d.dismiss()); await page.getByRole('button', { name: 'Refresh page', exact: true }).click();
  await expect(page.getByLabel('Display priority (lower first)', { exact: true })).toHaveValue('37');
  page.once('dialog', (d) => d.accept()); await choose(page, 'Second'); await expect(page.getByLabel('Display priority (lower first)', { exact: true })).toHaveValue('1');
});
test('stale management revisions fail closed after concurrent publication', async ({ page, demo }) => {
  seed(demo); await manager(page); await choose(page); demo.store.publish(1, 1, 1);
  page.once('dialog', (d) => d.accept()); await page.getByRole('button', { name: 'Archive saved record…', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Record changed');
  await expect(page.locator('#manage-selected')).toBeHidden(); await expect(page.locator('#manage-list')).toHaveText('');
  expect(demo.store.managementStatus(1).isArchived).toBe(false);
  await page.getByRole('button', { name: 'Reconnect and reload', exact: true }).click(); await choose(page); await archive(page);
});
test('archiving invalidates an old editor review and makes reload read-only until restoration', async ({ page, demo }) => {
  seed(demo); await login(page); await page.getByRole('button', { name: `${text.title} (draft #1)`, exact: true }).click();
  await page.getByRole('button', { name: 'Review publication', exact: true }).click();
  demo.store.manage(1, 'archive', expected(demo.store, 1));
  await page.getByLabel('I want to publish this saved version.', { exact: true }).check(); await page.getByRole('button', { name: 'Publish reviewed version', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('changed');
  await page.getByRole('button', { name: 'Reload saved version', exact: true }).click();
  await expect(page.getByLabel('Title', { exact: true })).toBeDisabled(); await expect(page.getByRole('button', { name: 'Save changes', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Review publication', exact: true })).toBeDisabled();
  demo.store.manage(1, 'restore', expected(demo.store, 1)); await page.getByRole('button', { name: 'Reload saved version', exact: true }).click();
  await expect(page.getByLabel('Title', { exact: true })).toBeEnabled(); expect(demo.store.displayFeed()).toEqual([]); await publish(page);
});
test('lost write confirmation clears revisions and reconnect inspects actual applied priority', async ({ page, demo }) => {
  seed(demo); await manager(page); await choose(page);
  await page.route('**/staff/api/drafts/1/priority', async (route) => { await route.fetch(); await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }); });
  await page.getByLabel('Display priority (lower first)', { exact: true }).fill('88'); await page.getByRole('button', { name: 'Apply display priority', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('unconfirmed'); await expect(page.locator('#manage-priority')).toHaveValue('');
  expect(demo.store.managementStatus(1).displayPriority).toBe(88); await page.unroute('**/staff/api/drafts/1/priority');
  await page.getByRole('button', { name: 'Reconnect and reload', exact: true }).click(); await choose(page); await expect(page.getByLabel('Display priority (lower first)', { exact: true })).toHaveValue('88');
});
for (const action of ['priority', 'archive', 'restore']) {
  test(`session expiry erases management data before ${action}`, async ({ page, demo }) => {
    seed(demo, '<b>Private title</b>'); if (action === 'restore') demo.store.manage(1, 'archive', expected(demo.store, 1));
    await manager(page); if (action === 'restore') await archivedView(page); await choose(page, '<b>Private title</b>');
    demo.advance(DEMO_SESSION_MS);
    if (action === 'archive') { page.once('dialog', (d) => d.accept()); await page.getByRole('button', { name: 'Archive saved record…', exact: true }).click(); }
    else await page.getByRole('button', { name: action === 'priority' ? 'Apply display priority' : 'Restore private draft', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('Session ended'); await expect(page.locator('#manage-list')).toHaveText('');
    await expect(page.locator('#manage-record')).toHaveText(''); await expect(page.locator('#manage-priority')).toHaveValue('');
    expect(demo.store.managementStatus(1).managementVersion).toBe(action === 'restore' ? 2 : 1);
  });
}
for (const [width, height] of [[1920,1080],[1366,768],[1280,720],[360,800]]) {
  test(`management literal content and keyboard controls fit width${width}`, async ({ page, demo }) => {
    seed(demo, '<img src=x onerror=alert(1)>' + 'T'.repeat(80), { body: 'B'.repeat(240), contentType: 'rankings', contentData: { rows: [{ team: '<b>Team</b>', points: 0 }] } });
    await page.setViewportSize({ width, height }); await manager(page);
    await page.locator('#manage-list button').focus(); await page.keyboard.press('Enter'); await expect(page.locator('#manage-heading')).toBeFocused();
    await page.getByText('Read retained private content (not a public preview)', { exact: true }).click(); await expect(page.locator('#manage-information td').first()).toHaveText('<b>Team</b>');
    expect(await page.locator('#manage-selected img, #manage-selected b, #manage-list img').count()).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.getByLabel('Display priority (lower first)', { exact: true }).focus(); await page.keyboard.press('Tab'); await expect(page.getByRole('button', { name: 'Apply display priority', exact: true })).toBeFocused();
  });
}
test('metadata reorder preserves selected UUID and running dwell then uses the new next/wrap order', async ({ page, demo }) => {
  seed(demo, 'First'); seed(demo, 'Second'); seed(demo, 'Third');
  await page.clock.install({ time: new Date('2040-01-01T00:00:00Z') }); await page.clock.pauseAt(new Date('2040-01-01T00:00:01Z'));
  await page.goto('/display'); await expect(page.locator('#announcement-title')).toHaveText('First');
  demo.advance(10000); await page.clock.runFor(10000);
  demo.store.manage(2, 'priority', expected(demo.store, 2), 20);
  await refreshDisplay(page); await expect(page.locator('#announcement-title')).toHaveText('First');
  for (let step = 0; step < 4; step++) { demo.advance(5000); await page.clock.runFor(5000); await expect(page.getByRole('button', { name: 'Refresh published content', exact: true })).toBeEnabled(); }
  await expect(page.locator('#announcement-title')).toHaveText('Third');
  for (const title of ['Second', 'First']) {
    for (let step = 0; step < 6; step++) { demo.advance(5000); await page.clock.runFor(5000); await expect(page.getByRole('button', { name: 'Refresh published content', exact: true })).toBeEnabled(); }
    await expect(page.locator('#announcement-title')).toHaveText(title);
  }
});
test('archive of sole paused item clears it, restore does not recover it, explicit republish does', async ({ page, demo }) => {
  seed(demo); await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto('/display'); await expect(page.locator('#announcement-title')).toHaveText(text.title);
  demo.store.manage(1, 'archive', expected(demo.store, 1)); await refreshDisplay(page); await expect(page.locator('#announcement-title')).toHaveText('');
  demo.store.manage(1, 'restore', expected(demo.store, 1)); await refreshDisplay(page); await expect(page.locator('#announcement-title')).toHaveText('');
  demo.store.publish(1, demo.store.get(1).version, demo.store.publicationStatus(1).publicationVersion); await refreshDisplay(page);
  await expect(page.locator('#announcement-title')).toHaveText(text.title); await expect(page.getByRole('button', { name: 'Resume rotation', exact: true })).toBeEnabled();
});
test('a delayed successful action cannot repopulate metadata after a concurrent session failure', async ({ page, demo }) => {
  seed(demo); await manager(page); await choose(page);
  let sessionRoute;
  let captureSession;
  const sessionStarted = new Promise((resolve) => { captureSession = resolve; });
  await page.route('**/auth/session', (route) => { sessionRoute = route; captureSession(); });
  await page.evaluate(() => window.dispatchEvent(new window.Event('focus'))); await sessionStarted;
  let actionRoute; let applied;
  let captureAction;
  const actionStarted = new Promise((resolve) => { captureAction = resolve; });
  await page.route('**/staff/api/drafts/1/priority', async (route) => { applied = await route.fetch(); actionRoute = route; captureAction(); });
  await page.getByLabel('Display priority (lower first)', { exact: true }).fill('77');
  await page.getByRole('button', { name: 'Apply display priority', exact: true }).click(); await actionStarted;
  await sessionRoute.fulfill({ status: 401, contentType: 'application/json', body: '{}' });
  await expect(page.getByRole('alert')).toContainText('Session ended');
  await actionRoute.fulfill({ response: applied });
  await expect(page.locator('#manage-reconnect')).toBeEnabled();
  await expect(page.locator('#manage-list')).toHaveText(''); await expect(page.locator('#manage-record')).toHaveText('');
  await expect(page.locator('#manage-priority')).toHaveValue(''); expect(demo.store.managementStatus(1).displayPriority).toBe(77);
});
test('malformed later page record clears old selection and entire page atomically', async ({ page, demo }) => {
  seed(demo, 'First'); seed(demo, 'Second'); await manager(page); await choose(page, 'First');
  await page.route('**/staff/api/playlist?*', (route) => {
    const result = demo.store.managementList(); result.records[1].contentType = 'unknown-type';
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(result) });
  });
  await page.getByRole('button', { name: 'Refresh page', exact: true }).click(); await expect(page.getByRole('alert')).toContainText('interrupted');
  await expect(page.locator('#manage-list')).toHaveText(''); await expect(page.locator('#manage-record')).toHaveText('');
});
test('future and expired snapshots keep priority without being called currently visible', async ({ page, demo }) => {
  seed(demo, 'Future', { startsAt: demo.now() + 10000 }); seed(demo, 'Expired', { endsAt: demo.now() });
  await manager(page); await choose(page, 'Future'); await expect(page.locator('#manage-public')).toContainText('visibility depends on schedule and feed cap');
  await expect(page.locator('#manage-schedule')).toContainText('UTC');
  await page.getByLabel('Display priority (lower first)', { exact: true }).fill('14'); await page.getByRole('button', { name: 'Apply display priority', exact: true }).click();
  await expect(page.locator('#manage-message')).toContainText('Display priority applied'); expect(demo.store.displayFeed()).toEqual([]);
  await archive(page); await archivedView(page); await choose(page, 'Future'); await page.getByRole('button', { name: 'Restore private draft', exact: true }).click();
  await expect(page.locator('#manage-message')).toContainText('Nothing republished'); expect(demo.store.managementStatus(1).displayPriority).toBe(14);
});
test('idle session check clears retained private structured content', async ({ page, demo }) => {
  seed(demo, 'Private hours', { contentType: 'hours', contentData: { rows: [{ label: 'Mon', hours: 'Fictional opening label' }] } });
  await manager(page); await choose(page, 'Private hours'); await page.getByText('Read retained private content (not a public preview)', { exact: true }).click();
  await expect(page.locator('#manage-information')).toContainText('Fictional opening label'); demo.advance(DEMO_SESSION_MS);
  await page.evaluate(() => window.dispatchEvent(new window.Event('focus'))); await expect(page.getByRole('alert')).toContainText('Session ended');
  await expect(page.locator('#manage-information')).toHaveText(''); await expect(page.locator('#manage-body')).toHaveText('');
});
test('request-verification failure clears actionable management revisions without altering data', async ({ page, demo }) => {
  seed(demo); await manager(page); await choose(page);
  await page.route('**/staff/api/drafts/1/priority', (route) => route.fulfill({ status: 403, contentType: 'application/json', body: '{}' }));
  await page.getByRole('button', { name: 'Apply display priority', exact: true }).click(); await expect(page.getByRole('alert')).toContainText('verification failed');
  await expect(page.locator('#manage-record')).toHaveText(''); expect(demo.store.managementStatus(1).managementVersion).toBe(1);
});
test('management page/assets stay protected and retain fixed CSP', async ({ page }) => {
  await page.goto('/staff/playlist'); await expect(page.getByRole('heading', { name: 'Staff playlist management', exact: true })).not.toBeVisible();
  await manager(page); const response = await page.goto('/staff/playlist'); expect(response.headers()['content-security-policy']).toContain("default-src 'none'");
  await expect(page.locator('#manage-message')).toContainText('Saved management page loaded');
  await page.getByRole('button', { name: 'Sign out', exact: true }).click(); await expect(page).toHaveURL(/\/auth\/sign-in$/);
});
