import { renderInformation } from './information-view.js';
import { parseDisplayFeed } from './display-feed-model.js';
import { AnnouncementPlaylist } from './announcement-playlist.js';
import { estimateServerTime, formatCountdown } from './countdown.js';
import { PAGE_DWELL_MS, planContentPages } from './content-pages.js';

const panel = document.querySelector('#announcement');
const title = document.querySelector('#announcement-title');
const body = document.querySelector('#announcement-body');
const status = document.querySelector('#display-status');
const button = document.querySelector('#refresh');
const previous = document.querySelector('#previous');
const next = document.querySelector('#next');
const previousPage = document.querySelector('#previous-page');
const nextPage = document.querySelector('#next-page');
const warning = document.querySelector('#fit-warning');
const toggle = document.querySelector('#rotation');
const information = document.querySelector('#display-information');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const playlist = new AnnouncementPlaylist({ playing: !reducedMotion.matches && !document.hidden });
let rotationTimer;
let countdownTimer;
let clockAnchor = null;
let pages = [];
let pageIndex = 0;
let layoutKey = '';
let selectedId = null;
const countdown = document.querySelector('#countdown');
const countdownTarget = document.querySelector('#countdown-target');
const unavailable = 'Display unavailable. Published content is hidden until a successful refresh.';
let busy = false;
let stopped = false;
let timer;
let controller;

function setText(node, value) {
  if (node.textContent !== value) node.textContent = value;
}
function cancelRotation() {
  window.clearTimeout(rotationTimer);
  rotationTimer = undefined;
}
function controls() {
  previous.disabled = next.disabled = playlist.length < 2;
  previousPage.hidden = nextPage.hidden = pages.length < 2;
  previousPage.disabled = nextPage.disabled = pages.length < 2;
  toggle.disabled = playlist.length === 0;
  setText(toggle, playlist.playing ? 'Pause rotation' : 'Resume rotation');
}
function updateCountdown(schedule = true) {
  if (schedule) { window.clearTimeout(countdownTimer); countdownTimer = undefined; }
  const item = playlist.current;
  if (!clockAnchor || item?.contentType !== 'countdown') {
    countdown.hidden = countdownTarget.hidden = true;
    setText(countdown, ''); setText(countdownTarget, '');
    return;
  }
  const value = formatCountdown(item.targetAt,
    estimateServerTime(clockAnchor.serverNow, clockAnchor.monotonic, window.performance.now()));
  setText(countdown, value);
  setText(countdownTarget, `Target (UTC): ${new Date(item.targetAt).toISOString()}`);
  countdown.hidden = countdownTarget.hidden = false;
  if (schedule && value !== 'Countdown complete') countdownTimer = window.setTimeout(() => {
    try { updateCountdown(); } catch { clearDisplay(unavailable); }
  }, 1000);
}
function paint(page) {
  setText(title, page.item.title);
  setText(panel.querySelector('.eyebrow'), page.introOnly ? 'Introduction · details on following pages' : 'From the lab');
  setText(body, page.item.body);
  panel.classList.toggle('context-page', !!page.introOnly);
  renderInformation(information, page.item.contentType, page.item.contentData, page.offset, !!page.introOnly);
  panel.hidden = false;
  updateCountdown(false);
}
function fits(page) {
  paint(page);
  const rect = panel.getBoundingClientRect();
  const nav = document.querySelector('nav').getBoundingClientRect();
  const header = document.querySelector('header').getBoundingClientRect();
  const footer = document.querySelector('footer').getBoundingClientRect();
  const childrenFit = [panel.querySelector('.copy'), information].every((node) => {
    if (node.hidden) return true;
    const child = node.getBoundingClientRect();
    return child.top >= rect.top - 1 && child.bottom <= rect.bottom + 1 && child.left >= rect.left - 1 && child.right <= rect.right + 1;
  });
  return childrenFit && nav.bottom <= rect.top + 1 && header.bottom <= nav.top + 1 && footer.top >= rect.bottom - 1
    && panel.scrollHeight <= panel.clientHeight + 1 && panel.scrollWidth <= panel.clientWidth + 1
    && document.documentElement.scrollHeight <= window.innerHeight + 1
    && document.documentElement.scrollWidth <= window.innerWidth + 1;
}
function preparePages(item, force = false) {
  const key = `${window.innerWidth}x${window.innerHeight}@${window.getComputedStyle(document.documentElement).fontSize}:${JSON.stringify(item)}`;
  if (!force && key === layoutKey) return;
  const sameItem = selectedId === item.id;
  // A changed selected snapshot starts at page1; resize alone clamps its page.
  const sameContent = layoutKey.slice(layoutKey.indexOf(':') + 1) === JSON.stringify(item);
  const retainedPage = sameItem && sameContent ? pageIndex : 0;
  const tv = window.innerWidth >= 1200 && window.innerHeight >= 700;
  document.body.classList.toggle('tv-mode', tv);
  panel.dataset.kind = item.contentType ?? 'announcement';
  panel.classList.remove('stacked', 'compact-type');
  warning.hidden = true;
  setText(warning, '');
  if (tv) {
    try { pages = planContentPages(item, fits); }
    catch (error) {
      if (!(error instanceof RangeError)) throw error;
      // Two explicit, readable type scales; never arbitrarily shrink-to-fit.
      panel.classList.add('compact-type');
      try { pages = planContentPages(item, fits); }
      catch (error) {
        if (!(error instanceof RangeError)) throw error;
        panel.classList.add('stacked');
        try { pages = planContentPages(item, fits); }
        catch (error) { if (!(error instanceof RangeError)) throw error; pages = []; }
      }
    }
  } else pages = [];
  if (pages.length === 0) {
    document.body.classList.remove('tv-mode');
    panel.classList.remove('stacked', 'compact-type');
    pages = [{ item, offset: 0 }];
    warning.hidden = false;
    setText(warning, 'Reading layout: scroll to read all content. Rotation paused on layout change; this viewport is not TV-fit.');
    playlist.pause();
    cancelRotation();
  }
  selectedId = item.id;
  layoutKey = key;
  pageIndex = Math.min(retainedPage, pages.length - 1);
}
function render(forceLayout = false) {
  const item = playlist.current;
  if (!item) return;
  preparePages(item, forceLayout);
  paint(pages[pageIndex]);
  setText(status, `Item ${playlist.index + 1} of ${playlist.length}. Page ${pageIndex + 1} of ${pages.length}. ${playlist.playing ? 'Automatic rotation enabled.' : 'Rotation paused.'}`);
  controls();
  updateCountdown();
}
function armRotation() {
  cancelRotation();
  if (stopped || !playlist.playing || (playlist.length < 2 && pages.length < 2) || document.hidden) return;
  rotationTimer = window.setTimeout(() => {
    rotationTimer = undefined;
    if (document.hidden) { pause(); return; }
    if (pageIndex + 1 < pages.length) pageIndex++;
    else { pageIndex = 0; playlist.move(1, { manual: false }); }
    try { render(); armRotation(); } catch { clearDisplay(unavailable); }
  }, PAGE_DWELL_MS);
}
function pause() {
  playlist.pause(); cancelRotation();
  try { render(); } catch { clearDisplay(unavailable); }
  controls();
}
function clearDisplay(message) {
  playlist.clear();
  pages = []; pageIndex = 0; layoutKey = ''; selectedId = null;
  clockAnchor = null;
  updateCountdown();
  cancelRotation();
  controls();
  panel.hidden = true;
  renderInformation(information, null);
  setText(title, ''); setText(body, ''); setText(warning, '');
  warning.hidden = true;
  setText(status, message);
}
async function refresh() {
  if (busy || stopped) return;
  window.clearTimeout(timer);
  busy = true;
  button.disabled = true;
  controller = new window.AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch('/api/display-feed', {
      method: 'GET', credentials: 'omit', mode: 'same-origin', cache: 'no-store',
      redirect: 'error', referrerPolicy: 'no-referrer', signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '')) throw new Error('Display feed unavailable.');
    const payload = await response.json();
    const items = parseDisplayFeed(payload);
    if (controller.signal.aborted || stopped) throw new Error('Request cancelled.');
    clockAnchor = { serverNow: payload.serverNow, monotonic: window.performance.now() };
    if (items.length === 0) clearDisplay('No published announcements are currently eligible.');
    else {
      const changed = playlist.replace(items);
      render();
      if (changed || rotationTimer === undefined) armRotation();
    }
  } catch { clearDisplay(unavailable); }
  finally {
    window.clearTimeout(timeout);
    busy = false;
    button.disabled = false;
    if (!stopped) timer = window.setTimeout(refresh, 10000);
  }
}
button.addEventListener('click', refresh);
for (const [control, direction] of [[previous, -1], [next, 1]]) {
  control.addEventListener('click', () => {
    if (playlist.length < 2 || stopped) return;
    playlist.move(direction);
    cancelRotation();
    try { render(); } catch { clearDisplay(unavailable); }
  });
}
for (const [control, direction] of [[previousPage, -1], [nextPage, 1]]) {
  control.addEventListener('click', () => {
    if (pages.length < 2 || stopped) return;
    playlist.pause(); cancelRotation();
    pageIndex = (pageIndex + direction + pages.length) % pages.length;
    try { render(); } catch { clearDisplay(unavailable); }
  });
}
toggle.addEventListener('click', () => {
  if (playlist.length === 0 || stopped) return;
  if (playlist.playing) pause();
  else if (!document.hidden) {
    playlist.resume();
    try { render(); armRotation(); } catch { clearDisplay(unavailable); }
  }
});
window.addEventListener('resize', () => {
  if (stopped || !playlist.current) return;
  try { render(true); armRotation(); } catch { clearDisplay(unavailable); }
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
reducedMotion.addEventListener('change', () => { if (reducedMotion.matches) pause(); });
window.addEventListener('offline', () => { controller?.abort(); clearDisplay(unavailable); });
window.addEventListener('online', refresh);
window.addEventListener('pagehide', () => {
  stopped = true;
  window.clearTimeout(timer);
  controller?.abort();
  clearDisplay(unavailable);
});
window.addEventListener('pageshow', (event) => { if (event.persisted) { stopped = false; refresh(); } });
refresh();
