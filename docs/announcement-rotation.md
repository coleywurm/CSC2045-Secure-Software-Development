# Published announcement rotation and navigation

The current local unattended-display.md removes public transport and manual-resume recovery after explicit user feedback. This guide records the original15-second snapshot-rotation checkpoint. The subsequent local TV/content-page extension uses explicitly approved30seconds PER CONTENT PAGE; see tv-content-pages.md for current behavior and its pending host/CI verification.

## Original rotation scope and subsequent checkpoint

Rotation subsequently passed both Docker hosts by student report and actual push46718668308/PR46718682092/post-main46721217399 checks,315Node/74Chromium, then merged via separately approved PR#8 at352a93a. New local countdown behavior is documented separately in structured-countdown.md (359Node/87Chromium, host/CI pending).

The `/display` announcement screen now rotates through all eligible public snapshots returned by the existing bounded feed, with Previous/Next and Pause/Resume buttons. This original rotation increment is merged/verified as recorded above, not deployed. The previous single-item player was merged via separately approved PR#7 at0a9e145 with actual307Node/67Chromium post-main checks. This new increment has315Node/74Chromium cases; previous results do not verify it automatically.

No new backend mutation, storage schema, dependency, environment variable, credential/account or actual demo data setup. Existing authentication, CSRF, loopback/private file restrictions, no-store/CSP and literal text rendering remain. Rotation is memory-only and uses public snapshots, never staff views/drafts. No deployment or real course content publication occurred.

## Deterministic behavior

- Initial eligible content autoplays with a fixed15-second dwell when the tab is visible and reduced motion is not requested. This is a technical default, not a newly accepted PDF timing target. One item stays on screen without a cycling timer; no items disables controls.
- Next/Previous wraps at either end and pauses rotation. Resume starts a fresh full15-second dwell; Pause cancels the rotation timer. Native buttons support keyboard Enter/Space without global arrow-key interception.
- Hiding the tab pauses; returning does not automatically resume. Turning reduced motion on pauses; turning it off does not auto-resume. A reduced-motion user can explicitly Resume, with instant cuts and no animation. Visibility-event tests are controlled browser simulations, not physical TV/background-tab acceptance.
- Feed refresh remains active while paused. Fresh membership updates retain the selected public UUID if it is still eligible. If removed, select the first remaining item. This is the feed's existing deterministic order, not staff-configurable ordering.
- A changed selected snapshot restarts its dwell to allow reading the replacement. Unchanged polls and unrelated membership updates preserve the current dwell; otherwise10-second polling would indefinitely postpone15-second rotation. Automatic steps wrap through the latest validated list.
- Empty/error/offline/pagehide clears the entire navigation cache, visible text and timer and pauses. Controls cannot resurrect an item from an old feed. Fresh content after that remains paused until explicit Resume; automatic unattended outage recovery policy is not claimed. No intentional persistent browser storage or offline last-known-good cache.

Each response is validated in full before replacing the list. The existing serialized5-second nominal request timeout/10-second post-completion poll schedule, omitted feed credentials and redirect rejection remain. Server clock alone controls eligibility. A pending request can temporarily leave previously received items visible/cycling until the next result/failure; browser suspension/throttling means no2-second expiry/45-second propagation SLA is certified. Pausing rotation is not pausing withdrawal/schedule refresh.

## Boundaries

Only announcement text is implemented. No other structured templates/countdown, RSS/uploads/registration, staff ordering/archive or full artwork/logo integration is added. Long content still uses scrollable document flow, not fixed16:9 pagination. A15-second default is not proof that maximum-length text is readable at a distance; pause/scroll as needed. Physical display sizing, content-density rules, full screen-reader/accessibility, device boot/outage/reliability, backup and campus/privacy/hosting acceptance remain separate work.

## Observed verification

A fresh locked install without lifecycle scripts on Node24.22.3/npm11.19.1 passed syntax/ESLint,315Node/storage/HTTP cases and74sandboxed Chromium cases. Repeating all30display browser cases twice passed60runs, no retries. Audit0known findings is not full security certification. Node2/browser1 and OS/container/browser protections unchanged.

Pure playlist tests cover safe empty/single navigation, wrap/manual pause/resume, stable-ID replacement/removal/content change, clearing/recovery and invalid directions. Browser tests cover15-second boundaries across unchanged10-second polls, keyboard pause/manual wraps/fresh resume dwell, paused withdrawal and selection preservation, changed-snapshot dwell versus unrelated additions, reduced-motion/visibility pause, and cache erasure/recovery. Existing private-draft isolation, actual two-context publisher/viewer workflow, schema/error/timeout/offline/noJS/viewport/focus checks remain passing. One new fixed anonymous JS asset receives the same security-header/session checks.

Three initial boundary assertions failed because the installed test clock still advanced between assertions; explicitly freezing it before navigation fixed the harness without relaxing the15-second boundary or changing production timing. Scratch-only unconditional poll dwell resets and retaining the old navigation cache each triggered an actual failing browser assertion. Root source remained passing. Synthetic desktop/narrow automatic/paused previews were inspected; temporary app/databases were removed. No real working-tree credential/database created.

The student subsequently reports315passes/0failures in Docker Node/HTTP tests on BOTH Fedora and Ubuntu. Every transferred tracked build/source/test/helper/page file matched SHA256; no credentials, actual data, private operational documents, Git history or host dependencies were copied. These container outcomes are student reports, not independently captured full logs. Actual hosted315Node/74Chromium jobs subsequently passed as recorded above; new359Node/87Chromium countdown jobs remain pending. Docker runs Node/HTTP only. Separate explicit code push/PR approval and later merge approval are still required; Phase7 overall remains in progress and Phase8 pending.
