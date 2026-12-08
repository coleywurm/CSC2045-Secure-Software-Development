# Announcement poster composition

This records the announcement-composition checkpoint. The later [hours composition](hours-composition.md) reuses the single brand slot for hours while preserving all earlier announcement CSS; consult that guide for the additional hours-specific behavior and verification.

This focused visual increment brings **announcements** closer to the selected Rally Poster composition: a full-viewport diagonal maroon/near-black background, left headline/body column and larger right-side crest. Shared colors still come from `theme.css`. Other seven templates, staff pages and neutral holding retain their existing layout.

## Existing content only

Announcements still have a title and body. The mockup's separate event date, location, audience and bring/details panel are **not implemented** here. No sample operational details are invented, and start/end display eligibility is not repurposed as an event date. Extra editable fields need separately reviewed contracts and publishing work. Prototype controls/page counters are not copied into public output.

The existing single brand header/logo moves into a fixed right-side slot for fitted announcements; it returns to its default position for other templates and holding. The supplied PNG remains unchanged with its natural proportions. Fixed fictional-demo labeling remains visible. No duplicate logo, remote assets, inline styles or configurable layout query is added.

## Fit and unattended behavior

All painted copy/branding must fit inside the measured 5% safe area. Announcements use explicit poster/compact typography and keep their two-column composition; if even atomic content cannot fit, neutral holding replaces it. No transform scaling, clipped content, public controls, visible diagnostic text or animation is introduced.

Every fitted content page still receives 30 seconds. Full title and all body graphemes are preserved across pages. Feed failure/withdrawal/empty/unsupported layouts restore neutral branding; fresh recovery restores the poster automatically. Cached pages regain their poster layout only after fresh visibility eligibility, while cached refused layouts stay neutral on repeated polls. Existing visibility epoch, serial refresh, auth/CSRF and snapshot-only publication contracts are retained.

## Local verification checkpoint

Syntax/lint and **536 Node/HTTP + 260 sandboxed Chromium** cases passed. The 17 new composition browser cases were repeated twice: **34 passes**, no retries. Coverage includes five landscape sizes down to900x560, maximum120-character title/2000-character body reconstruction, all seven other-template round trips, full dwell timing, cached holding/visibility recovery, failure/withdrawal and unsupported portrait/short views. Retained broad coverage still reconstructs all8types sample/MAX at four landscape sizes.

The complete pre-composition display CSS base is retained byte-for-byte after token expansion; new rules are announcement-scoped. Shared-theme propagation/contrast checks now measure the actual gradient colors. Injection tests continue to reject images/scripts in user copy while explicitly recognizing the one trusted fixed logo inside the article. An old blanket no-images assertion was updated for this intentional structure change; literal text/script non-execution remains tested.

Scratch mutations removing cached poster restoration or reapplying a refused poster caused genuine assertion failures. Actual synthetic before/after screenshots were inspected at supported landscape sizes; the student approved this announcement composition with no requested changes.

Fedora and Ubuntu Docker test runs each passed syntax/lint and all **536 Node/HTTP cases**, zero failures/cancellations/skips. Both complete user-captured logs were independently inspected; all 63 allowlisted build/test files matched across hosts by SHA256, excluding private configuration/data. Docker does **not** run Chromium or constitute application deployment. Reviewed public push/PR, hosted checks and separately approved merge remain subsequent gates. Browser geometry does not certify physical-TV readability or complete accessibility/security/reliability.

Dependencies/schema/API contracts are unchanged. The previously disclosed low-severity development-only minimatch advisory remains explicitly deferred; production-only audit reports zero known findings. No application deployment, actual demo profile/data change or final overall visual acceptance is implied.
