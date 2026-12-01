# First announcement-storage increment

## What exists

The original increment validates, creates and retrieves a draft in an explicitly selected SQLite file. A later local protected create/edit API and browser page adds versioned updates; see protected-draft-editor.md for current scope and pending verification. Drafts survive closing/reopening the database and can be read by a separate Node process. That original slice did not expose UI/HTTP/auth/publishing. Later separately tested auth/sign-in increments and the current local protected editor extend those boundaries; public display/publishing remain absent.

`src/domain/announcement-draft.js` validates input; `src/storage/announcement-drafts.js` owns parameterized SQLite operations. The repository requires an explicit filename and has no default path into demo/production data. Caller-supplied IDs, timestamps, publishing flags and unknown fields are rejected. IDs and creation/update timestamps are assigned internally; this first version only creates/reads, so both timestamps initially match. Updates were not part of the original slice; the newer editor adds them with required version checks. Archive remains unimplemented. Later local explicit publication uses a separate snapshot table and is documented in publication-snapshots.md, not an automatic consequence of saving.

The dedicated `announcement_drafts` table is not a public display feed. A future publishing feature must use an explicitly published snapshot so subsequent draft edits cannot leak into rotation. A draft passing scheduling rules is NOT permission to display it. Exposed administrative operations must remain behind authorization and CSRF guards; the later protected editor reuses the approved demo guards.

## Initial validation decisions

Title and body are required plain strings, trimmed on storage. Initial implementation limits are120 and2000 UTF-16 code units respectively, measured before trimming; they are adjustable implementation decisions, not PDF requirements. Empty/whitespace-only values, NUL characters and excessive lengths are rejected. HTML/SQL-looking text remains literal data: parameterized SQL prevents values becoming SQL syntax, but any future UI must safely render text rather than inserting raw HTML. Storage alone does not establish XSS protection.

Schedule bounds may be omitted/null or integer milliseconds since the Unix epoch within JavaScript's supported Date range. An end must be later than a supplied start; zero and negative instants are valid. Stored bounds integrate with the existing inclusive-start/exclusive-end eligibility rule. The clock is injectable for deterministic tests; invalid clock values cannot be inserted.

SQLite STRICT columns and constraints add a second layer for supported types, text lengths and schedule order. The repository still validates before inserting. There is no general schema-migration framework. The newer editor adds one tested additive version-column migration; back up/review any existing demo data before upgrading, and do not introduce real data without relevant approvals.

## SQLite interface and storage limitations

This uses Node24.22.3's built-in `node:sqlite` `DatabaseSync`, avoiding an additional native dependency or install scripts. The version-specific official docs label this interface Stability1.2 (release candidate), not fully stable. Reviewed source: https://nodejs.org/download/release/v24.22.3/docs/api/sqlite.html . Recheck compatibility and API stability during Node upgrades.

Operations are synchronous and can block the event loop; acceptable for this small internal increment, not a claim of production scalability. Database filesystem permissions and protected parent directories must be reviewed before real runtime storage is created. No real student data or demonstration database has been created by this increment.

Each integration test creates its own temporary directory/database and closes/removes it afterward. Tests never read a database path from environment variables or use shared demo storage. Container tests create these files in their private disposable `/tmp`. The student reports the new Compose test build/run completed with107passes/0failures on both Fedora and Ubuntu. These are observed student-run results, not independently captured full container logs. The earlier42-case container verification does not cover this increment automatically. The later local editor wires an explicit private native runtime path and tests fresh-app persistence. Actual user demo setup, backup/restore and container volume configuration remain later work.

## Verification observed locally

Using Node24.22.3/npm11.19.1 in a fresh disposable copy:

- `npm ci --ignore-scripts --no-fund` succeeded without new dependencies.
- Syntax checks and ESLint passed.
- `npm test`:107cases,107pass,0fail (42existing eligibility cases,42draft-validation cases and23storage cases).
- `npm run audit:dependencies`:0known findings at verification, not a general security certificate.

Storage cases cover reopen persistence, a separate Node process reading saved data, separate-database isolation, SQL-looking text, rejected inputs leaving no row, assigned timestamps/IDs and schedule boundaries. Validation cases cover required text, limits, unknown fields and invalid dates. A negative control in a disposable copy deliberately removed schedule-order validation: the equal/reversed-bound tests failed (40pass/2fail in the validation suite). The unchanged real implementation passes. No deliberate regression was applied to the working tree.

Repeat with `npm run check`, or run the focused cases with:

```bash
node --test tests/announcement-draft.test.js
node --test tests/announcement-draft-store.test.js
```

The student subsequently reports `sudo docker compose --profile test run --build --rm --no-deps test` completed on both Fedora and Ubuntu with107passes/0failures per host. All required build/source/test files were transferred to a fresh Ubuntu verification folder over strictly checked SSH, and SHA256 checksums matched for every transferred file. No host dependencies, Git history, private operational documents or credentials were copied. Disposable test databases are removed by test cleanup; the Compose `--rm` command removes the test container, while source files and image/cache remain. This did not start an app service or create persistent demo storage.

The student separately approved publication and merge of PR#2. Actual branch/PR/post-merge main checks passed107cases/0failures with no known dependency findings; merge commit3a30ae0b621eeb24015bf66e73610b9f34dc7ef3, post-merge run46564319399. Actual user demonstration remains unperformed. Protected editing/app wiring subsequently passed approved PR#5 and post-merge main checks; the later local publication extension needs its own new host/CI verification. No draft automatically becomes public. New auth work has its own verification gates; the107-case result does not cover subsequent changes. No deployment occurred.
