import { createInformationEditor } from '/staff/information-editor.js';
import { INFORMATION_TYPES, INFORMATION_LIMITS } from '/display-assets/information-data.js';
import { createPublicationControls } from '/staff/publication-controls.js';

const byId = (id) => document.getElementById(id);
const workspace = byId('editor-workspace');
const form = byId('draft-form');
const fields = byId('draft-fields');
const listControls = byId('list-controls');
const list = byId('draft-list');
const title = byId('draft-title');
const body = byId('draft-body');
const startsAt = byId('draft-start');
const endsAt = byId('draft-end');
const contentType = byId('draft-type');
const targetAt = byId('draft-target');
const information = createInformationEditor();
function syncType() {
  const countdown = contentType.value === 'countdown';
  byId('countdown-fields').hidden = !countdown;
  targetAt.disabled = !countdown;
  targetAt.required = countdown;
  if (!countdown) targetAt.value = '';
  information.show(contentType.value);
  const limit = INFORMATION_TYPES.includes(contentType.value) ? INFORMATION_LIMITS.introduction : 2000;
  body.maxLength = limit;
  byId('body-help').textContent = `Maximum ${limit} characters. Plain text; structured screens use this as a short introduction.`;
}
const heading = byId('draft-heading');
const versionNote = byId('draft-version');
const save = byId('save-draft');
const reload = byId('reload-draft');
const retry = byId('editor-retry');
const signOut = byId('editor-sign-out');
const message = byId('editor-message');
let current = null;
let drafts = [];
let csrfToken = null;
let busy = false;
let verified = false;
let hasEditorState = false;
let saveUnconfirmed = false;
let checkingSession = false;

class RequestError extends Error {
  constructor(status, detail) { super(detail || 'Draft request failed.'); this.status = status; }
}
class InputError extends Error {}

const publications = createPublicationControls({
  request, loadCsrf, announce,
  getDraft: () => current,
  isDirty: () => {
    if (!current) return true;
    try {
      return title.value !== current.title || body.value !== current.body
        || readTime(startsAt) !== current.startsAt || readTime(endsAt) !== current.endsAt
        || contentType.value !== (current.contentType ?? 'announcement')
        || readTime(targetAt) !== (current.targetAt ?? null)
        || JSON.stringify(information.read(contentType.value)) !== JSON.stringify(current.contentData);
    } catch { return true; }
  },
  isAllowed: () => verified && !saveUnconfirmed && !current?.management?.isArchived,
  onBusy: setBusy, handleError,
  errorStatus: (error) => error instanceof RequestError ? error.status : null,
  onUnconfirmed: () => connectionFailed(false),
});

function announce(text, error = false) {
  message.textContent = text;
  message.dataset.error = String(error);
  message.setAttribute('role', error ? 'alert' : 'status');
  message.setAttribute('aria-live', error ? 'assertive' : 'polite');
}
function setBusy(value) {
  busy = value;
  fields.disabled = value || !verified || !!current?.management?.isArchived;
  listControls.disabled = value || !verified;
  signOut.disabled = value || !verified;
  retry.disabled = value;
  save.disabled = value || !verified || saveUnconfirmed || !!current?.management?.isArchived;
  reload.disabled = value || !verified || current === null;
  form.setAttribute('aria-busy', String(value));
  publications.setBusy(value);
}
async function request(path, { method = 'GET', data } = {}) {
  const response = await fetch(path, {
    method, credentials: 'same-origin', cache: 'no-store', redirect: 'error',
    signal: AbortSignal.timeout(10_000),
    headers: ['POST', 'PUT'].includes(method)
      ? { 'content-type': 'application/json', 'x-csrf-token': csrfToken,
        ...(path.endsWith('/publish') ? { 'x-publication-review-version': '4' } : {}) } : {},
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  if (!response.ok) {
    let detail;
    try { detail = (await response.json()).error; } catch { /* Never reflect a raw response. */ }
    throw new RequestError(response.status, typeof detail === 'string' ? detail : undefined);
  }
  return response.status === 204 ? null : response.json();
}
async function loadCsrf() {
  const data = await request('/auth/csrf');
  if (!/^[a-f0-9]{64}$/.test(data.csrfToken)) throw new Error('Invalid token response.');
  csrfToken = data.csrfToken;
}
function renderList() {
  list.replaceChildren();
  byId('empty-list').hidden = drafts.length !== 0;
  for (const draft of drafts) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `${draft.title} (draft #${draft.id})`;
    button.setAttribute('aria-pressed', String(current?.id === draft.id));
    button.addEventListener('click', () => { void loadDraft(draft.id); });
    item.append(button);
    list.append(item);
  }
}
function resetDraft() {
  form.reset();
  information.reset();
  syncType();
  current = null;
  hasEditorState = true;
  saveUnconfirmed = false;
  heading.textContent = 'New draft';
  versionNote.textContent = 'Not saved yet.';
  save.textContent = 'Save draft';
  publications.reset();
  renderList();
}
function formatTime(value) {
  if (value === null) return '';
  if (!Number.isSafeInteger(value)) throw new Error('Invalid schedule response.');
  const probe = document.createElement('input');
  probe.type = 'datetime-local';
  probe.step = '0.001';
  probe.value = new Date(value).toISOString().slice(0, -1);
  if (!probe.value || Date.parse(`${probe.value}Z`) !== value) {
    throw new InputError('That saved time cannot be shown by this browser. The previous draft and typed fields are unchanged.');
  }
  return probe.value;
}
function selectDraft(draft) {
  if (!Number.isSafeInteger(draft.id) || draft.id <= 0 || !Number.isSafeInteger(draft.version)
      || draft.version <= 0 || typeof draft.title !== 'string' || typeof draft.body !== 'string') {
    throw new Error('Invalid draft response.');
  }
  // Validate status and both controls before changing any field or selected record.
  publications.validate(draft.publication);
  const start = formatTime(draft.startsAt);
  const end = formatTime(draft.endsAt);
  const kind = draft.contentType === undefined ? 'announcement' : draft.contentType;
  if (!['announcement', 'countdown', ...INFORMATION_TYPES].includes(kind)
      || (kind === 'countdown' && !Number.isSafeInteger(draft.targetAt))
      || (kind !== 'countdown' && draft.targetAt !== undefined && draft.targetAt !== null)) throw new Error('Invalid content response.');
  const target = formatTime(draft.targetAt ?? null);
  const applyInformation = information.prepare(kind, draft.contentData);
  contentType.value = kind;
  targetAt.value = target;
  applyInformation();
  syncType();
  startsAt.value = start;
  endsAt.value = end;
  title.value = draft.title;
  body.value = draft.body;
  current = draft;
  hasEditorState = true;
  saveUnconfirmed = false;
  heading.textContent = `Edit draft #${draft.id}`;
  versionNote.textContent = `Draft #${draft.id} · loaded version ${draft.version} · private draft${draft.management?.isArchived ? ' · Archived: read only; restore through playlist management' : ''}`;
  save.textContent = 'Save changes';
  publications.setDraft(draft);
  renderList();
}
function endSession() {
  verified = false;
  csrfToken = null;
  drafts = [];
  resetDraft();
  hasEditorState = false;
  workspace.hidden = true;
  retry.hidden = true;
  byId('sign-in-again').hidden = false;
  announce('Your session ended. Unsaved edits were cleared. Sign in again.', true);
}
function connectionFailed(unconfirmedSave = false) {
  verified = false;
  csrfToken = null;
  saveUnconfirmed ||= unconfirmedSave;
  workspace.hidden = true; // Retain typed text only in this tab, never browser storage.
  retry.hidden = false;
  announce(saveUnconfirmed
    ? 'Save result is unconfirmed. Reconnect and inspect saved drafts before saving again.'
    : 'Connection interrupted. Unsaved text is kept only in this tab. Reconnect before continuing.', true);
}
function handleError(error, writeAttempted = false) {
  if (writeAttempted && !(error instanceof RequestError)) return connectionFailed(true);
  if (error instanceof RequestError && error.status === 401) return endSession();
  if (error instanceof RequestError && error.status === 409) {
    announce('This draft changed in another tab. Your typed text is unchanged. Reload the saved version before saving.', true);
  } else if (error instanceof InputError || (error instanceof RequestError && [400, 413].includes(error.status))) {
    announce(error.message, true);
  } else if (error instanceof RequestError && error.status === 403) {
    announce('Request verification failed. Reload this page before continuing.', true);
  } else if (error instanceof RequestError && error.status === 404) {
    announce('Draft not found. Refresh the list.', true);
  } else {
    connectionFailed(writeAttempted);
  }
}
async function initialize() {
  if (busy) return;
  setBusy(true);
  workspace.hidden = true;
  retry.hidden = true;
  byId('sign-in-again').hidden = true;
  try {
    const session = await request('/auth/session');
    if (session.role !== 'publisher' || !session.draftEditingEnabled) {
      throw new Error('Draft editor is not configured.');
    }
    await loadCsrf();
    const result = await request('/staff/api/drafts');
    if (!Array.isArray(result.drafts) || result.drafts.length > 100) throw new Error('Invalid list.');
    drafts = result.drafts;
    const recovering = hasEditorState;
    if (!hasEditorState) {
      const query = window.location.search;
      const match = /^\?draft=([1-9]\d*)$/.exec(query);
      if (query && (!match || !Number.isSafeInteger(Number(match[1])))) throw new Error('Invalid saved-record link.');
      if (match) selectDraft(await request(`/staff/api/drafts/${Number(match[1])}`));
      else resetDraft();
    } else renderList();
    verified = true;
    workspace.hidden = false;
    announce(saveUnconfirmed
      ? 'Reconnected. Previous save result is unknown. Inspect a saved draft or choose New draft before saving again.'
      : publications.isUnconfirmed() ? 'Reconnected. Publication result is unknown. Refresh publication status or reload the saved draft before acting again.'
      : recovering ? 'Reconnected. Retained edits have not been saved. Reload a saved version if needed.'
        : 'Drafts loaded. Saving does not publish.');
  } catch (error) {
    handleError(error);
  } finally { setBusy(false); }
}
async function loadDraft(id) {
  if (busy || !verified) return;
  setBusy(true);
  try {
    selectDraft(await request(`/staff/api/drafts/${id}`));
    announce('Saved draft loaded. Changes are not saved until you choose Save changes.');
    heading.focus();
  } catch (error) { handleError(error); } finally { setBusy(false); }
}
function readTime(control) {
  if (!control.value) return null;
  const value = Date.parse(`${control.value}Z`);
  if (!Number.isSafeInteger(value)) throw new InputError('Enter valid UTC schedule times.');
  return value;
}
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (busy || !verified || saveUnconfirmed || current?.management?.isArchived) return;
  setBusy(true);
  announce('Saving draft…');
  let writeAttempted = false;
  try {
    const input = { title: title.value, body: body.value, startsAt: readTime(startsAt), endsAt: readTime(endsAt),
      contentType: contentType.value, targetAt: readTime(targetAt) };
    try { input.contentData = information.read(input.contentType); }
    catch (error) { throw new InputError(error.message); }
    if (input.contentType === 'countdown' && input.targetAt === null) throw new InputError('Enter a countdown target in UTC.');
    if (!input.title.trim() || !input.body.trim()) throw new InputError('Title and announcement text must not be blank.');
    if (input.startsAt !== null && input.endsAt !== null && input.endsAt <= input.startsAt) {
      throw new InputError('End must be later than start.');
    }
    await loadCsrf();
    writeAttempted = true;
    const saved = await request(current ? `/staff/api/drafts/${current.id}` : '/staff/api/drafts', {
      method: current ? 'PUT' : 'POST', data: current ? { ...input, version: current.version } : input,
    });
    drafts = [saved, ...drafts.filter((draft) => draft.id !== saved.id)]
      .sort((a, b) => b.updatedAt - a.updatedAt || b.id - a.id).slice(0, 100);
    selectDraft(saved);
    announce('Draft saved. Not published.');
    heading.focus();
  } catch (error) { handleError(error, writeAttempted); } finally { setBusy(false); }
});
form.addEventListener('input', () => publications.invalidateReview());
contentType.addEventListener('change', () => { syncType(); publications.invalidateReview(); });
byId('new-draft').addEventListener('click', () => {
  if (busy || !verified) return;
  resetDraft();
  setBusy(false);
  announce('New unsaved draft. Saving does not publish.');
  title.focus();
});
byId('refresh-drafts').addEventListener('click', async () => {
  if (busy || !verified) return;
  setBusy(true);
  try {
    drafts = (await request('/staff/api/drafts')).drafts;
    renderList();
    announce('List refreshed. Typed edits and their loaded version are unchanged.');
  } catch (error) { handleError(error); } finally { setBusy(false); }
});
byId('manage-playlist-link').addEventListener('click', (event) => {
  if (busy || !verified) { event.preventDefault(); return; }
  let dirty = false;
  if (current) {
    try {
      dirty = title.value !== current.title || body.value !== current.body
        || readTime(startsAt) !== current.startsAt || readTime(endsAt) !== current.endsAt
        || contentType.value !== (current.contentType ?? 'announcement') || readTime(targetAt) !== (current.targetAt ?? null)
        || JSON.stringify(information.read(contentType.value)) !== JSON.stringify(current.contentData);
    } catch { dirty = true; }
  } else dirty = !!(title.value || body.value || startsAt.value || endsAt.value || contentType.value !== 'announcement');
  if (dirty && !window.confirm('Discard unsaved content and open playlist management? Saving content never publishes it.')) event.preventDefault();
});
reload.addEventListener('click', () => { if (current) void loadDraft(current.id); });
retry.addEventListener('click', () => { void initialize(); });
signOut.addEventListener('click', async () => {
  if (busy || !verified) return;
  setBusy(true);
  try {
    await loadCsrf();
    await request('/auth/logout', { method: 'POST' });
    endSession();
    window.location.assign('/auth/sign-in');
  } catch (error) { handleError(error); } finally { setBusy(false); }
});
async function checkSession() {
  if (busy || !verified || checkingSession) return;
  checkingSession = true; // Background checks must not steal focus or disable typed input.
  try { await request('/auth/session'); } catch (error) { handleError(error); } finally {
    checkingSession = false;
    setBusy(busy);
  }
}
window.addEventListener('focus', () => { void checkSession(); });
window.setInterval(() => { void checkSession(); }, 60_000);
void initialize();
