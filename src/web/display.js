import { renderInformation } from './information-view.js';
import { parseDisplayFeed } from './display-feed-model.js';
import { AnnouncementPlaylist } from './announcement-playlist.js';
import { estimateServerTime, formatCountdown } from './countdown.js';

const panel = document.querySelector('#announcement');
const title = document.querySelector('#announcement-title');
const body = document.querySelector('#announcement-body');
const status = document.querySelector('#display-status');
const button = document.querySelector('#refresh');
const previous = document.querySelector('#previous');
const next = document.querySelector('#next');
const toggle = document.querySelector('#rotation');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const playlist = new AnnouncementPlaylist({ playing: !reducedMotion.matches && !document.hidden });
let rotationTimer;
let countdownTimer;
let clockAnchor = null;
const countdown = document.querySelector('#countdown');
const countdownTarget = document.querySelector('#countdown-target');
const unavailable = 'Display unavailable. Published content is hidden until a successful refresh.';
let busy = false;
let stopped = false;
let timer;
let controller;

function setText(node, value) {
  // Avoid re-announcing unchanged content on every poll.
  if (node.textContent !== value) node.textContent = value;
}
function cancelRotation() {
  window.clearTimeout(rotationTimer);
  rotationTimer = undefined;
}
function controls() {
  previous.disabled = next.disabled = playlist.length < 2;
  toggle.disabled = playlist.length === 0;
  setText(toggle, playlist.playing ? 'Pause rotation' : 'Resume rotation');
}
function updateCountdown() {
  window.clearTimeout(countdownTimer);
  countdownTimer = undefined;
  const item = playlist.current;
  if (!clockAnchor || item?.contentType !== 'countdown') {
    countdown.hidden = countdownTarget.hidden = true;
    setText(countdown, ''); setText(countdownTarget, '');
    return;
  }
  try {
    const value = formatCountdown(item.targetAt,
      estimateServerTime(clockAnchor.serverNow, clockAnchor.monotonic, window.performance.now()));
    setText(countdown, value);
    setText(countdownTarget, `Target (UTC): ${new Date(item.targetAt).toISOString()}`);
    countdown.hidden = countdownTarget.hidden = false;
    if (value !== 'Countdown complete') countdownTimer = window.setTimeout(updateCountdown, 1000);
  } catch { clearDisplay(unavailable); }
}
function render() {
  const item = playlist.current;
  if (!item) return;
  setText(title, item.title);
  setText(body, item.body);
  renderInformation(document.querySelector('#display-information'), item.contentType, item.contentData);
  panel.hidden = false;
  setText(status, `Item ${playlist.index + 1} of ${playlist.length}. ${playlist.playing ? 'Automatic rotation enabled.' : 'Rotation paused.'}`);
  controls();
  updateCountdown();
}
function armRotation() {
  cancelRotation();
  if (stopped || !playlist.playing || playlist.length < 2 || document.hidden) return;
  rotationTimer = window.setTimeout(() => {
    rotationTimer = undefined;
    if (document.hidden) { pause(); return; }
    playlist.move(1, { manual: false });
    render();
    armRotation();
  }, 15000);
}
function pause() { playlist.pause(); cancelRotation(); render(); controls(); }
function clearDisplay(message) {
  playlist.clear();
  clockAnchor = null;
  updateCountdown();
  cancelRotation();
  controls();
  panel.hidden = true;
  renderInformation(document.querySelector('#display-information'), null);
  setText(title, '');
  setText(body, '');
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
    if (!response.ok || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '')) {
      throw new Error('Display feed unavailable.');
    }
    const payload = await response.json();
    const items = parseDisplayFeed(payload);
    if (controller.signal.aborted || stopped) throw new Error('Request cancelled.');
    clockAnchor = { serverNow: payload.serverNow, monotonic: window.performance.now() };
    if (items.length === 0) {
      clearDisplay('No published announcements are currently eligible.');
    } else {
      // Preserve the selected public ID and its dwell across unchanged polls.
      const changed = playlist.replace(items);
      render();
      if (changed || rotationTimer === undefined) armRotation();
    }
  } catch {
    clearDisplay(unavailable);
  } finally {
    window.clearTimeout(timeout);
    busy = false;
    button.disabled = false;
    if (!stopped) timer = window.setTimeout(refresh, 10000);
  }
}
button.addEventListener('click', refresh);
for (const [control, direction] of [[previous, -1], [next, 1]]) {
  control.addEventListener('click', () => {
    if (playlist.length < 2) return;
    playlist.move(direction);
    cancelRotation();
    render();
  });
}
toggle.addEventListener('click', () => {
  if (playlist.length === 0 || stopped) return;
  if (playlist.playing) pause();
  else if (!document.hidden) { playlist.resume(); render(); armRotation(); }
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
