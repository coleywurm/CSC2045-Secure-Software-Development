const form = document.querySelector('#sign-in-form');
const credentials = document.querySelector('#credentials');
const username = document.querySelector('#username');
const password = document.querySelector('#password');
const panel = document.querySelector('#session-panel');
const accountName = document.querySelector('#account-name');
const editorLink = document.querySelector('#draft-editor-link');
const workspaceNote = document.querySelector('#workspace-note');
const sessionHeading = document.querySelector('#session-heading');
const signOut = document.querySelector('#sign-out');
const retry = document.querySelector('#retry');
const message = document.querySelector('#message');
let csrfToken = null;
let authenticated = false;
let busy = false;

class RequestError extends Error {
  constructor(status) {
    super('Local demo request failed.');
    this.status = status;
  }
}

function announce(text, error = false) {
  message.dataset.error = String(error);
  message.setAttribute('role', error ? 'alert' : 'status');
  message.setAttribute('aria-live', error ? 'assertive' : 'polite');
  message.textContent = text;
}

function setBusy(value) {
  busy = value;
  credentials.disabled = value || !csrfToken || authenticated;
  signOut.disabled = value;
  retry.disabled = value;
  form.setAttribute('aria-busy', String(value));
  panel.setAttribute('aria-busy', String(value));
}

async function request(path, { method = 'GET', body } = {}) {
  const response = await fetch(path, {
    method, credentials: 'same-origin', cache: 'no-store', redirect: 'error',
    signal: AbortSignal.timeout(10_000),
    headers: method === 'POST' ? { 'content-type': 'application/json', 'x-csrf-token': csrfToken } : {},
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new RequestError(response.status);
  return response.status === 204 ? null : response.json();
}

async function loadCsrf() {
  const result = await request('/auth/csrf');
  if (typeof result.csrfToken !== 'string' || !/^[a-f0-9]{64}$/.test(result.csrfToken)) {
    throw new Error('Invalid response.');
  }
  csrfToken = result.csrfToken;
}

function showSession(session, moveFocus = false) {
  if (session.role !== 'publisher' || typeof session.username !== 'string') {
    throw new Error('Invalid response.');
  }
  authenticated = true;
  accountName.textContent = `Signed in as ${session.username}.`;
  editorLink.hidden = !session.draftEditingEnabled;
  workspaceNote.textContent = session.draftEditingEnabled
    ? 'Draft editing is available. Saving a draft does not publish it.'
    : 'Announcement editing is not configured for this instance.';
  form.hidden = true;
  panel.hidden = false;
  retry.hidden = true;
  announce('Demo session active.');
  if (moveFocus) sessionHeading.focus();
}

function connectionFailed() {
  authenticated = false;
  csrfToken = null;
  accountName.textContent = '';
  panel.hidden = true;
  form.hidden = false;
  retry.hidden = false;
  password.value = '';
  announce('Unable to confirm the local demo connection. Retry when it is available.', true);
}

async function initialize(notice = '') {
  if (busy) return;
  setBusy(true);
  authenticated = false;
  csrfToken = null;
  accountName.textContent = '';
  panel.hidden = true;
  form.hidden = false;
  retry.hidden = true;
  password.value = '';
  try {
    let session = null;
    try { session = await request('/auth/session'); } catch (error) {
      if (!(error instanceof RequestError) || error.status !== 401) throw error;
    }
    await loadCsrf();
    if (session) showSession(session);
    else announce(notice || 'Use your configured demo account to sign in.');
  } catch {
    connectionFailed();
  } finally {
    setBusy(false);
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (busy || !csrfToken) return;
  const attempt = { username: username.value.trim(), password: password.value };
  password.value = '';
  setBusy(true);
  announce('Signing in…');
  try {
    await loadCsrf();
    await request('/auth/login', { method: 'POST', body: attempt });
    await loadCsrf(); // Login rotated both session ID and CSRF token.
    showSession(await request('/auth/session'), true);
  } catch (error) {
    if (error instanceof RequestError && error.status === 401) {
      announce('Invalid username or password.', true);
    } else if (error instanceof RequestError && error.status === 429) {
      announce('Too many sign-in attempts. Wait before trying again.', true);
    } else {
      connectionFailed();
    }
  } finally {
    attempt.password = ''; // Do not retain a password in UI state or browser storage.
    setBusy(false);
    if (!authenticated && csrfToken) password.focus();
  }
});

signOut.addEventListener('click', async () => {
  if (busy) return;
  setBusy(true);
  announce('Signing out…');
  let notice;
  try {
    await loadCsrf();
    await request('/auth/logout', { method: 'POST' });
    notice = 'Signed out.';
  } catch (error) {
    if (error instanceof RequestError && error.status === 401) {
      notice = 'Your session ended. Sign in again.';
    } else {
      connectionFailed();
      setBusy(false);
      return;
    }
  }
  authenticated = false;
  csrfToken = null;
  setBusy(false);
  await initialize(notice);
  if (csrfToken) username.focus();
});

async function checkSession() {
  if (!authenticated || busy) return;
  setBusy(true);
  let expired = false;
  try {
    showSession(await request('/auth/session'));
  } catch (error) {
    if (error instanceof RequestError && error.status === 401) expired = true;
    else connectionFailed();
  } finally {
    setBusy(false);
  }
  if (expired) {
    await initialize('Your session ended. Sign in again.');
    if (csrfToken) username.focus();
  }
}

retry.addEventListener('click', () => { void initialize(); });
window.addEventListener('focus', () => { void checkSession(); });
window.setInterval(() => { void checkSession(); }, 60_000);
void initialize();
