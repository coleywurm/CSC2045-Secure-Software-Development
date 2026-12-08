import { renderInformation } from './information-view.js';
import { parseDisplayFeed } from './display-feed-model.js';
import { AnnouncementPlaylist } from './announcement-playlist.js';
import { estimateServerTime, formatCountdown } from './countdown.js';
import { PAGE_DWELL_MS, planContentPages } from './content-pages.js';
const panel = document.querySelector('#announcement');
const title = document.querySelector('#announcement-title');
const body = document.querySelector('#announcement-body');
const status = document.querySelector('#display-status');
const stage = document.querySelector('#display-stage');
const holding = document.querySelector('#holding');
const information = document.querySelector('#display-information');
const countdown = document.querySelector('#countdown');
const countdownTarget = document.querySelector('#countdown-target');
const brand = document.querySelector('header');
const brandText = brand.querySelector('div');
const announcementBrand = document.querySelector('#announcement-brand');
const playlist = new AnnouncementPlaylist({ playing: !document.hidden });
let pages = [];
let pageIndex = 0;
let layoutKey = '';
let selectedId = null;
let fitted = false;
let rotationTimer;
let countdownTimer;
let clockAnchor = null;
let busy = false;
let stopped = false;
let refreshQueued = false;
let visibilityEpoch = 0;
let awaitingVisibilityRefresh = false;
let timer;
let controller;
const unavailable = 'Display unavailable. Published content is hidden until a successful refresh.';
function setText(node, value) { if (node.textContent !== value) node.textContent = value; }
function cancelRotation() { window.clearTimeout(rotationTimer); rotationTimer = undefined; }
function setPosterComposition(kind) {
  const enabled = kind !== null;
  document.body.classList.toggle('rally-announcement', kind === 'announcement');
  document.body.classList.toggle('rally-hours', kind === 'hours');
  document.body.classList.toggle('rally-rules', kind === 'rules');
  // Structured posters retain their visible sample/not-official notice on every page.
  brandText.classList.toggle('visually-hidden', ['hours', 'rules'].includes(kind));
  announcementBrand.hidden = !enabled;
  if (enabled) { if (brand.parentNode !== announcementBrand) announcementBrand.append(brand); }
  else if (brand.parentNode !== document.body) stage.before(brand);
}
function clearRendered() {
  setPosterComposition(null);
  window.clearTimeout(countdownTimer); countdownTimer = undefined;
  countdown.hidden = countdownTarget.hidden = true;
  setText(countdown, ''); setText(countdownTarget, ''); setText(title, ''); setText(body, '');
  renderInformation(information, null);
  panel.hidden = true;
  holding.hidden = false;
}
function updateCountdown(schedule = true) {
  if (schedule) { window.clearTimeout(countdownTimer); countdownTimer = undefined; }
  const item = playlist.current;
  if (!clockAnchor || item?.contentType !== 'countdown') {
    countdown.hidden = countdownTarget.hidden = true;
    setText(countdown, ''); setText(countdownTarget, ''); return;
  }
  const value = formatCountdown(item.targetAt, estimateServerTime(clockAnchor.serverNow, clockAnchor.monotonic, window.performance.now()));
  setText(countdown, value);
  setText(countdownTarget, `Target (UTC): ${new Date(item.targetAt).toISOString()}`);
  countdown.hidden = countdownTarget.hidden = false;
  if (schedule && fitted && !document.hidden && value !== 'Countdown complete') countdownTimer = window.setTimeout(() => {
    try { updateCountdown(); } catch { clearDisplay(unavailable); }
  }, 1000);
}
function paint(page) {
  setText(title, page.item.title);
  const label = page.item.contentType === 'hours' ? 'Plan your next session'
    : page.item.contentType === 'rules' ? 'Good games start with respect' : 'From the lab';
  setText(panel.querySelector('.eyebrow'), page.introOnly ? 'Introduction · details on following pages' : label);
  setText(body, page.item.body);
  panel.classList.toggle('context-page', !!page.introOnly);
  renderInformation(information, page.item.contentType, page.item.contentData, page.offset, !!page.introOnly);
  if (page.item.contentType === 'hours') {
    const caption = information.querySelector('caption');
    if (caption) setText(caption, 'Lab hours · Example');
  } else if (page.item.contentType === 'rules' && !page.introOnly && !information.querySelector('.information-heading')) {
    const heading = document.createElement('h3');
    heading.className = 'information-heading';
    heading.textContent = 'In our shared space';
    information.insertBefore(heading, information.querySelector('ol'));
  }
  holding.hidden = true;
  panel.hidden = false;
  updateCountdown(false);
}
function fits(page) {
  paint(page);
  const rect = panel.getBoundingClientRect();
  const header = brand.getBoundingClientRect();
  const poster = document.body.matches('.rally-announcement, .rally-hours, .rally-rules');
  const childrenFit = [panel.querySelector('.copy'), information, announcementBrand].every((node) => {
    if (node.hidden) return true;
    const child = node.getBoundingClientRect();
    return child.top >= rect.top - 1 && child.bottom <= rect.bottom + 1 && child.left >= rect.left - 1 && child.right <= rect.right + 1;
  });
  const brandFits = poster
    ? header.left >= rect.left - 1 && header.right <= rect.right + 1 && header.top >= rect.top - 1 && header.bottom <= rect.bottom + 1
      && brand.scrollWidth <= brand.clientWidth + 1 && brand.scrollHeight <= brand.clientHeight + 1
    : header.bottom <= rect.top + 1;
  const rightPanelFits = !document.body.matches('.rally-hours, .rally-rules') || information.hidden
    || header.bottom <= information.getBoundingClientRect().top + 1;
  return childrenFit && brandFits && rightPanelFits
    && panel.scrollHeight <= panel.clientHeight + 1 && panel.scrollWidth <= panel.clientWidth + 1
    && document.documentElement.scrollHeight <= window.innerHeight + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1;
}
function preparePages(item, force = false) {
  const key = `${window.innerWidth}x${window.innerHeight}@${window.getComputedStyle(document.documentElement).fontSize}:${JSON.stringify(item)}`;
  const tv = window.innerWidth >= 900 && window.innerHeight >= 560;
  const kind = item.contentType ?? 'announcement';
  const poster = tv && ['announcement', 'hours', 'rules'].includes(kind) ? kind : null;
  if (!force && key === layoutKey) {
    // Holding/visibility clears restore the neutral header. Reapply only a fitted,
    // freshly eligible cached page, never the previously refused layout.
    if (fitted) setPosterComposition(poster);
    return;
  }
  const sameContent = selectedId === item.id && layoutKey.slice(layoutKey.indexOf(':') + 1) === JSON.stringify(item);
  const retainedPage = sameContent ? pageIndex : 0;
  document.body.classList.toggle('tv-mode', tv);
  setPosterComposition(poster);
  panel.dataset.kind = item.contentType ?? 'announcement';
  panel.classList.remove('stacked', 'compact-type');
  pages = [];
  if (tv) {
    for (let attempt = 0; attempt < (poster ? 2 : 3); attempt++) {
      if (attempt === 1) panel.classList.add('compact-type');
      if (attempt === 2) panel.classList.add('stacked');
      try { pages = planContentPages(item, fits); break; }
      catch (error) { if (!(error instanceof RangeError)) throw error; }
    }
  }
  fitted = pages.length > 0;
  if (!fitted) { playlist.pause(); cancelRotation(); clearRendered(); }
  selectedId = item.id;
  layoutKey = key;
  pageIndex = fitted ? Math.min(retainedPage, pages.length - 1) : 0;
}
function render(forceLayout = false) {
  if (awaitingVisibilityRefresh) return;
  const item = playlist.current;
  if (!item) return;
  preparePages(item, forceLayout);
  if (!fitted) { setText(status, 'Signage is waiting for a supported display layout.'); return; }
  if (!document.hidden) playlist.resume();
  paint(pages[pageIndex]);
  setText(status, `Item ${playlist.index + 1} of ${playlist.length}. Page ${pageIndex + 1} of ${pages.length}. Automatic rotation enabled.`);
  updateCountdown();
}
function armRotation() {
  cancelRotation();
  if (stopped || !fitted || !playlist.playing || (playlist.length < 2 && pages.length < 2) || document.hidden) return;
  rotationTimer = window.setTimeout(() => {
    rotationTimer = undefined;
    if (document.hidden) { playlist.pause(); return; }
    if (pageIndex + 1 < pages.length) pageIndex++;
    else { pageIndex = 0; playlist.move(1, { manual: false }); }
    try { render(); armRotation(); } catch { clearDisplay(unavailable); }
  }, PAGE_DWELL_MS);
}
function clearDisplay(message) {
  playlist.clear(); pages = []; pageIndex = 0; layoutKey = ''; selectedId = null; fitted = false;
  clockAnchor = null;
  cancelRotation(); clearRendered(); setText(status, message);
}
async function refresh() {
  if (stopped) return;
  if (busy) { refreshQueued = true; return; }
  window.clearTimeout(timer);
  busy = true; stage.setAttribute('aria-busy', 'true');
  controller = new window.AbortController();
  const requestEpoch = visibilityEpoch;
  const timeout = window.setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch('/api/display-feed', { method: 'GET', credentials: 'omit', mode: 'same-origin', cache: 'no-store',
      redirect: 'error', referrerPolicy: 'no-referrer', signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!response.ok || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '')) throw new Error('Display feed unavailable.');
    const payload = await response.json();
    const items = parseDisplayFeed(payload);
    if (controller.signal.aborted || stopped || requestEpoch !== visibilityEpoch) throw new Error('Request cancelled.');
    awaitingVisibilityRefresh = false;
    clockAnchor = { serverNow: payload.serverNow, monotonic: window.performance.now() };
    if (items.length === 0) clearDisplay('No published announcements are currently eligible.');
    else {
      const changed = playlist.replace(items);
      render();
      if (changed || rotationTimer === undefined) armRotation();
    }
  } catch { clearDisplay(unavailable); }
  finally {
    window.clearTimeout(timeout); busy = false; stage.setAttribute('aria-busy', 'false');
    if (!stopped) {
      const queued = refreshQueued; refreshQueued = false;
      timer = window.setTimeout(refresh, queued ? 0 : 10000);
    }
  }
}
window.addEventListener('resize', () => {
  if (stopped || !playlist.current) return;
  try { render(true); armRotation(); } catch { clearDisplay(unavailable); }
});
document.addEventListener('visibilitychange', () => {
  visibilityEpoch++;
  if (document.hidden) { playlist.pause(); cancelRotation(); window.clearTimeout(countdownTimer); }
  else { awaitingVisibilityRefresh = true; clearRendered(); void refresh(); } // No old copy on screen while fresh eligibility is pending.
});
// Instant cuts only: reduced-motion never enables animation or requires a hidden Resume control.
window.addEventListener('offline', () => { controller?.abort(); clearDisplay(unavailable); });
window.addEventListener('online', () => { void refresh(); });
window.addEventListener('pagehide', () => {
  stopped = true; refreshQueued = false; window.clearTimeout(timer); controller?.abort(); clearDisplay(unavailable);
});
window.addEventListener('pageshow', (event) => { if (event.persisted) { stopped = false; void refresh(); } });
void refresh();
