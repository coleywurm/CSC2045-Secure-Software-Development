# Structured lab hours and rules — local checkpoint

## Original scope and subsequent status

Hours/rules subsequently passed both Docker hosts by student report and actual push46746189598/PR46746206360/post-main46747433600, then merged via separately approved PR#10 at2c8e833 (400Node/105Chromium). The newer local remaining-screen extension/versioned migration/protocol4 is described in remaining-demo-screens.md (443Node/131Chromium, host/CI pending). This document records the original hours/rules baseline.

## Scope and data

The protected editor now offers Lab hours and Lab rules alongside Announcement/Countdown. Hours is1–7 ordered label/hours-text rows, including Closed if staff enters it. Rules is1–6 ordered plain-text entries. All information is explicitly labeled **course-demo sample data, not official hours or policy**. Hours are display labels, not recurring schedule calculations, live open/closed status, dated closure overrides or an inferred campus timezone.

Technical UTF16 bounds: label40, hours text80, rule120, title120, required short introduction240characters. Existing announcement/countdown body limits remain2000. Bounds are implementation defaults, not a claim of full PDF acceptance. Rows/rules cannot be blank, contain null bytes, unknown fields or unsupported shapes; no truncation. Shared Node/browser validation clones/canonicalizes data and preserves order, rejecting sparse arrays as well as malformed JSON-like shapes.

Only explicit version-matched publishing copies validated saved rows into the separate snapshot. Saved row/type edits stay private until republished. Complete review shows every saved entry in order plus title/intro/schedule and unchecked consent. Add/remove-last controls are bounded; typing/type changes invalidate review. Loading another record clears inactive structured defaults, and invalid incoming data cannot partially replace current typed fields. Session end clears rows and review.

This original hours/rules increment is merged/verified as recorded above, not deployed. Previous countdown PR#9 merged aa44973 with actual main46732669570 passing359Node/87Chromium; those results do not cover this increment. No actual credentials/data or runtime database upgrade occurred; temporary synthetic fixtures/previews were removed.

## Contracts, compatibility and migration

New contentType values: hours/rules. Their contentData is exactly `{ rows:[{ label,hours }] }` or `{ rules:[text] }`. Targets are not allowed. Public/staff DTOs add only contentType/contentData to the original information fields; existing announcement/countdown shapes and public serverNow envelope remain. New editor assets use fixed routes, same CSP/no-store/private staff guards. No dependency/config-variable changes.

Complete hours/rules publish requires X-Publication-Review-Version:3, rechecked INSIDE the saved-version transaction. New editor sends3; countdown publishing supports2or3, announcements retain old protocol compatibility. Typed edits require explicit contentType, preventing old-client downgrade. The header is a compatibility precondition, not authentication/CSRF or proof of human attention. Old incompatible tabs reload; strict viewers reject unfamiliar/invalid types instead of falling back to private data.

The former SQLite CHECK enum cannot accept new types through an additive column alone. Inside the existing BEGIN IMMEDIATE migration, create new parent/child tables with widened constraints and bounded JSON storage, copy exact old IDs/versions/timestamps/targets/public IDs/active and withdrawn snapshots, drop old child then parent, rename new parent then child, and run foreign_key_check. Foreign-key enforcement remains ON throughout. No private draft is converted into a published row. Old announcement/countdown data is preserved separately, including a newer PRIVATE target versus its older PUBLIC target.

A failure rolls back the entire upgrade, including newly created tables. Partial schema, reserved-name collisions or unsupported custom indexes/triggers/views fail closed for review rather than silently removing custom objects. Existing known schemas only: not a full migration framework. Before any future approved real database upgrade, back up/review data/schema and plan recovery; no actual backup/upgrade exercise occurred here.

## Rendering and limits

The display renders a captioned table with column/row headers for hours and a numbered list for rules using createElement/textContent, never executable joined markup. Whole-feed validation precedes any replacement. Mixed rotation, pause/manual navigation, schedule/withdrawal refresh and countdown clock behavior remain. Error/offline/removal clears the entire rendered fragment/cache; unchanged polls do not rebuild identical tables/lists.

Layouts use the selected palette and natural scrollable flow. **Vertical scrolling can be required even at desktop resolutions**; this is not fixed16:9 pagination, final art/logo, readability-at-distance or physical TV/accessibility acceptance. Pause/read as needed. No staff playlist ordering/archive, event/rankings/signup layouts, labeled news/photo placeholders, live RSS/uploads/registrations or production exposure added. Prior clock/network/expiry SLA limitations remain.

## Observed verification

Fresh Node24.22.3/npm11.19.1 locked install without lifecycle scripts passed syntax/ESLint, **400Node/storage/HTTP and105sandboxed Chromium cases**. All18new information browser cases repeated twice:36passes/no retries. Audit0known findings, not full security certification. Node2/browser1 and OS/container/browser protections unchanged.

Tests cover shared input/type/count/length/sparse/unknown-field limits, private data isolation/review protocols, source conflicts/forged content/auth/CSRF, reopen/schedules, genuine older schemas, ID/target/tombstone preservation/FK enforcement, failed upgrade rollback, partial/custom schema refusal and failed republish rollback. Actual two-context hours/rules edit/review/publish/withdraw, complete ordered preview/consent/invalidation, dynamic limits/required fields, cross-record defaults, malformed atomic load/reconnect, stale reviews, bad later feed items/cache clearing, mixed countdown rotation, unchanged DOM, session cleanup and maximum entries/literal text/keyboard/no horizontal clipping at1920x1080/1366x768/1280x720/360x800 pass. Existing announcement/countdown/auth suites remain passing.

The first new browser run used an unsupported required-field assertion matcher; checking the native required property corrected the test without product changes. A self-review added sparse-array rejection before the final clean check. Three isolated scratch regressions actually failed expected assertions: removing migration transaction left a partial table, autosaving structured edits changed the public snapshot, and rendering rules as HTML lost literal markup. Root source remained passing. Synthetic hours desktop/rules narrow/full saved-review previews were inspected; consent stayed unchecked in the preview and temporary app/database removed. Targeted private-marker scans are not exhaustive audits.

The student subsequently reports400passes/0failures in Docker Node/HTTP tests on BOTH Fedora and Ubuntu. Every transferred tracked build/source/test/helper/page file matched SHA256; no credentials, actual data, private operational documents, Git history or host dependencies were copied. These container outcomes are student reports, not independently captured full logs. Actual400Node/105Chromium jobs subsequently passed as recorded above. New443Node/131Chromium remaining-screen jobs remain pending. Docker runs Node/HTTP, not Chromium. Separate explicit code push/PR and later merge approval still required. Phase7 overall stays active, Phase8 pending; no real account/data/deployment or campus/privacy/production approval implied.
