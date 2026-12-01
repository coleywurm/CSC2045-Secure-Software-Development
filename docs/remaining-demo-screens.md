# Remaining restricted-demo screen concepts — local checkpoint

## Scope, not a full MVP

New protected type choices complete the remaining USER-SELECTED course-demo concepts: Team rankings, Sign-up information, News placeholder and Photo placeholder. Together with existing generic event announcements, countdown, lab hours and rules, eight concepts can be published and rotated. This is NOT the PDF's complete structured event/team-update/student-spotlight MVP or operational acceptance. No automatic seeding/publication into a real app.

This increment is locally implemented/tested, not newly Docker/hosted verified or deployed. Earlier hours/rules PR#10 merged2c8e833 and actual main46747433600 passed400Node/105Chromium; those results do not cover this new code. No real credential/account/data setup, runtime database upgrade or course-content publication occurred. Temporary synthetic fixtures/previews were removed.

## Bounded contracts and honest labels

- rankings: contentData exactly `{ rows:[{team,points}] }`,1–10 rows, team1–40UTF16units, whole points0–999999. Entered order defines displayed rank; no automatic sorting/tie rules/live scores/imports/official standings. Zero is valid; blank input is NOT silently converted to zero.
- signup: exactly `{ steps:[text] }`,1–3 steps,1–120units each, directing readers to staff. Information only: no student-facing form, registration collection, destination link or QR code.
- news-placeholder: exactly `{ headlines:[text] }`,1–3 fictional samples,1–120units each. Non-editable **RSS NOT CONNECTED — placeholder only** notice; no source/feed URL fields, fetching, external articles or implied licensing/attribution.
- photo-placeholder: exactly `{}` plus title/introduction and fixed text illustration. Non-editable **Uploads NOT CONNECTED** notice, no student image, file/URL field, camera request, submission/upload endpoint or consent workflow. The placeholder is a local text block with an accessible description, not a photo.

New types retain title120/required short introduction240 and optional UTC display window; targets are countdown-only. Unknown fields/shapes/types, sparse arrays, empty/over-limit text and invalid numeric points are rejected by shared Node/browser validation. Limits are technical defaults, not PDF mandates. No actual student/team/person data; all demos remain fictional.

Protected dynamic forms, complete saved-content review, unchecked consent, dirty invalidation, private drafts and independent version-matched publication remain. All rows/steps/headlines and fixed placeholder notices appear in review. Editing intro or structured data never changes a public snapshot until deliberate republish. Switching records/session expiry clears numeric and structured defaults. No new dependencies or configuration variables.

New types require X-Publication-Review-Version:4, checked INSIDE the publish transaction; new UI sends4. Existing announcement compatibility, countdown2/3/4 and hours/rules3/4 remain. This header is not authentication/CSRF or proof of human attention. Old incompatible tabs must reload/fail closed rather than publish unseen fields. Public shapes/serverNow stay type-specific and strictly validated, with no private fields/fallback.

## Versioned migration and rendering

PRAGMA user_version1 marks this app's expanded eight-type schema; previous unversioned0 schemas upgrade in the existing BEGIN IMMEDIATE transaction. A column-presence check alone is insufficient because the old enum already had content_data. Rebuild both linked tables with widened type constraints; preserve existing structured JSON when present, IDs/versions/timestamps/UUIDs, private/public target/data differences and withdrawn snapshots. Foreign keys stay ON; integrity is checked before stamping the revision. Failed upgrades roll back tables/data/revision. Unknown future revisions, partial/custom schemas or reserved-name collisions fail closed for review. This remains a bounded migration, not a general framework or actual backup/upgrade exercise. Review/back up real data before any future approved upgrade.

Safe DOM renders a ranked table, ordered information steps, sample headline list or fixed photo-placeholder block. No executable markup/URL interpolation or external resource fetching. Mixed eight-item rotation retains all existing schedule/pause/withdrawal/error/cache/countdown behavior. Long text/ten-row tables can require vertical scrolling EVEN on desktop: not fixed16:9 fitting, full artwork/logo, TV readability or full accessibility/device acceptance. Staff playlist ordering/archive, final integration/layout work and Phase8 remain pending. Existing clock/network/SLA limits remain.

## Actual local verification

Fresh Node24.22.3/npm11.19.1 locked install without lifecycle scripts passed syntax/ESLint, **443Node/storage/HTTP and131sandboxed Chromium cases**. All26new screen browser cases repeated twice passed52runs/no retries. Audit0known findings is not security certification. Node2/browser1, sandbox and OS/container policies unchanged.

Tests cover exact bounds/types/zero/sparse/forbidden destination-feed-file-badge fields, entered order, public projection, private score/step/headline/intro isolation, protocol compatibility/source conflicts/auth/CSRF/forged snapshots, persistence/withdrawal, genuine four-type schema migration including old JSON/targets/tombstones/FK, failed migration/revision rollback and future revision refusal. Actual two-context full editor/review/publish/private edit/republish/withdraw workflows pass for each new type; numeric blank-vs-zero validation is tested independently of native browser required checks. Dynamic limits/default clearing/stale score review/malformed later item/cache recovery/session expiry pass. A controlled-clock eight-concept rotation made no staff/auth/external/news/upload/registration requests. Maximum bounded data/literal markup/keyboard/no-horizontal-overflow checks cover1920x1080,1366x768,1280x720,360x800 for each new type; not physical TV acceptance.

The first check caught a missing Node URL import in the test's network inspection; importing it fixed lint, no product change. Three isolated scratch regressions genuinely failed expected assertions: missing migration transaction left partial schema, missing review4 allowed old-protocol publication, and blank-to-zero coercion bypassed JS validation. Real source remained passing. Synthetic four-screen desktop/narrow/rankings saved-review previews were inspected; consent stayed unchecked in that preview, temporary app/databases removed. Targeted private-marker scans are not exhaustive audits.

New443-case Fedora/Ubuntu Docker checks and actual443Node/131Chromium GitHub jobs remain pending. Docker runs Node/HTTP only. Separate explicit public code push/PR and later merge approvals remain required; no real data/deployment/campus/privacy/production acceptance implied. Phase7 stays active, Phase8 pending.
