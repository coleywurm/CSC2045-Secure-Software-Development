# Protected announcement draft editing

## Scope and current status

A configured demo publisher can now create, list, load and edit announcement drafts through `/staff/drafts`. Title/body and optional UTC schedule bounds are stored in SQLite. The editor shows version/status and explicitly says **saving does not publish**. The original editor slice did not include publication/feed actions. A later local snapshot/publication extension is documented separately in publication-snapshots.md; no visual player/rotation, archive/delete or revision restore exists. This does not complete the agreed eight-screen demo or production MVP. It reuses Node24's built-in release-candidate SQLite API; synchronous single-process operations are not a production scalability guarantee.

The editor increment passed both user-run Docker hosts and actual PR#5/post-merge main46580235091 checks, then merged at58600f8 with explicit approval. New publication work needs its own verification; no application deployment occurred. No real credential file/account, working-tree demo database or server service was created. Synthetic test apps/databases were temporary and closed/removed.

## Explicit private runtime storage

The app exposes editing only when BOTH restricted demo authentication and `DEMO_DRAFT_DB` are explicitly configured. Missing storage leaves editor routes404; providing storage without authentication or invalid auth fails startup before opening data. There is no implicit environment/default filename in tests or app creation.

The private interactive `npm run demo:credentials` helper now prepares `.local-data/demo` as an owned0700 directory and includes its absolute `announcements.sqlite` path in ignored0600 `.env.demo`. It still masks passwords, stores only a hash/random session secret and never overwrites an existing credential file. It does not create the database until the app opens it. `.local-data` and database/sidecar files are excluded from Git/build context.

When explicitly starting the demo with `npm run start:demo`, startup opens the configured file only in a private user-owned0700 parent. A new file is exclusively created0600; an existing file must be user-owned0600 and regular, not a symlink. No existing permissions are silently widened/fixed, no database is deleted/reset, and the normal server does not create arbitrary missing parent directories. If configuration is rejected, review it instead of changing ownership/permissions broadly. Only Linux Fedora/Ubuntu are supported by this ownership check. Filesystem permissions are not database encryption or approval to store real student information.

Never send `.env.demo`, passwords/hashes/session secrets or actual data through chat/Git. If you already created an older `.env.demo`, do not regenerate/overwrite it; review a private storage-path/directory addition separately. The assistant has not created one in the actual working tree. Synthetic helper tests used disposable folders, including a path with spaces, and verified Node env-file loading/private storage/no overwrite.

This remains native loopback/approved SSH-tunnel demo access. Docker bridge auth is still rejected, auth is off in the earlier preview, and no persistent demo volume or Ubuntu runtime deployment has been configured. Tests create separate private temporary directories/files and never load demo `.env` or data paths. Session memory is separate: app restart requires re-login while reopening the same configured SQLite file preserves saved drafts.

## Guards and API contract

All editor HTML/JS/CSS and API routes are mounted after actual loopback Host/Origin checks and publisher authorization. Writes also require exact Origin and the current session-bound CSRF token before JSON parsing/storage. Direct anonymous browser page navigation redirects to the fixed sign-in URL; API callers still receive401. No arbitrary return URL is accepted.

- GET `/staff/api/drafts`: latest100 by update time/ID, with limit100 reported. Older rows are not deleted; pagination/search is not implemented. Unsupported query parameters return400.
- GET `/staff/api/drafts/:id`: selected draft or404; IDs must be positive safe integers.
- POST `/staff/api/drafts`: title/body/optional numeric UTC bounds only;201 with assigned ID, timestamps, version1 and Location. Caller IDs/publication/system fields are rejected.
- PUT `/staff/api/drafts/:id`: the same full draft fields plus the loaded `version`; success returns the updated row/version, missing record404, stale version409.

Login/session responses report `draftEditingEnabled` only when storage/router is configured, so the sign-in page offers an editor link only for an available feature. This flag is presentation, never authorization. Server guards still apply to every actual request. The later publication extension attaches private publication status to staff draft views; save/create/update bodies still accept only draft fields and never implicitly publish.

Bodies are bounded to16KiB and existing120-title/2000-body UTF16 validation is reused. Empty/invalid fields, unsupported types/system flags, malformed JSON and invalid schedules do not create/replace rows. Parameterized SQL binds values; raw HTML-looking text is literal text in list buttons/textarea, not executable markup. Errors do not expose SQL/stack traces/database paths.

## Editing, schedules and conflicts

The additive schema change introduces a positive version column (default1 for older create/get databases). Tests show earlier content survives this migration; this is not a general migration/backup framework. Back up any existing demo database before an upgrade. No real user data was migrated here.

Updates atomically match ID AND expected version, increment version and preserve creation time. A stale tab gets409, retaining its typed text; it must deliberately reload before updating the newer version. This prevents accidental lost edits, not an authorized publisher intentionally editing accessible records. The single configured publisher can access all demo drafts. No multi-user ownership/production identity policy or full revision history is implemented. Update time does not move backward when the clock rolls back; version, not timestamp alone, protects concurrency.

Date controls are explicitly UTC, independent of browser timezone (tested with America/Denver). Empty means unbounded. End must follow start. Input instants are integer epoch milliseconds. Values that a browser date control cannot represent fail loading before changing any typed fields/selected record; the previous draft remains unchanged. Drafts are not filtered out of private editing merely because their proposed schedule has expired. Scheduling does not publish them.

Selecting another record, New draft or Reload saved version explicitly discards typed edits; the page warns about this. Refresh list leaves typed edits/loaded version alone. A saving indicator replaces any old success message immediately; success is shown only after the actual write response. Background auth checks do not disable focused typing.

## Interrupted connections and remaining limits

On read/network failure the workspace is hidden/disabled while typed text is retained only in that tab's memory/DOM. Reconnect verifies current access and reloads the list without silently saving or overwriting retained edits. Reloading/closing the page loses unsaved text; this is not durable offline editing. Known session expiry clears unsaved/private UI content and requires sign-in.

If a save response is lost/unusable, save status is explicitly unconfirmed. After reconnect, further save is blocked until the user inspects a saved draft or deliberately chooses New draft; there is no automatic duplicate POST retry. This is a UI safety gate, not a global idempotency-key/exactly-once guarantee. No server-side total storage quota, automated backup/restore, production audit log, cross-process session store or complete outage reliability certification is present.

## Observed local verification

Fresh Node24.22.3/npm11.19.1 locked install without lifecycle scripts passed syntax/ESLint,229Node/HTTP cases and30sandboxed Chromium workflows. Browser repeat twice:60passes, no retries. Audit reported0known findings at verification, not a general security certificate. Node test concurrency is capped at2 to reduce peak memory without loosening Docker's existing memory/PID/security limits. Browser workers remain1; screenshots/traces/video remain off in automated tests.

Storage/API tests cover create/update/list, invalid/unauthorized/CSRF requests on actual endpoints, stale versions, atomic failures, permission/symlink checks, earlier-schema migration, private-path isolation and app/repository reopening. Browser cases cover actual saved versions, UTC, app-instance restart/login loss with data persistence, literal HTML-like text, two-tab conflict, invalid dates, expiry, interrupted reads and committed-but-lost create responses, logout, narrow layout/focus and honest saving progress. Scratch-only removed-version/removed-authorization regressions failed their expected tests; actual source remained passing. A synthetic visual preview was inspected and its temporary app/database removed.

Earlier hosted183Node/16browser and container183 results do not verify this increment. The student subsequently reports229passes/0failures in the Node/HTTP Docker suite on BOTH Fedora and Ubuntu. Every tracked build/source/test/helper/page file transferred to a fresh Ubuntu verification folder matched SHA256; no credentials, actual demo data, private operational documents, Git history or host dependencies were copied. These are student-observed outcomes, not independently captured full container logs. Actual editor PR#5 and post-merge main46580235091 jobs subsequently passed229Node/30Chromium cases. The later275Node/44browser publication increment still needs its own Docker/hosted verification. No real account setup/user demonstration, deployment, manual screen-reader/physical-device or production acceptance occurred. Editor publication/merge was separately explicitly approved, not inferred from local tests.
