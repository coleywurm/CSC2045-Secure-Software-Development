import { parseDisplayFeed } from './display-feed-model.js';

const panel = document.querySelector('#announcement');
const title = document.querySelector('#announcement-title');
const body = document.querySelector('#announcement-body');
const status = document.querySelector('#display-status');
const button = document.querySelector('#refresh');
const unavailable = 'Display unavailable. Published content is hidden until a successful refresh.';
let busy = false;
let stopped = false;
let timer;
let controller;

function setText(node, value) {
  // Avoid re-announcing unchanged content on every poll.
  if (node.textContent !== value) node.textContent = value;
}
function clearDisplay(message) {
  panel.hidden = true;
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
    const items = parseDisplayFeed(await response.json());
    if (controller.signal.aborted || stopped) throw new Error('Request cancelled.');
    if (items.length === 0) {
      clearDisplay('No published announcements are currently eligible.');
    } else {
      // Eligibility belongs to the server clock, not a possibly incorrect display clock.
      const first = items[0];
      setText(title, first.title);
      setText(body, first.body);
      panel.hidden = false;
      setText(status, `Showing the first of ${items.length} eligible published announcement${items.length === 1 ? '' : 's'}.`);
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
