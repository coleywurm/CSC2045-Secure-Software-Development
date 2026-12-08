# Lab-rules poster composition

Rules extend the selected Rally Poster direction: shared diagonal background, title/introduction on the left and the unchanged crest above a numbered rules panel on the right. This increment preserves all previous CSS byte-for-byte and appends rules-scoped styles. Announcements, hours, the other five templates and staff layouts remain unchanged.

## Existing data and semantics

The existing title/introduction and one to six ordered rules are unchanged; no official-policy claim, new field/schema/API/dependency or extra editable mockup field is introduced. Public-only labels are “Good games start with respect” and “In our shared space.” The shared information renderer and staff review are unchanged. The fixed heading is inserted as literal DOM text, once per applicable panel, not from user markup.

The existing single brand header/logo is reused; redundant static brand text is accessibility-only in rules mode. The **visible Course demo/sample-guidance/not-official-lab-policy notice remains on every page**, including introduction-only pages. Default brand text returns on holding, announcements and other non-structured-poster templates. Native semantic ordered-list numbering honors each page's global start offset and uses leading zeroes, retaining readable/accessibly named markers rather than CSS-generated duplicate counters. The supplied crest is not recolored or distorted.

## Fit and playback

Measured5%safe bounds contain complete copy, crest and panel. Explicit poster/compact typography and crest presets, no clipping/scaling/truncation, and the existing bounded pagination probes are retained. Long content is reconstructed in order across30second automatic pages; a short landscape may show fewer rules per page, not omit them. Unsafe atomic content holds neutrally. No public controls, navigation, visible diagnostics or animations are added.

Fresh visibility still clears old content and gates resize until eligibility refresh; hidden-era responses cannot flash withdrawn rules. Fitted cached layouts restore their mode only after fresh eligibility, refused caches stay neutral, and valid feeds recover automatically. Save-only changes remain private until explicit publication. Authentication, CSP and snapshot boundaries are unchanged.

## Local verification checkpoint

Syntax/lint and **542 Node/HTTP +305 sandboxed Chromium** cases pass. All **23 new browser cases repeated twice:46 passes**, no retries. Coverage includes full sample/MAX title/introduction/ordered rules at four landscape sizes, actual native rendered marker numbers across page breaks, seven template round trips, idempotent heading, measured geometry/non-overlap, visible disclosures, full dwell, cached refusals/fresh visibility, literal HTML-looking content, private edits/republishing, unsupported views and failure/withdrawal recovery.

The entire pre-rules stylesheet is SHA256-checked unchanged. Four disposable scratch mutations produced genuine browser assertion failures: resetting each page to rule01 (expected04–06, received01–03), duplicate fixed headings, hidden sample-policy notice and a removed visibility epoch guard allowing a withdrawn-rule flash. Mutated trees were removed. An initial CSS reset experiment did not change native numbering and is not counted as a caught regression. A source-check regex initially confused `align-content` with the `content` property; the property-specific check was corrected without changing production layout.

Actual synthetic identical-content before/after/reference screenshots were inspected at four landscape sizes; the short view's following page retains05–06. The student approved this rules composition with no requested changes. Fedora and Ubuntu Docker runs each passed syntax/lint and all542Node/HTTP cases, with zero failures/cancellations/skips. Both complete captured logs were inspected and all65allowlisted tracked build/test files matched by SHA256. Fedora's initial daemon-unavailable attempt failed before tests; starting the service privately and rerunning succeeded without weakening permissions. Docker runs Node/HTTP, not Chromium or a deployment. Public push/PR, hosted checks and separately approved merge remain subsequent gates; previous CI evidence does not verify this increment.

The known LOW development-only minimatch advisory remains explicitly deferred. The high-threshold audit passes and production-only audit reports zero known findings; this is **not** an overall zero-findings claim. No actual demo profile/data, deployment or full accessibility/security/reliability/physical-TV/final-MVP acceptance is implied.
