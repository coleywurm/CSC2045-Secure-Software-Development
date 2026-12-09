# Test-only resize completion synchronization

## Why this is a separate repair

PR24 merged the schedule-expiry fix, but actual main48352932669 failed one existing TV resize-geometry test: expected safe-bound violations[], received[#announcement-body]. Node571 passed; Chromium461passed/1failed, including all23expiry cases passing. That failed run remains evidence, not silently retried or relabeled successful.

The original test's “Page2of” status is unchanged before/after resize handling. Synthetic investigation found the SAME full Page2of7status spanning old325-character/pre-handler unsafe geometry and replanned286-character/post-handler safe geometry on both pre-expiry44 and merged12. Controlled event delivery reproduced the exact assertion; original unchanged test20local repetitions did not fail spontaneously. This demonstrates an insufficient readiness condition and strongly supports a test race, but does not prove the remote failure's exact chronology or physical paint behavior.

## Strictly test-only change

`resizeDisplayAndWait` in browser-tests/content-page-helpers.js is called only after the existing display module has installed its synchronous resize handler. It registers a later test-owned observer and acknowledges registration BEFORE issuing the real viewport command. It waits for a TRUSTED native resize at the requested width/height, then removes its listener and temporary test marker in finally. Concurrent test resizes and nonchanges are refused. The original target test replaces only its viewport call; the complete original geometry function and ALL its assertions are byte-for-byte unchanged.

No production source, CSS/HTML, layouts, renderer/planner, clocks/expiry, APIs/schema/auth/CSP/assets/dependencies/Docker/workflow/timeout/retry settings changed. No new production marker, route, event hook or public controls. No geometry polling, fixed sleep, synthetic resize dispatch as an ordinary repair, refreshed feed workaround, test.fail/skip or relaxed safe margins. A genuinely incorrect post-handler layout still fails the same strict geometry check; current synchronous-handler assumption is explicit, not an async-framework guarantee.

## Meaningful local regression evidence

Two new browser cases cover:
- Deliberately held native event: barrier remains pending despite oldPage2status, rejects an overlapping operation, ignores a synthetic event and a genuine wrong-size event, then accepts real handling at the requested dimensions. Strict geometry/full stored copy/full30second onward dwell remain. Native viewport changes release the controlled gate; the ordinary helper never dispatches a synthetic event.
- Rejected viewport command: finally removes BOTH temporary marker and actual listener, preserves application/page state and strict geometry. Listener counts are checked through Chromium DevTools, not inferred from deleting a variable. Success-path cleanup is checked too.

Fresh syntax/lint/**571Node0fail0cancel0skip** and **464sandboxedChromium pass**, no retries. All23expiry regressions still pass. Repaired original case plus2newcases repeated20times EACH: **60passes**, no retries (40new-case invocations plus20original, not60newcases). Full browser4.6min; targeted1.0min. Four isolated test-helper mutations each failed a genuine assertion: bypassed wait (premature marker deletion), accepted synthetic resize, accepted wrong dimensions, leaked actual listener. Final logs inspected; mutant copies removed. No failed assertion waived.

Known LOWdev-only minimatch remains deferred; high-policy audit pass/production-only zero is NOT overall audit zero. No dependency changes or complete security/accessibility/device/reliability acceptance claimed.

## Evidence and integration gates

All71Docker build/test inputs, including Dockerfile/Compose/ignore/locks/src/Node tests, remain byte-for-byte identical to the separately verified571-case Fedora/Ubuntu checkpoint. Browser tests/docs are outside that bundle. NO new Docker run performed. Reuse of that bounded host evidence is proposed for explicit agreement; it does NOT test these browser-only changes. Fresh hosted CI at an approved candidate head is still required.

Public push/openPR, separate merge/actual-mainCI/guarded synchronization and any deployment remain pending approvals/evidence. Local primary44 is NOT synchronized to the red main12. The original failed main run is retained; only a successful actual main run with inspected logs permits guarded sync. Phase7 active/Phase8 pending; blocker16 and parent expiry blocker remain open until integration. Full integrated human/PDF/device/accessibility/security/reliability/backup acceptance remains separate.
