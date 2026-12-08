# Lab-hours poster composition

Lab hours now use the selected Rally Poster direction: diagonal shared maroon/near-black background, title/introduction on the left, and the unchanged crest above the hours panel on the right. This is a focused extension of the previously merged announcement composition. Its CSS/base rules remain byte-identical; the other six templates and staff interface retain their layouts.

## Existing data, clearer presentation

Existing title, introduction and up to seven ordered label/hours rows are unchanged. Text stays literal; no opening-time parsing, special-closure service, official-hours claim, schema/API change or new data field is introduced. The public-only eyebrow/caption become “Plan your next session” and “Lab hours · Example”; staff review rendering is unchanged.

One existing brand header/logo is reused. In hours mode its redundant static brand text is accessibility-only so the crest can sit directly above the panel. The renderer's **visible Course demo/sample-not-official notice remains on every hours page**. Default brand text returns for holding, announcements and other templates. Semantic table caption/column/row scopes and exact entered row order are retained; the supplied PNG is neither recolored nor distorted.

## Fit and playback

Copy, crest, panel and table cells must fit inside measured 5% safe bounds, with no crest/panel overlap. Explicit poster/compact typography and crest presets preserve readable content; no transform scaling, clipping or arbitrary text truncation. Long schedules paginate without losing rows; the planner retains complete title/introduction. A short landscape can therefore show fewer rows per page than a full-HD screen.

Every content page still receives 30 seconds automatically. Public controls/visible diagnostics/animation are not added. Unsupported/failure/empty/withdrawn views restore neutral branding; valid feeds recover automatically. Fitted cached pages restore the correct poster mode only after fresh eligibility, refused caches remain neutral, and hidden-era responses cannot revive withdrawn rows. Authentication/CSRF/public-snapshot boundaries are unchanged.

## Local verification checkpoint

Syntax/lint and **539 Node/HTTP + 282 sandboxed Chromium** cases passed. All **22 new hours browser cases repeated twice: 44 passes**, no retries. Tests cover sample/MAX four-landscape reconstruction, all seven other-template round trips, complete rows/title/intro, table semantics and visible disclosures, geometry/non-overlap,30second dwell, literal HTML, private-edit isolation/republication, cached holding, delayed visibility/resize and hidden-era withdrawal recovery. The broad retained all-eight-type suites still pass.

The entire pre-hours stylesheet is SHA256-checked unchanged; only hours-scoped shared-palette CSS is appended. Three scratch mutations caused genuine assertion failures: failure to restore default brand text, hidden sample-hours disclosure, and removal of the visibility epoch guard (withdrawn row flash observed). A new source-check regex initially confused `text-transform` with geometry `transform`; it was corrected to inspect the actual property. No production-test failures remain.

Actual synthetic identical-content before/after/reference screenshots were inspected at four landscape sizes; the student approved the hours composition with no requested changes.

Fedora and Ubuntu Docker runs each passed syntax/lint and all **539 Node/HTTP cases**, zero failures/cancellations/skips. Ubuntu also passed a repeat after student-managed OS updates and reboot. Complete captured logs were inspected and all 64 allowlisted build/test files matched by SHA256; private configuration/data was excluded. Docker does **not** run Chromium or constitute application deployment. Reviewed public push/PR, hosted checks and separately approved merge remain subsequent gates. This is not complete accessibility/security/reliability/physical-TV/final visual acceptance.

Dependencies remain unchanged. The previously disclosed low-severity development-only minimatch advisory is explicitly deferred; production-only audit reports zero known findings, not an all-dependency zero-findings claim. No private demo profile/data or application deployment was used for this increment.
