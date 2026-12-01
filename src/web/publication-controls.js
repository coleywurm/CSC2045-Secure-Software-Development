import { renderInformation } from '/display-assets/information-view.js';
import { INFORMATION_NAMES } from '/display-assets/information-data.js';

export function createPublicationControls({
  request, loadCsrf, announce, getDraft, isDirty, isAllowed,
  onBusy, handleError, errorStatus, onUnconfirmed,
}) {
  const byId = (id) => document.getElementById(id);
  const panel = byId('publication-panel');
  const note = byId('publication-status');
  const actions = byId('publication-actions');
  const refresh = byId('publication-refresh');
  const reviewButton = byId('review-publication');
  const withdrawButton = byId('withdraw-publication');
  const preview = byId('publication-review');
  const consent = byId('publication-consent');
  const confirm = byId('confirm-publication');
  let state = null;
  let review = null;
  let busy = false;
  let uncertain = false;

  function validate(value) {
    if (!value || !Number.isSafeInteger(value.publicationVersion) || value.publicationVersion < 0
        || typeof value.isPublished !== 'boolean'
        || (value.publicationVersion === 0 && (value.isPublished || value.sourceVersion !== null))
        || (value.publicationVersion > 0 && (!Number.isSafeInteger(value.sourceVersion) || value.sourceVersion <= 0))) {
      throw new Error('Invalid publication response.');
    }
  }
  function closeReview() {
    review = null;
    consent.checked = false;
    preview.hidden = true;
    renderInformation(byId('publication-review-information'), null);
    confirm.disabled = true;
    for (const id of ['publication-review-title', 'publication-review-body', 'publication-review-schedule', 'publication-review-type']) {
      byId(id).textContent = '';
    }
  }
  function setBusy(value) {
    busy = value;
    const draft = getDraft();
    refresh.disabled = value || !isAllowed() || draft === null;
    actions.disabled = value || !isAllowed() || draft === null || !state || uncertain;
    reviewButton.disabled = actions.disabled;
    withdrawButton.disabled = actions.disabled || !state?.isPublished;
    confirm.disabled = actions.disabled || !review || !consent.checked || isDirty();
  }
  function render() {
    const draft = getDraft();
    panel.hidden = draft === null;
    if (!draft || !state) { note.textContent = ''; return; }
    if (!state.isPublished) {
      note.textContent = state.publicationVersion === 0
        ? 'No published copy. This draft remains private.'
        : 'Published copy withdrawn. The private draft remains saved.';
    } else {
      note.textContent = `A separate copy of saved draft version ${state.sourceVersion} is published. `
        + (draft.version === state.sourceVersion
          ? 'The current saved draft matches that version.'
          : `Current draft version ${draft.version} has not replaced that copy.`);
    }
  }
  function apply(value) {
    validate(value);
    state = { ...value };
    uncertain = false;
    closeReview();
    render();
  }
  function failed(error, attempted) {
    closeReview();
    const status = errorStatus(error);
    if (attempted && (status === null || status >= 500)) {
      uncertain = true;
      onUnconfirmed();
      announce('Publication result is unconfirmed. Reconnect and inspect publication status before acting again.', true);
    } else if (status === 409) {
      announce('Draft or publication changed. Typed edits are unchanged. Reload the saved version and refresh publication status before reviewing again.', true);
    } else handleError(error);
  }

  reviewButton.addEventListener('click', () => {
    if (busy || actions.disabled || !state) return;
    if (isDirty()) {
      closeReview();
      announce('Save or reload your typed changes before reviewing publication. Only a saved version can be published.', true);
      return;
    }
    const draft = getDraft();
    review = { id: draft.id, version: draft.version, publicationVersion: state.publicationVersion };
    byId('publication-review-heading').textContent = `Review saved draft version ${draft.version}`;
    byId('publication-review-title').textContent = draft.title;
    byId('publication-review-body').textContent = draft.body;
    const time = (value) => value === null ? 'no bound' : new Date(value).toISOString();
    byId('publication-review-schedule').textContent = `Starts: ${time(draft.startsAt)} · Ends: ${time(draft.endsAt)} (UTC)`;
    byId('publication-review-type').textContent = draft.contentType === 'countdown'
      ? `Countdown · Target (UTC): ${new Date(draft.targetAt).toISOString()} · At zero: Countdown complete`
      : INFORMATION_NAMES[draft.contentType] ? `${INFORMATION_NAMES[draft.contentType]} · Course demo, not a connected service`
        : 'Announcement · No countdown target';
    renderInformation(byId('publication-review-information'), draft.contentType, draft.contentData);
    consent.checked = false;
    preview.hidden = false;
    setBusy(false);
    announce('Review the saved copy. Nothing has been published by this review.');
    consent.focus();
  });
  consent.addEventListener('change', () => setBusy(busy));
  confirm.addEventListener('click', async () => {
    if (busy || actions.disabled || !review || !consent.checked) return;
    const draft = getDraft();
    if (isDirty() || draft.id !== review.id || draft.version !== review.version
        || state.publicationVersion !== review.publicationVersion) {
      closeReview();
      announce('Saved draft or review changed. Save/reload and review again before publishing.', true);
      return;
    }
    const expected = { ...review };
    onBusy(true);
    announce('Publishing the reviewed saved copy…');
    let attempted = false;
    try {
      await loadCsrf();
      attempted = true;
      const result = await request(`/staff/api/drafts/${expected.id}/publish`, {
        method: 'POST', data: { version: expected.version, publicationVersion: expected.publicationVersion },
      });
      if (!result.isPublished || result.sourceVersion !== expected.version
          || result.publicationVersion !== expected.publicationVersion + 1) {
        throw new Error('Publication confirmation did not match the reviewed action.');
      }
      apply(result);
      announce(`Saved draft version ${expected.version} published as a separate copy. Its schedule controls feed eligibility.`);
    } catch (error) { failed(error, attempted); } finally { onBusy(false); }
  });
  withdrawButton.addEventListener('click', async () => {
    if (busy || actions.disabled || !state?.isPublished) return;
    const draft = getDraft();
    const expected = { id: draft.id, publicationVersion: state.publicationVersion, sourceVersion: state.sourceVersion };
    if (!window.confirm(`Withdraw the published copy of draft #${expected.id}, saved version ${expected.sourceVersion}? The private draft stays saved.`)) return;
    closeReview();
    onBusy(true);
    announce('Withdrawing the published copy…');
    let attempted = false;
    try {
      await loadCsrf();
      attempted = true;
      const result = await request(`/staff/api/drafts/${expected.id}/withdraw`, {
        method: 'POST', data: { publicationVersion: expected.publicationVersion },
      });
      if (result.isPublished !== false || result.sourceVersion !== expected.sourceVersion
          || result.publicationVersion !== expected.publicationVersion + 1) {
        throw new Error('Withdrawal confirmation did not match the reviewed action.');
      }
      apply(result);
      announce('Published copy withdrawn. The private draft is unchanged.');
    } catch (error) { failed(error, attempted); } finally { onBusy(false); }
  });
  refresh.addEventListener('click', async () => {
    if (busy || !isAllowed() || !getDraft()) return;
    onBusy(true);
    try {
      apply(await request(`/staff/api/drafts/${getDraft().id}/publication`));
      announce('Publication status refreshed. Typed draft edits are unchanged; a new review is required before publishing.');
    } catch (error) { failed(error, false); } finally { onBusy(false); }
  });

  return {
    validate, setBusy,
    setDraft(draft) { apply(draft.publication); },
    reset() { state = null; uncertain = false; closeReview(); render(); },
    invalidateReview() {
      const hadReview = review !== null;
      closeReview();
      setBusy(busy);
      if (hadReview) announce('Review cancelled because typed fields changed. Save or reload, then review again.');
    },
    isUnconfirmed() { return uncertain; },
  };
}
