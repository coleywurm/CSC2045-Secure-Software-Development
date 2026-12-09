import { test as base, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { AnnouncementDraftStore } from '../src/storage/announcement-drafts.js';
import { hashPassword } from '../src/auth/password.js';
import { freezeDisplayClock, advanceDisplay, resizeDisplayAndWait } from './content-page-helpers.js';
const passwordHash = await hashPassword('Synthetic resize completion regression fixture only!');
const test = base.extend({
  demo: async ({}, use) => {
    const dir = mkdtempSync(join(process.env.PI_SCRATCHPAD_DIR ?? tmpdir(), 'resize-completion-fixture-')); const filename = join(dir, 'synthetic.sqlite');
    const server = createServer(); let app, store; let now = 1800000000000;
    try {
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve)); const origin = `http://127.0.0.1:${server.address().port}`;
      app = createApp({ demoAuth: { username: 'synthetic-resize', passwordHash, sessionSecret: randomBytes(32).toString('hex'), origin }, draftDatabasePath: filename, now: () => now });
      store = new AnnouncementDraftStore({ filename, now: () => now }); server.on('request', app);
      const draft = store.create({ title: 'Fictional display item', body: 'W'.repeat(2000), startsAt: null, endsAt: null }); store.publish(draft.id, 1, 0, 4);
      await use({ origin, store, draft, advance: (ms) => { now += ms; } });
    } finally {
      store?.close(); app?.locals.closeResources(); await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }); rmSync(dir, { recursive: true, force: true });
    }
  },
  page: async ({ page, demo }, use) => {
    const errors = [], external = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('request', (r) => { if (!r.url().startsWith(demo.origin + '/')) external.push(r.url()); });
    await page.addInitScript(() => {
      window.__resizeControl = { hold: false, captured: 0, widths: [] };
      // Before app registration; deliberate test-only event-delivery control, not a production repair.
      window.addEventListener('resize', (event) => {
        if (event.isTrusted && window.__resizeControl.hold) { window.__resizeControl.captured++; event.stopImmediatePropagation(); }
      }, { capture: true });
    });
    await freezeDisplayClock(page); await use(page); expect(errors).toEqual([]); expect(external).toEqual([]);
  },
});
async function setup(page, demo) {
  await page.goto(demo.origin + '/display'); await expect(page.locator('#announcement-title')).toHaveText('Fictional display item');
  await advanceDisplay(page, 30000, demo.advance); await expect(page.locator('#display-status')).toContainText('Page 2 of');
}
async function resizeListeners(page) {
  const session = await page.context().newCDPSession(page); let objectId;
  try {
    const { result } = await session.send('Runtime.evaluate', { expression: 'window' }); objectId = result.objectId;
    const { listeners } = await session.send('DOMDebugger.getEventListeners', { objectId }); return listeners.filter((entry) => entry.type === 'resize').length;
  } finally { if (objectId) await session.send('Runtime.releaseObject', { objectId }); await session.detach(); }
}
async function geometry(page) {
  expect(await page.locator('body').evaluate((n) => n.classList.contains('tv-mode'))).toBe(true);
  const result = await page.evaluate(() => {
    const article = document.querySelector('#announcement');
    const bad = ['header', '#announcement', '#announcement-title', '#announcement-body', '#display-information', '#countdown', '#countdown-target'].filter((selector) => {
      const n = document.querySelector(selector); if (!n || n.hidden || !n.getClientRects().length) return false; const r = n.getBoundingClientRect();
      return r.left < window.innerWidth * .05 - 1 || r.right > window.innerWidth * .95 + 1 || r.top < window.innerHeight * .05 - 1 || r.bottom > window.innerHeight * .95 + 1;
    });
    return { bad, fits: article.scrollHeight <= article.clientHeight + 1 && article.scrollWidth <= article.clientWidth + 1,
      noScroll: document.documentElement.scrollHeight <= window.innerHeight + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1,
      font: Number.parseFloat(window.getComputedStyle(document.querySelector('#announcement-body')).fontSize),
      hiddenOverflow: [article, document.body].some((n) => window.getComputedStyle(n).overflowY === 'hidden') };
  });
  expect(result.bad).toEqual([]); expect(result.fits).toBe(true); expect(result.noScroll).toBe(true); expect(result.font).toBeGreaterThanOrEqual(20); expect(result.hiddenOverflow).toBe(false);
  await expect(page.locator('button,nav,input,a,[tabindex]')).toHaveCount(0);
}
test('resize completion remains pending through held synthetic wrong-dimension and overlapping events, then preserves geometry and dwell', async ({ page, demo }) => {
  await setup(page, demo); const baselineListeners = await resizeListeners(page); let completed = false;
  await page.evaluate(() => { window.__resizeControl.hold = true; });
  const resize = resizeDisplayAndWait(page, { width: 1920, height: 1080 }).then(() => { completed = true; });
  try {
    await expect.poll(() => page.evaluate(() => window.__resizeControl.captured)).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.__pccTestResize?.handled)).toBe(false); expect(completed).toBe(false);
    // The old status is already true, but the real application event was not handled.
    await expect(page.locator('#display-status')).toContainText('Page 2 of');
    await expect(resizeDisplayAndWait(page, { width: 1800, height: 1000 })).rejects.toThrow('already pending');
    await page.evaluate(() => window.dispatchEvent(new window.Event('resize')));
    expect(await page.evaluate(() => window.__pccTestResize?.handled)).toBe(false); expect(completed).toBe(false);
    await page.evaluate(() => {
      window.__resizeControl.hold = false;
      window.__resizeControl.listener = (event) => { if (event.isTrusted) window.__resizeControl.widths.push(window.innerWidth); };
      window.addEventListener('resize', window.__resizeControl.listener);
    });
    await page.setViewportSize({ width: 1919, height: 1080 });
    await expect.poll(() => page.evaluate(() => window.__resizeControl.widths.includes(1919))).toBe(true);
    expect(await page.evaluate(() => window.__pccTestResize?.handled)).toBe(false); expect(completed).toBe(false);
    await page.setViewportSize({ width: 1920, height: 1080 }); await resize; expect(completed).toBe(true);
    await page.evaluate(() => window.removeEventListener('resize', window.__resizeControl.listener));
    expect(await page.evaluate(() => window.__pccTestResize)).toBeUndefined(); expect(await resizeListeners(page)).toBe(baselineListeners);
    await expect(page.locator('#display-status')).toContainText('Page 2 of'); await geometry(page);
    expect(demo.store.get(demo.draft.id).body).toBe('W'.repeat(2000));
    await advanceDisplay(page, 29999, demo.advance); await expect(page.locator('#display-status')).toContainText('Page 2 of');
    await advanceDisplay(page, 1, demo.advance); await expect(page.locator('#display-status')).toContainText('Page 3 of'); await geometry(page);
  } finally {
    await page.evaluate(() => { window.__resizeControl.hold = false; if (window.__resizeControl.listener) window.removeEventListener('resize', window.__resizeControl.listener); });
    if (!completed) { await page.setViewportSize({ width: 1919, height: 1080 }); await page.setViewportSize({ width: 1920, height: 1080 }); }
    await resize;
  }
});
test('viewport command failure removes test marker and actual resize listener without changing application state', async ({ page, demo }) => {
  await setup(page, demo); const before = await resizeListeners(page); const original = page.setViewportSize;
  page.setViewportSize = async () => { throw new Error('Synthetic viewport command rejected'); };
  try { await expect(resizeDisplayAndWait(page, { width: 1920, height: 1080 })).rejects.toThrow('Synthetic viewport command rejected'); }
  finally { page.setViewportSize = original; }
  expect(await page.evaluate(() => window.__pccTestResize)).toBeUndefined(); expect(await resizeListeners(page)).toBe(before);
  await expect(page.locator('#display-status')).toContainText('Page 2 of'); await geometry(page);
  expect(demo.store.get(demo.draft.id).body).toBe('W'.repeat(2000));
});
