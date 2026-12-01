# Explicit publication snapshots and withdrawal

## Scope and status

A configured demo publisher can deliberately publish a saved announcement version or withdraw its public copy. Drafts and publication snapshots are separate SQLite tables. Saving a later draft never updates the public copy. A minimal anonymous **JSON display feed** reads only active, schedule-eligible snapshots; this original snapshot increment is not a visual player, RSS ingestion, rotation or all eight templates. The later local single-announcement screen is documented separately in public-snapshot-player.md.

This snapshot increment was merged with separate explicit approval as PR#6 at15b6d81. Both Docker hosts passed by student report; actual GitHub push46588906912, PR46588914848 and post-merge main46589659482 passed275Node/44browser cases plus syntax/lint/audit0. Actual user account/content setup and deployment remain pending. No real credentials, student data or working-tree demo database were created. Temporary synthetic apps/databases were closed/removed. Existing demo auth/private native storage restrictions remain unchanged; nothing is exposed on campus/public networking by this local work.

## Later structured-countdown extension

The newer local countdown increment adds validated contentType/targetAt on countdown items, serverNow on the feed envelope, transactional schema upgrades and countdown-aware review protocol2. See structured-countdown.md for the exact contract, compatibility/reload behavior and359Node/87browser verification. The original announcement projection/actions below remain the baseline, not the complete new countdown contract.

## Deliberate UI actions

Save the draft first. **Review publication** shows only its saved title, plain text and UTC schedule. Reviewing alone publishes nothing. Confirmation is unchecked by default; the user must check it and choose **Publish reviewed version**. Typing after review cancels that review, and unsaved differences must be saved/reloaded before another review. This UI confirmation is a safety mechanism, not a replacement for server authorization.

Publishing immediately replaces any previous snapshot for that draft. If the replacement has a future start or expired end, it may leave the item out of the feed immediately; the old copy is not a scheduled fallback. There is one current snapshot per draft, not a queue of future releases. Private editing is still possible without altering that snapshot.

**Withdraw published copy** asks for confirmation and removes the active copy from subsequent fresh feed responses. It does not save typed edits, delete the draft, erase the retained private snapshot/tombstone, erase backups or revoke copies already read elsewhere. No real-data retention/erasure policy has been approved. Withdrawal/republication versions never reset to0; stale pre-withdrawal actions cannot silently revive content.

The publication panel distinguishes saved draft version from published source version and offers an explicit status refresh without overwriting typed fields. Every publication attempt requires a new review/confirmation. A stale draft or publication response409 leaves text unchanged and requires reload/status review. Session expiry clears private UI and denies the action.

Lost or mismatched success responses are reported as **unconfirmed**, not successful. Reconnect does not automatically repeat an action; refresh publication status or reload the saved draft before another action. This is a UI safety gate plus version preconditions, not a global exactly-once/idempotency service. A response claiming the wrong source/version cannot falsely confirm a different reviewed action.

## Protected action API and storage

Existing actual loopback peer/Host/Origin, publisher and CSRF guards cover all staff action routes. The public feed has no state-changing operations. APIs accept only version fields, never caller-provided snapshot text, role, publication status or timestamps:

- GET `/staff/api/drafts/:id/publication`: private status (`publicationVersion`, active flag, source version, opaque public ID and publication/withdrawal times). Never-published status has version0. Staff draft views also attach this private status; public feed never uses those views.
- POST `/staff/api/drafts/:id/publish`: JSON `{ "version": 1, "publicationVersion": 0 }` for the versions actually reviewed. Bodies limited to2KiB. Missing/extra/invalid fields400, absent draft404, changed saved/publication version409.
- POST `/staff/api/drafts/:id/withdraw`: JSON `{ "publicationVersion": 1 }`. Missing/extra/invalid fields400; stale/already-inactive state409. It does not require saving a dirty draft.

`BEGIN IMMEDIATE` transactions re-read both saved draft and publication state before copying/replacing data. Publication copies validated stored title/body/schedule using parameterized SQL, assigns a separate random UUID public ID and advances its own version. Withdrawal updates only the active marker/version/time. A rollback leaves previous state intact. This is synchronous single-process demo storage, not distributed transactional delivery or production scalability certification.

The additive `announcement_publications` schema does not backfill/publish existing private drafts. An inactive retained row preserves the version precondition after withdrawal. Existing private data directory/file requirements remain0700/0600 with explicit DEMO_DRAFT_DB; no new implicit storage path or secret is added. Back up/review any existing demo database before upgrading. No real data migration or backup/restore exercise occurred here.

## Anonymous read-only feed

GET `/api/display-feed` returns `{ "items": [...], "limit": 100 }`. Item fields are allowlisted: opaque public `id`, `title`, `body`, `startsAt`, `endsAt`. No internal draft ID, draft version/body updates, publication history/counters, staff identity, credentials, private fields or future preview metadata is projected. When no explicit runtime storage is configured, this endpoint is absent404.

Only active snapshots whose saved schedule includes the server's current instant are returned. Starts are inclusive, ends exclusive; null means unbounded, zero is a real timestamp. SQL filters eligibility before the100-item cap; the shared tested eligibility rule additionally fails closed on invalid times. Server clock controls selection. Query parameters such as now/preview/drafts are rejected400, not a clock/preview backdoor. A failed clock/query returns generic503 without data or a fallback to drafts.

Responses are application/json, nosniff and no-store; reads do not initialize sessions or set cookies. Text remains literal data—this API is not an HTML renderer. Any future display must safely render text, not insert raw body/JSON as executable HTML. These headers do not erase previously received content or certify all downstream caches/devices.

Ordering is deterministic, not staff playlist ordering. No polling player, countdown/template system, network-loss display cache, display propagation/expiry SLA, HTTPS/campus deployment or physical TV acceptance is implemented by this feed.

## Local verification observed

Using Node24.22.3/npm11.19.1, a fresh locked install without lifecycle scripts passed syntax/ESLint,275Node/storage/HTTP cases and44sandboxed Chromium cases. Repeating the browser suite twice passed88runs with no retries. Audit reported0known findings, not a full application-security certificate. Node concurrency2/browser1 and existing container/OS protections remain; no new dependency or OS package/security-policy changes.

Tests cover actual anonymous/CSRF/invalid action rejection, minimal public projection, saved-vs-published text/schedule isolation, review/consent, stale publish/withdraw, rollback including a synthetic post-insert failure, existing-private-schema migration without publication, opaque/stable IDs, persisted active/withdrawn state, controlled eligibility boundaries/zero/cap filtering, safe review text, expiry and lost/mismatched responses. Two separate connections recheck persisted version state rather than trusting memory. The first browser run needed a hidden-control locator correction; hidden AND disabled behavior remains asserted.

Scratch-only regressions replacing the snapshot feed with private draft listing, removing the saved-review version guard or omitting rollback after an inserted snapshot each failed their expected tests. Actual source remained passing. A synthetic publication-review screenshot was inspected; its checkbox stayed unchecked and no confirmation was performed in that preview. Temporary app/data were removed. Manual screen-reader, cross-browser, physical-device and production security acceptance remain unperformed.

The student subsequently reports all tests passed in the expected275-case Docker Node/HTTP suite on BOTH Fedora and Ubuntu. All tracked build/source/test/helper/page files transferred to a fresh Ubuntu folder matched SHA256; no credentials, actual data, private operational documents, Git history or host dependencies were copied. These are student-observed outcomes, not independently captured full container logs. Actual GitHub push/PR/main jobs subsequently passed275Node/44browser cases as recorded above. These do not cover the newer local307Node/67browser player, whose host/CI verification remains pending. Docker's lightweight target runs Node/HTTP only, not Chromium. The snapshot branch upload/PR and merge were separately explicitly approved; local tests did not imply those approvals or deployment. Future feature branches still require their own approval gates.
