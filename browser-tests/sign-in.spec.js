import { test as base, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { URL } from 'node:url';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/auth/password.js';
import { DEMO_SESSION_MS } from '../src/auth/demo-auth.js';

// Synthetic test account only: never load .env or an actual configured account.
const username = 'demo-publisher';
const password = 'Synthetic browser test password only!';
const passwordHash = await hashPassword(password);

const test = base.extend({
  demo: async ({}, use) => {
    let clock = Date.now();
    const server = createServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const app = createApp({
      demoAuth: { username, passwordHash, sessionSecret: randomBytes(32).toString('hex'), origin },
      now: () => clock,
    });
    server.on('request', app);
    try {
      await use({ origin, advance: (ms) => { clock += ms; } });
    } finally {
      app.locals.closeDemoAuth();
      await new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      });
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

async function openSignIn(page) {
  await page.goto('/auth/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
}

async function signIn(page) {
  await openSignIn(page);
  await page.getByLabel('Demo username', { exact: true }).fill(username);
  await page.getByLabel('Demo password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Signed in', exact: true })).toBeVisible();
}

test('labels, demo restrictions and required fields work without submitting empty credentials', async ({ page }) => {
  const posts = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/auth/login')) posts.push(request.method());
  });
  await openSignIn(page);
  await expect(page).toHaveTitle('Staff sign in · PCC E-Sports');
  await expect(page.getByText('Restricted course demo', { exact: true })).toBeVisible();
  await expect(page.getByText('This is not campus sign-in or a production service.')).toBeVisible();
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByLabel('Demo username', { exact: true })).toBeFocused();
  await page.getByLabel('Demo username', { exact: true }).fill(username);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByLabel('Demo password', { exact: true })).toBeFocused();
  expect(posts).toEqual([]);
});

test('wrong password is announced and cleared without authenticating', async ({ page }) => {
  await openSignIn(page);
  await page.getByLabel('Demo username', { exact: true }).fill(username);
  await page.getByLabel('Demo password', { exact: true }).fill('Wrong synthetic password!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Invalid username or password.');
  await expect(page.getByLabel('Demo password', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('Demo password', { exact: true })).toBeFocused();
  expect((await page.request.get('/staff/status')).status()).toBe(401);
});

test('successful browser login rotates its HttpOnly cookie and enables protected status', async ({ page, context }) => {
  await openSignIn(page);
  const before = (await context.cookies()).find((cookie) => cookie.name === 'pcc.demo.sid');
  await page.getByLabel('Demo username', { exact: true }).fill(username);
  await page.getByLabel('Demo password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Signed in', exact: true })).toBeFocused();
  const after = (await context.cookies()).find((cookie) => cookie.name === 'pcc.demo.sid');
  expect(after.value).not.toBe(before.value);
  expect(after.httpOnly).toBe(true);
  expect(after.sameSite).toBe('Strict');
  expect(after.secure).toBe(false); // Only the guarded HTTP-loopback demo exception.
  expect(await page.evaluate(() => document.cookie)).not.toContain('pcc.demo.sid');
  await expect(page.getByText(`Signed in as ${username}.`, { exact: true })).toBeVisible();
  expect((await page.request.get('/staff/status')).status()).toBe(200);
});

test('credentials and CSRF tokens are not persisted in browser storage or URL parameters', async ({ page }) => {
  const urls = [];
  page.on('request', (request) => urls.push(request.url()));
  await signIn(page);
  expect(await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length })))
    .toEqual({ local: 0, session: 0 });
  await expect(page.locator('#password')).toHaveValue('');
  expect(urls.every((url) => new URL(url).search === '')).toBe(true);
  expect(page.url()).not.toContain(password);
});

test('reloading restores a server-verified session without another login', async ({ page }) => {
  let logins = 0;
  page.on('request', (request) => { if (request.url().endsWith('/auth/login')) logins += 1; });
  await signIn(page);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Signed in', exact: true })).toBeVisible();
  await expect(page.locator('#sign-in-form')).toBeHidden();
  expect(logins).toBe(1);
});

test('sign out uses current CSRF token, clears the private panel and blocks staff access', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Signed out.');
  await expect(page.locator('#session-panel')).toBeHidden();
  await expect(page.locator('#account-name')).toBeEmpty();
  await expect(page.getByLabel('Demo username', { exact: true })).toBeFocused();
  expect((await page.request.get('/staff/status')).status()).toBe(401);
});

test('expired server session returns the browser to sign in on its periodic check', async ({ page, demo }) => {
  await page.clock.install();
  await signIn(page);
  demo.advance(DEMO_SESSION_MS);
  await page.clock.fastForward(60_000);
  await expect(page.getByRole('status')).toHaveText('Your session ended. Sign in again.');
  await expect(page.locator('#session-panel')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
  expect((await page.request.get('/staff/status')).status()).toBe(401);
});

test('connection failure disables sign in and supports retry without a server bypass', async ({ page }) => {
  const fail = (route) => route.abort('failed');
  await page.route('**/auth/session', fail);
  await page.goto('/auth/sign-in');
  await expect(page.getByRole('alert')).toContainText('Unable to confirm');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeDisabled();
  await page.unroute('**/auth/session', fail);
  await page.getByRole('button', { name: 'Retry connection', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
  expect((await page.request.get('/staff/status')).status()).toBe(401);
});

test('login connection loss clears the password and offers a safe retry', async ({ page }) => {
  await openSignIn(page);
  const fail = (route) => route.abort('failed');
  await page.route('**/auth/login', fail);
  await page.getByLabel('Demo username', { exact: true }).fill(username);
  await page.getByLabel('Demo password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Unable to confirm');
  await expect(page.getByLabel('Demo password', { exact: true })).toHaveValue('');
  await expect(page.locator('#session-panel')).toBeHidden();
  expect((await page.request.get('/staff/status')).status()).toBe(401);
  await page.unroute('**/auth/login', fail);
  await page.getByRole('button', { name: 'Retry connection', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
});

test('interrupted logout does not falsely claim the server session was destroyed', async ({ page }) => {
  await signIn(page);
  const fail = (route) => route.abort('failed');
  await page.route('**/auth/logout', fail);
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Unable to confirm');
  await expect(page.locator('#session-panel')).toBeHidden();
  await expect(page.locator('#account-name')).toBeEmpty();
  expect((await page.request.get('/staff/status')).status()).toBe(200);
  await page.unroute('**/auth/logout', fail);
  await page.getByRole('button', { name: 'Retry connection', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Signed in', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Signed out.');
});

test('losing session-check connectivity hides the panel until it is verified again', async ({ page }) => {
  await page.clock.install();
  await signIn(page);
  const fail = (route) => route.abort('failed');
  await page.route('**/auth/session', fail);
  await page.clock.fastForward(60_000);
  await expect(page.getByRole('alert')).toContainText('Unable to confirm');
  await expect(page.locator('#session-panel')).toBeHidden();
  await page.unroute('**/auth/session', fail);
  await page.getByRole('button', { name: 'Retry connection', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Signed in', exact: true })).toBeVisible();
});

test('disabled JavaScript leaves credentials unavailable rather than submitting an unsafe fallback', async ({ browser, demo }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL: demo.origin });
  try {
    const page = await context.newPage();
    await page.goto('/auth/sign-in');
    await expect(page.getByText(/JavaScript is required for this sign-in page/)).toBeVisible();
    await expect(page.getByLabel('Demo password', { exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeDisabled();
    expect((await page.request.get('/staff/status')).status()).toBe(401);
  } finally {
    await context.close();
  }
});

test('throttle response is announced without showing a signed-in panel', async ({ page }) => {
  await openSignIn(page);
  await page.route('**/auth/login', (route) => route.fulfill({
    status: 429, contentType: 'application/json', headers: { 'Retry-After': '300' },
    body: JSON.stringify({ error: 'Too many login attempts.' }),
  }));
  await page.getByLabel('Demo username', { exact: true }).fill(username);
  await page.getByLabel('Demo password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Too many sign-in attempts. Wait before trying again.');
  await expect(page.locator('#session-panel')).toBeHidden();
  await expect(page.getByLabel('Demo password', { exact: true })).toHaveValue('');
});

test('keyboard-only sign in and sign out fit a narrow reduced-motion viewport', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openSignIn(page);
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Demo username', { exact: true })).toBeFocused();
  await page.keyboard.type(username);
  await page.keyboard.press('Tab');
  await page.keyboard.type(password);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Signed in', exact: true })).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toHaveText('Signed out.');
});

test('account display uses text rather than executable markup', async ({ page }) => {
  const hostile = '<img src=x onerror=alert(1)>';
  await page.route('**/auth/session', (route) => route.fulfill({
    json: { username: hostile, role: 'publisher', expiresAt: Date.now() + DEMO_SESSION_MS },
  }));
  await page.goto('/auth/sign-in');
  await expect(page.locator('#account-name')).toHaveText(`Signed in as ${hostile}.`);
  await expect(page.locator('#account-name img')).toHaveCount(0);
  expect((await page.request.get('/staff/status')).status()).toBe(401); // UI text is not authorization.
});

test('CSP blocks inline execution while the external sign-in script still works', async ({ page }) => {
  const response = await page.goto('/auth/sign-in');
  expect(response.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
  await page.evaluate(() => {
    const script = document.createElement('script');
    script.textContent = 'window.__inlineRan = true;';
    document.body.append(script);
  });
  expect(await page.evaluate(() => window.__inlineRan)).toBeUndefined();
});
