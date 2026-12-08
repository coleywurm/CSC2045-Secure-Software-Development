# Countdown poster composition

Countdown extends the selected Rally Poster direction: shared diagonal palette, title/body on the left, single unchanged crest above a2×2 days/hours/minutes/seconds panel on the right. The entire previous stylesheet is unchanged and new CSS stays countdown-scoped. Announcements, hours, rules, the four other templates and staff layouts are preserved.

## Existing data and one clock

Existing title/body/targetAt only: no extra game-name field, body-text parsing, invented release details, static mockup timer, official launch claim, campus timezone service or display-schedule-as-target. Fixed public labels are “Countdown · Fictional example” and “Time remaining.” The actual existing Target(UTC)ISO value stays visible, as does “Course demo · Fictional countdown” on every countdown page. The existing header/logo is reused; its redundant static brand text is accessibility-only in this mode and restored elsewhere.

The serverNow+monotonic estimator and formatter are unchanged. Visual unit values derive from that SAME formatter result, not a second clock or duplicate calculation. Displayed days pad to at least two digits without dropping larger values. Exactly one existing semantic timer retains the complete original formatter text, aria-live=off, accessibility-only; the four visual cells/completion are aria-hidden duplicates, avoiding duplicate announcements. Completion displays “Countdown complete” and clears numeral values. Every dynamic value/target/timer is cleared on holding/failure/type change/fresh-visibility gating.

## Fit and playback

Copy, crest, panel and individual numeric cells must fit measured5%safe bounds with crest/panel separation and no clipping, scaling or truncation. Checking only the outer panel would miss a long day value overflowing into an adjacent cell. Explicit normal/compact typography and crest presets are retained; a scoped short-height normal-poster variant preserves the large headline instead of unnecessarily falling back to small compact copy. Maximum supported date differences retain all nine day digits with a fitted preset.

Running/cached countdown geometry is also checked when its clock value updates. If a valid clock change expands numbers beyond the fitted cells, the display holds neutrally rather than leaving overlapping digits visible, then can fit/recover on the next valid feed. One-second ticks and polls do not reset the full30second dwell for each complete body page. Body text remains grapheme-safe and fully reconstructed. Public controls/navigation/visible diagnostics/animations are not added; snapshot/privacy/eligibility/cache/visibility-epoch safeguards are retained.

## Local verification checkpoint

Syntax/lint and **545Node/HTTP +335sandboxedChromium** cases pass. All **30new browser cases repeated twice:60passes**, no retries. Sample/MAX complete title/body/UTC target/live units fit four landscape sizes; maximum supported date differences preserve200000000days in every tested size. Coverage includes exact unit mapping/boundaries/ceil/completion, wrong local date, seven-template round trips/elapsed return, full dwell, geometry/nonoverlap/disclosures/one semantic timer, cache refusal/fresh visibility+resize, private edit/republish, unsupported/failure/withdrawal recovery, literal HTML and late hidden-era target flash.

Four disposable scratch mutations produced genuine browser assertion failures: minutes mapped to seconds, hidden fictional notice, omitted running/cached geometry guard, and omitted visibility epoch allowing a withdrawn-target flash. Actual failure logs inspected; mutated copies removed. Initial new-test lint issues were corrected (an unused filter parameter and explicit fetch global binding); production assertions were not relaxed. Actual screenshot inspection prompted the short-height poster refinement, followed by a fresh full335-case run and60new-case repeat passes.

Actual synthetic reference/before/after/four-size/completion screenshots were inspected. Before/after use identical fictional title/body/target and a controlled server clock. The student approved this countdown composition with no requested changes. New Fedora/Ubuntu Docker runs, approved public push/PR/actual hosted checks and separately approved merge remain pending. Earlier542-case host/CI results do not verify this increment. Docker runs Node/HTTP, not Chromium or deployment.

Dependencies remain unchanged; the known LOW development-only minimatch advisory remains explicitly deferred. High-threshold audit passes and production-only audit reports zero known findings, NOT an overall zero-findings claim. No actual demo profile/data, deployment, physical-TV/full accessibility/security/reliability/backup/final visual/full PDF MVP acceptance is implied.
