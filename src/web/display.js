import { renderInformation } from './information-view.js';
import { DisplayEligibilityClock, parseDisplayFeed } from './display-feed-model.js';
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
const countdownPanel = document.querySelector('#countdown-panel');
const countdownGrid = countdownPanel.querySelector('.countdown-grid');
const countdownComplete = countdownPanel.querySelector('.countdown-complete');
const countdownUnits = [...countdownPanel.querySelectorAll('[data-countdown-unit]')];
const rankingPoints = new Intl.NumberFormat('en-US');
const brand = document.querySelector('header');
const brandText = brand.querySelector('div');
const announcementBrand = document.querySelector('#announcement-brand');
const playlist = new AnnouncementPlaylist({ playing: !document.hidden });
const eligibilityClock = new DisplayEligibilityClock();
let publicItems = [];
let eligibilityTimer;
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
function cancelEligibility() { window.clearTimeout(eligibilityTimer); eligibilityTimer = undefined; }
function updateEligibility() {
  const length = playlist.length;
  const changed = playlist.replace(eligibilityClock.filter(publicItems, window.performance.now()));
  return { changed, membershipChanged: length !== playlist.length };
}
function armEligibility() {
  cancelEligibility();
  if (stopped || document.hidden || awaitingVisibilityRefresh || publicItems.length === 0) return;
  eligibilityTimer = window.setTimeout(() => {
    eligibilityTimer = undefined;
    try {
      const { changed, membershipChanged } = updateEligibility();
      if (changed || membershipChanged) {
        render();
        if (changed) armRotation();
      }
      armEligibility();
    } catch { clearDisplay(unavailable); }
  }, 1000);
}
function setPosterComposition(kind) {
  const enabled = kind !== null;
  document.body.classList.toggle('rally-announcement', kind === 'announcement');
  document.body.classList.toggle('rally-hours', kind === 'hours');
  document.body.classList.toggle('rally-rules', kind === 'rules');
  document.body.classList.toggle('rally-countdown', kind === 'countdown');
  document.body.classList.toggle('rally-rankings', kind === 'rankings');
  document.body.classList.toggle('rally-signup', kind === 'signup');
  document.body.classList.toggle('rally-news-placeholder', kind === 'news-placeholder');
  document.body.classList.toggle('rally-photo-placeholder', kind === 'photo-placeholder');
  // Panels retain their visible course-demo notice on every page.
  brandText.classList.toggle('visually-hidden', ['hours', 'rules', 'countdown', 'rankings', 'signup', 'news-placeholder', 'photo-placeholder'].includes(kind));
  announcementBrand.hidden = !enabled;
  if (enabled) { if (brand.parentNode !== announcementBrand) announcementBrand.append(brand); }
  else if (brand.parentNode !== document.body) stage.before(brand);
}
function clearRendered() {
  setPosterComposition(null);
  window.clearTimeout(countdownTimer); countdownTimer = undefined;
  clearCountdown();
  setText(title, ''); setText(body, '');
  renderInformation(information, null);
  panel.hidden = true;
  holding.hidden = false;
}
function clearCountdown() {
  countdownPanel.hidden = countdownGrid.hidden = countdownComplete.hidden = countdown.hidden = countdownTarget.hidden = true;
  setText(countdown, ''); setText(countdownTarget, '');
  for (const unit of countdownUnits) setText(unit, '');
}
function updateCountdown(schedule = true) {
  if (schedule) { window.clearTimeout(countdownTimer); countdownTimer = undefined; }
  const item = playlist.current;
  if (schedule && item && eligibilityClock.filter([item], window.performance.now()).length === 0) {
    render(); armRotation(); return;
  }
  if (!clockAnchor || item?.contentType !== 'countdown') {
    clearCountdown(); return;
  }
  const value = formatCountdown(item.targetAt, estimateServerTime(clockAnchor.serverNow, clockAnchor.monotonic, window.performance.now()));
  const complete = value === 'Countdown complete';
  // Derive visual units from the same trusted formatter, never a second clock.
  const parts = /^(\d+)d (\d{2})h (\d{2})m (\d{2})s$/.exec(value);
  if (!complete && !parts) throw new TypeError('Invalid countdown presentation.');
  setText(countdown, value);
  for (const [index, unit] of countdownUnits.entries()) setText(unit, complete ? '' : parts[index + 1].padStart(2, '0'));
  countdownGrid.hidden = complete; countdownComplete.hidden = !complete;
  setText(countdownTarget, `Target (UTC): ${new Date(item.targetAt).toISOString()}`);
  countdownPanel.hidden = countdown.hidden = countdownTarget.hidden = false;
  // A changed clock/number width must never leave an unsafe running poster visible.
  if (schedule && fitted && !renderedFits()) { clearDisplay(unavailable); return; }
  if (schedule && fitted && !document.hidden && value !== 'Countdown complete') countdownTimer = window.setTimeout(() => {
    try { updateCountdown(); } catch { clearDisplay(unavailable); }
  }, 1000);
}
function paint(page) {
  // Includes fitting probes: no rotation/resize/late response may paint a known-ended copy.
  if (eligibilityClock.filter([page.item], window.performance.now()).length === 0) throw new Error('Display window ended.');
  setText(title, page.item.title);
  const label = page.item.contentType === 'hours' ? 'Plan your next session'
    : page.item.contentType === 'rules' ? 'Good games start with respect'
      : page.item.contentType === 'countdown' ? 'Countdown · Fictional example'
        : page.item.contentType === 'rankings' ? 'Practice points · Entered order'
          : page.item.contentType === 'signup' ? 'Find your squad / Join the community'
            : page.item.contentType === 'news-placeholder' ? 'Around the gaming world'
              : page.item.contentType === 'photo-placeholder' ? 'Your community / Your perspective' : 'From the lab';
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
  } else if (page.item.contentType === 'signup' && !page.introOnly && !information.querySelector('.information-heading')) {
    const heading = document.createElement('h3');
    heading.className = 'information-heading';
    heading.textContent = 'How to get involved';
    information.insertBefore(heading, information.querySelector('ol'));
  } else if (page.item.contentType === 'news-placeholder' && !page.introOnly) {
    const list = information.querySelector('ul');
    if (list.getAttribute('role') !== 'list') list.setAttribute('role', 'list');
    if (!information.querySelector('.information-heading')) {
      const heading = document.createElement('h3');
      heading.className = 'information-heading';
      heading.textContent = 'Gaming news / Sample headlines';
      information.insertBefore(heading, list);
    }
    list.querySelectorAll('li').forEach((row, index) => {
      let number = row.querySelector('.news-position'); let headline = row.querySelector('.news-headline');
      if (!number || !headline) {
        number = document.createElement('span'); number.className = 'news-position'; number.setAttribute('aria-hidden', 'true');
        headline = document.createElement('strong'); headline.className = 'news-headline';
        row.replaceChildren(number, headline);
      }
      // Only decorate original validated values; numbers are not stored headlines.
      setText(number, String(page.offset + index + 1).padStart(2, '0'));
      setText(headline, page.item.contentData.headlines[index]);
    });
  } else if (page.item.contentType === 'photo-placeholder') {
    const placeholder = information.querySelector('.photo-placeholder');
    if (!information.querySelector('.information-heading')) {
      const heading = document.createElement('h3'); heading.className = 'information-heading';
      heading.textContent = 'Photo spotlight · Placeholder'; information.insertBefore(heading, placeholder);
    }
    if (!placeholder.querySelector('.photo-art')) {
      const label = document.createElement('p'); label.className = 'photo-label'; label.textContent = placeholder.textContent;
      const art = document.createElement('div'); art.className = 'photo-art'; art.setAttribute('aria-hidden', 'true');
      for (const name of ['sun', 'head', 'figure']) {
        const shape = document.createElement('span'); shape.className = `photo-${name}`; art.append(shape);
      }
      const caption = document.createElement('p'); caption.className = 'photo-caption';
      caption.textContent = 'Illustration · Not a student photo';
      // Keep the existing single role=img/name and full visible placeholder copy.
      placeholder.replaceChildren(art, caption, label);
    }
  } else if (page.item.contentType === 'rankings') {
    const caption = information.querySelector('caption');
    if (caption) setText(caption, 'Panthers practice board');
    // Format original validated rows, not previously formatted DOM; never sort.
    information.querySelectorAll('tbody tr').forEach((row, index) => {
      setText(row.querySelector('th'), String(page.offset + index + 1).padStart(2, '0'));
      setText(row.querySelector('td:last-child'), rankingPoints.format(page.item.contentData.rows[index].points));
    });
  }
  holding.hidden = true;
  panel.hidden = false;
  updateCountdown(false);
}
function renderedFits() {
  const rect = panel.getBoundingClientRect();
  const header = brand.getBoundingClientRect();
  const poster = document.body.matches('.rally-announcement, .rally-hours, .rally-rules, .rally-countdown, .rally-rankings, .rally-signup, .rally-news-placeholder, .rally-photo-placeholder');
  const childrenFit = [panel.querySelector('.copy'), information, announcementBrand, countdownPanel].every((node) => {
    if (node.hidden) return true;
    const child = node.getBoundingClientRect();
    return child.top >= rect.top - 1 && child.bottom <= rect.bottom + 1 && child.left >= rect.left - 1 && child.right <= rect.right + 1;
  });
  const brandFits = poster
    ? header.left >= rect.left - 1 && header.right <= rect.right + 1 && header.top >= rect.top - 1 && header.bottom <= rect.bottom + 1
      && brand.scrollWidth <= brand.clientWidth + 1 && brand.scrollHeight <= brand.clientHeight + 1
    : header.bottom <= rect.top + 1;
  const rightPanel = document.body.classList.contains('rally-countdown') ? countdownPanel : information;
  const rightPanelFits = !document.body.matches('.rally-hours, .rally-rules, .rally-countdown, .rally-rankings, .rally-signup, .rally-news-placeholder, .rally-photo-placeholder') || rightPanel.hidden
    || header.bottom <= rightPanel.getBoundingClientRect().top + 1;
  const countdownFits = countdownPanel.hidden || countdownUnits.every((unit) => unit.scrollWidth <= unit.clientWidth + 1 && unit.scrollHeight <= unit.clientHeight + 1);
  const rankingsFit = !document.body.classList.contains('rally-rankings') || [...information.querySelectorAll('th,td')].every((cell) => {
    const range = document.createRange(); range.selectNodeContents(cell);
    const text = range.getBoundingClientRect(); const bounds = cell.getBoundingClientRect();
    // Right-aligned points can overflow left without increasing outer scrollWidth.
    return cell.scrollWidth <= cell.clientWidth + 1 && text.left >= bounds.left - 1 && text.right <= bounds.right + 1
      && text.top >= bounds.top - 1 && text.bottom <= bounds.bottom + 1;
  });
  return childrenFit && brandFits && rightPanelFits && countdownFits && rankingsFit
    && panel.scrollHeight <= panel.clientHeight + 1 && panel.scrollWidth <= panel.clientWidth + 1
    && document.documentElement.scrollHeight <= window.innerHeight + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1;
}
function fits(page) { paint(page); return renderedFits(); }
function preparePages(item, force = false) {
  const key = `${window.innerWidth}x${window.innerHeight}@${window.getComputedStyle(document.documentElement).fontSize}:${JSON.stringify(item)}`;
  const tv = window.innerWidth >= 900 && window.innerHeight >= 560;
  const kind = item.contentType ?? 'announcement';
  const poster = tv && ['announcement', 'hours', 'rules', 'countdown', 'rankings', 'signup', 'news-placeholder', 'photo-placeholder'].includes(kind) ? kind : null;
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
  if (awaitingVisibilityRefresh || document.hidden) return false;
  const { changed } = updateEligibility();
  const item = playlist.current;
  if (!item) { clearContent('No published announcements are currently eligible.'); return changed; }
  preparePages(item, forceLayout);
  if (!fitted) { setText(status, 'Signage is waiting for a supported display layout.'); return changed; }
  if (!document.hidden) playlist.resume();
  paint(pages[pageIndex]);
  setText(status, `Item ${playlist.index + 1} of ${playlist.length}. Page ${pageIndex + 1} of ${pages.length}. Automatic rotation enabled.`);
  updateCountdown();
  return changed;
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
function clearContent(message) {
  playlist.clear(); pages = []; pageIndex = 0; layoutKey = ''; selectedId = null; fitted = false;
  cancelRotation(); clearRendered(); setText(status, message);
}
function clearDisplay(message) {
  publicItems = []; clockAnchor = null;
  cancelEligibility(); clearContent(message);
  // Retain the conservative time bound, not content, across failures to reject delayed old samples.
}
async function refresh() {
  if (stopped) return;
  if (busy) { refreshQueued = true; return; }
  window.clearTimeout(timer);
  busy = true; stage.setAttribute('aria-busy', 'true');
  controller = new window.AbortController();
  const requestEpoch = visibilityEpoch;
  const requestStarted = window.performance.now();
  const timeout = window.setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch('/api/display-feed', { method: 'GET', credentials: 'omit', mode: 'same-origin', cache: 'no-store',
      redirect: 'error', referrerPolicy: 'no-referrer', signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!response.ok || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '')) throw new Error('Display feed unavailable.');
    const payload = await response.json();
    const items = parseDisplayFeed(payload);
    if (controller.signal.aborted || stopped || requestEpoch !== visibilityEpoch) throw new Error('Request cancelled.');
    const received = window.performance.now();
    eligibilityClock.observe(payload.serverNow, requestStarted, received);
    awaitingVisibilityRefresh = false;
    clockAnchor = { serverNow: payload.serverNow, monotonic: received };
    publicItems = items;
    const changed = render();
    if (changed || rotationTimer === undefined) armRotation();
    armEligibility();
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
  cancelEligibility();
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
