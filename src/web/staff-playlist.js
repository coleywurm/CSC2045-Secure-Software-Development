import { INFORMATION_TYPES, validateInformationData } from '/display-assets/information-data.js';
import { renderInformation } from '/display-assets/information-view.js';

const byId = (id) => document.getElementById(id);
let records = [];
let selected = null;
let csrf = null;
let verified = false;
let busy = false;
let epoch = 0;
let after = 0;
let previous = [];
let nextAfter = null;
let archived = false;
let checking = false;
class RequestError extends Error {
  constructor(status) { super('Management request failed.'); this.status = status; }
}
function announce(text, error = false) {
  byId('manage-message').textContent = text;
  byId('manage-message').setAttribute('role', error ? 'alert' : 'status');
}
function controls(value = busy) {
  busy = value;
  byId('manage-pages').disabled = busy || !verified;
  byId('manage-actions').disabled = busy || !verified || !selected;
  byId('manage-logout').disabled = busy || !verified;
  byId('manage-reconnect').disabled = busy;
  byId('manage-previous').disabled = previous.length === 0;
  byId('manage-next').disabled = nextAfter === null;
  byId('manage-priority').disabled = !!selected?.management.isArchived;
  byId('manage-apply').disabled = !!selected?.management.isArchived;
  byId('manage-archive').hidden = !!selected?.management.isArchived;
  byId('manage-restore').hidden = !selected?.management.isArchived;
}
function clearSelection() {
  selected = null;
  byId('manage-selected').hidden = true;
  byId('manage-open-editor').removeAttribute('href');
  byId('manage-priority-form').reset();
  for (const id of ['manage-record', 'manage-public', 'manage-schedule', 'manage-body', 'manage-type']) byId(id).textContent = '';
  renderInformation(byId('manage-information'), null);
  byId('manage-selected').querySelector('details').open = false;
}
function clearPrivate() {
  epoch++;
  csrf = null;
  verified = false;
  records = [];
  previous = [];
  after = 0;
  nextAfter = null;
  clearSelection();
  byId('manage-list').replaceChildren();
  byId('manage-page-note').textContent = '';
  byId('manage-workspace').hidden = true;
}
function failed(error, attempted = false) {
  clearPrivate(); // No stale revision or confirmation can be reused after uncertainty.
  byId('manage-signin').hidden = error.status !== 401;
  byId('manage-reconnect').hidden = error.status === 401;
  announce(error.status === 401 ? 'Session ended. Private management data cleared. Sign in again.'
    : error.status === 409 ? 'Record changed or is archived. Reload before acting; nothing was overwritten by this request.'
      : error.status === 400 || error.status === 413 ? 'Invalid management request. Reload and check the values.'
        : error.status === 403 ? 'Request verification failed. Reload before continuing.'
          : attempted ? 'Action result is unconfirmed. Reconnect and inspect the saved state before acting again.'
            : 'Management connection interrupted. Reconnect before continuing.', true);
}
async function request(path, data) {
  const response = await fetch(path, { method: data === undefined ? 'GET' : 'POST', credentials: 'same-origin',
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10_000),
    headers: data === undefined ? {} : { 'content-type': 'application/json', 'x-csrf-token': csrf },
    body: data === undefined ? undefined : JSON.stringify(data) });
  if (!response.ok) throw new RequestError(response.status);
  return response.status === 204 ? null : response.json();
}
async function loadCsrf() {
  const result = await request('/auth/csrf');
  if (!/^[a-f0-9]{64}$/.test(result.csrfToken)) throw new Error('Invalid token.');
  return result.csrfToken;
}
function validate(record) {
  const m = record?.management;
  const p = record?.publication;
  if (!Number.isSafeInteger(record?.id) || record.id < 1 || !Number.isSafeInteger(record.version) || record.version < 1
      || typeof record.title !== 'string' || typeof record.body !== 'string'
      || ![record.startsAt, record.endsAt].every((v) => v === null || (Number.isSafeInteger(v) && Math.abs(v) <= 8640000000000000)) || !m || !p || !Number.isInteger(m.displayPriority) || m.displayPriority < 1 || m.displayPriority > 999999
      || typeof m.isArchived !== 'boolean' || !Number.isSafeInteger(m.managementVersion) || m.managementVersion < 1
      || !Number.isSafeInteger(p.publicationVersion) || p.publicationVersion < 0 || typeof p.isPublished !== 'boolean'
      || (m.publicTitle !== null && typeof m.publicTitle !== 'string')
      || ![m.publicStartsAt, m.publicEndsAt].every((v) => v === null || (Number.isSafeInteger(v) && Math.abs(v) <= 8640000000000000))) throw new Error('Invalid saved management record.');
  if (INFORMATION_TYPES.includes(record.contentType)) validateInformationData(record.contentType, record.contentData);
  else if (record.contentType === 'countdown') {
    if (!Number.isSafeInteger(record.targetAt) || Math.abs(record.targetAt) > 8640000000000000) throw new Error('Invalid countdown.');
  } else if (record.contentType !== undefined) throw new Error('Invalid content type.');
}
function canLeave() {
  return !selected || byId('manage-priority').value === String(selected.management.displayPriority)
    || window.confirm('Discard this unapplied display priority? No content has been saved or published.');
}
function select(record) {
  validate(record);
  selected = record;
  const m = record.management;
  byId('manage-selected').hidden = false;
  byId('manage-heading').textContent = `Saved record #${record.id}`;
  byId('manage-open-editor').href = `/staff/drafts?draft=${record.id}`;
  byId('manage-record').textContent = `Private saved title: ${record.title} · draft version ${record.version} · ${m.isArchived ? 'Archived' : 'Not archived'}`;
  byId('manage-public').textContent = m.publicTitle === null ? 'No public snapshot exists.'
    : `Last public snapshot title: ${m.publicTitle} · ${record.publication.isPublished ? 'Published; visibility depends on schedule and feed cap' : 'Withdrawn; not in feed'}`;
  const time = (v) => v === null ? 'no bound' : new Date(v).toISOString();
  byId('manage-schedule').textContent = m.publicTitle === null ? 'No public schedule.'
    : `Snapshot schedule (UTC): starts ${time(m.publicStartsAt)}, ends ${time(m.publicEndsAt)}. Private edits do not change this schedule.`;
  byId('manage-body').textContent = record.body;
  byId('manage-type').textContent = `Private content type: ${record.contentType ?? 'announcement'}${record.contentType === 'countdown' ? ` · Target UTC: ${time(record.targetAt)}` : ''} · Private display window: ${time(record.startsAt)} to ${time(record.endsAt)} (UTC)`;
  renderInformation(byId('manage-information'), record.contentType, record.contentData);
  byId('manage-priority').value = String(m.displayPriority);
  controls();
}
function render() {
  byId('manage-list').replaceChildren();
  for (const record of records) {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `${record.title} (#${record.id}) · priority ${record.management.displayPriority}`;
    button.addEventListener('click', () => {
      if (busy || !verified || !canLeave()) return;
      select(record);
      byId('manage-heading').focus();
    });
    li.append(button);
    byId('manage-list').append(li);
  }
  byId('manage-page-note').textContent = `${records.length} records on this page · ${archived ? 'Archived' : 'Active'} · after ID ${after}.`;
}
async function page({ start = after, history = previous, view = archived } = {}) {
  if (busy || !canLeave()) { byId('manage-view').value = String(archived); return; }
  const ticket = epoch;
  controls(true);
  try {
    const session = await request('/auth/session');
    if (session.role !== 'publisher' || !session.draftEditingEnabled) throw new Error('Staff management unavailable.');
    const token = await loadCsrf();
    const result = await request(`/staff/api/playlist?archived=${view}${start ? `&after=${start}` : ''}`);
    if (ticket !== epoch) return;
    if (!Array.isArray(result.records) || result.records.length > 100 || result.limit !== 100
        || (result.nextAfter !== null && (!Number.isSafeInteger(result.nextAfter) || result.nextAfter <= start))) throw new Error('Invalid page.');
    for (const record of result.records) {
      validate(record);
      if (record.management.isArchived !== view || record.id <= start) throw new Error('Wrong page state.');
    }
    csrf = token;
    records = result.records;
    nextAfter = result.nextAfter;
    after = start;
    previous = history.slice();
    archived = view;
    byId('manage-view').value = String(view);
    clearSelection();
    verified = true;
    byId('manage-workspace').hidden = false;
    byId('manage-reconnect').hidden = true;
    byId('manage-signin').hidden = true;
    render();
    announce('Saved management page loaded. No content was saved, ordered, archived or published.');
  } catch (error) { if (ticket === epoch) failed(error); } finally { controls(false); }
}
async function act(action) {
  if (busy || !verified || !selected || (selected.management.isArchived !== (action === 'restore'))) return;
  const record = selected;
  const raw = byId('manage-priority').value;
  const priority = raw.trim() === '' ? NaN : Number(raw);
  if (action === 'priority' && (!Number.isInteger(priority) || priority < 1 || priority > 999999)) {
    announce('Enter a whole display priority from 1 to 999999; blank is not a priority.', true); return;
  }
  if (action !== 'priority' && !canLeave()) return;
  if (action === 'archive' && !window.confirm(`Archive saved record #${record.id}: ${record.title}? ${record.publication.isPublished ? 'Its active public snapshot will be withdrawn.' : 'It has no active public snapshot.'} Saved data is retained.`)) return;
  const ticket = epoch;
  controls(true);
  announce(action === 'priority' ? 'Applying display priority…' : action === 'archive' ? 'Archiving saved record…' : 'Restoring private draft…');
  let attempted = false;
  try {
    const token = await loadCsrf();
    if (ticket !== epoch) return;
    csrf = token;
    attempted = true;
    const result = await request(`/staff/api/drafts/${record.id}/${action}`, { version: record.version,
      publicationVersion: record.publication.publicationVersion, managementVersion: record.management.managementVersion,
      ...(action === 'priority' ? { priority } : {}) });
    if (ticket !== epoch) return;
    validate(result);
    if (result.id !== record.id || result.version !== record.version + Number(action !== 'priority')
        || result.management.managementVersion !== record.management.managementVersion + 1
        || result.publication.publicationVersion !== record.publication.publicationVersion + Number(action === 'archive' && record.publication.isPublished)
        || result.management.isArchived !== (action === 'archive')
        || result.management.displayPriority !== (action === 'priority' ? priority : record.management.displayPriority)
        || (action !== 'priority' && result.publication.isPublished)) throw new Error('Action confirmation mismatch.');
    records = records.filter((r) => r.id !== record.id);
    if (action === 'priority') { records.push(result); records.sort((a, b) => a.id - b.id); select(result); }
    else clearSelection();
    render();
    announce(action === 'priority' ? 'Display priority applied. Public rotation may change on the next successful feed refresh; snapshot content is unchanged.'
      : action === 'archive' ? 'Record archived; any active snapshot was withdrawn. Saved data retained.'
        : 'Private draft restored. Nothing republished. Review the saved content in the draft editor before publishing.');
  } catch (error) { if (ticket === epoch) failed(error, attempted); } finally { controls(false); }
}
byId('manage-open-editor').addEventListener('click', (event) => {
  if (busy || !verified || !selected || !canLeave()) event.preventDefault();
});
byId('manage-priority-form').addEventListener('submit', (event) => { event.preventDefault(); void act('priority'); });
byId('manage-archive').addEventListener('click', () => { void act('archive'); });
byId('manage-restore').addEventListener('click', () => { void act('restore'); });
byId('manage-refresh').addEventListener('click', () => { void page(); });
byId('manage-reconnect').addEventListener('click', () => { void page({ start: 0, history: [] }); });
byId('manage-view').addEventListener('change', () => { void page({ start: 0, history: [], view: byId('manage-view').value === 'true' }); });
byId('manage-next').addEventListener('click', () => { if (nextAfter !== null) void page({ start: nextAfter, history: [...previous, after] }); });
byId('manage-previous').addEventListener('click', () => { if (previous.length) void page({ start: previous.at(-1), history: previous.slice(0, -1) }); });
byId('manage-logout').addEventListener('click', async () => {
  if (busy || !verified) return;
  controls(true);
  try { csrf = await loadCsrf(); await request('/auth/logout', {}); clearPrivate(); window.location.assign('/auth/sign-in'); }
  catch (error) { failed(error); } finally { controls(false); }
});
async function checkSession() {
  if (busy || !verified || checking) return;
  checking = true;
  const ticket = epoch;
  try { await request('/auth/session'); } catch (error) { if (ticket === epoch) failed(error); }
  finally { checking = false; controls(); }
}
window.addEventListener('focus', () => { void checkSession(); });
window.setInterval(() => { void checkSession(); }, 60_000);
void page();
