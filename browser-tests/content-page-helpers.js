import { expect } from '@playwright/test';
export async function freezeDisplayClock(page) {
  await page.clock.install({ time: new Date('2000-01-01T00:00:00Z') });
  await page.clock.pauseAt(new Date('2000-01-01T00:00:01Z'));
}
export async function displayIdle(page) { await expect(page.locator('#display-stage')).toHaveAttribute('aria-busy', 'false'); }
/** Test-only barrier. Call after the display module has installed its synchronous resize handler.
 * Register/acknowledge our later listener BEFORE the real viewport command; unchanged page text is not completion.
 * No synthetic event, geometry polling, fixed sleep, production marker or application hook is used.
 */
export async function resizeDisplayAndWait(page, viewport) {
  if (!Number.isSafeInteger(viewport.width) || viewport.width < 1
      || !Number.isSafeInteger(viewport.height) || viewport.height < 1) throw new TypeError('Invalid test viewport.');
  await page.evaluate(({ width, height }) => {
    if (window.__pccTestResize) throw new Error('A test resize is already pending.');
    if (window.innerWidth === width && window.innerHeight === height) throw new Error('Test requires a real viewport change.');
    const state = { handled: false };
    state.listener = (event) => {
      if (event.isTrusted && window.innerWidth === width && window.innerHeight === height) state.handled = true;
    };
    window.__pccTestResize = state;
    window.addEventListener('resize', state.listener);
  }, viewport);
  try {
    await page.setViewportSize(viewport);
    await expect.poll(() => page.evaluate(() => window.__pccTestResize?.handled === true)).toBe(true);
  } finally {
    if (!page.isClosed()) await page.evaluate(() => {
      const state = window.__pccTestResize;
      if (state) window.removeEventListener('resize', state.listener);
      delete window.__pccTestResize;
    });
  }
}
/** Simulate a network-return event, NOT a hidden operator API or button. */
export async function refreshDisplay(page) {
  await page.evaluate(() => window.dispatchEvent(new window.Event('online')));
  await displayIdle(page);
  await page.clock.runFor(0); // Drain a coalesced reconnect request without advancing dwell time.
  await displayIdle(page);
}
export async function advanceDisplay(page, ms, advance = () => {}) {
  while (ms > 0) {
    const step = Math.min(ms, 5000); advance(step);
    await page.clock.runFor(step); await displayIdle(page);
    await page.clock.runFor(0); await displayIdle(page); ms -= step;
  }
}
export async function nextAnnouncement(page) {
  await expect(page.locator('#announcement')).toBeVisible();
  const match = /Page (\d+) of (\d+)/.exec(await page.locator('#display-status').textContent());
  if (!match) throw new Error('Missing content page status.');
  await advanceDisplay(page, (Number(match[2]) - Number(match[1]) + 1) * 30000);
}
export async function visibleDisplayText(page) {
  return page.locator('body').evaluate((node) => {
    for (const hidden of node.querySelectorAll('.visually-hidden')) {
      const style = window.getComputedStyle(hidden);
      if (style.clipPath !== 'inset(50%)' || hidden.getBoundingClientRect().width > 1 || hidden.getBoundingClientRect().height > 1) throw new Error('Accessibility-only text became visible.');
    }
    const copy = node.cloneNode(true);
    for (const hidden of copy.querySelectorAll('.visually-hidden,[hidden],noscript,script,style')) hidden.remove();
    return copy.textContent;
  });
}
/** Traverse every page using the real30second timer. No manual display controls. */
export async function readContentPages(page, read) {
  await expect(page.locator('#announcement')).toBeVisible();
  const match = /Page \d+ of (\d+)/.exec(await page.locator('#display-status').textContent());
  if (!match) throw new Error('Missing content page status.');
  const count = Number(match[1]); const values = [];
  for (let index = 0; index < count; index++) {
    await expect(page.locator('#display-status')).toContainText(`Page ${index + 1} of ${count}.`);
    values.push(await read());
    if (index + 1 < count) await advanceDisplay(page, 30000);
  }
  return values;
}
