# Team-rankings poster composition

Rankings extend the selected Rally Poster direction: shared diagonal palette, title/introduction left, single unchanged crest above the right-hand semantic table. The entire earlier stylesheet is unchanged; only rankings-scoped styles are appended. Announcements, hours, rules, countdown, the other three templates and staff layouts are preserved.

## Existing values, entered order

Existing title/introduction and one to ten team/points rows only. No new practice-board-name field, automatic score sorting, competitive placement/tie-breaking, live score source or official standings claim. Full names and integer points0–999999 are retained, including zero and ties, in exact entered order.

Public-only labels are “Practice points · Entered order” and table caption “Panthers practice board.” Row headers format entered positions01–10 across page breaks; points use fixed en-US grouping such as1,240/999,999/0. These are literal display-only transformations of original validated numeric values and global page offsets—not parsing previously formatted DOM or mutating data. Staff review/shared information rendering is unchanged. The semantic Rank/Team/Points column headers and scoped row headers remain, unlike the reference's visually combined rank/team column.

The existing Course demo/fictional teams/staff-entered points/not-official/order-as-entered disclosure stays **visible on every rankings page**, including any introduction-only page. One existing header/logo is reused with redundant static brand text accessibility-only in this mode; defaults return on holding and other applicable modes. No public footer, controls, navigation or visible diagnostic chrome is added.

## Fit and playback

Complete copy/crest/panel/cells fit measured5%safe bounds with crest/panel separation. Explicit normal/compact presets and a scoped short-height normal variant preserve the sample's poster hierarchy; no scale/clipping/truncation. All five reference sample rows fit on one page at each tested landscape size; maximum-length ten-row content paginates while preserving every row, global position, complete title/introduction and value.

Cell text ranges are measured as well as outer scroll dimensions: text can escape left into the adjacent team column without growing the outer panel. Unsafe atomic layouts hold neutrally and recover after a valid fitted refresh/resize. Full30second pages, cache refusals, fresh-visibility gating, visibility epoch and snapshot/private-save boundaries are retained. Backend/schema/API/CSP/shared renderer/planner/clock/theme/dependencies are unchanged.

## Local and container verification checkpoint

Syntax/lint and **548Node/HTTP +360sandboxedChromium** cases pass. All **25new browser cases repeated twice:50passes**, no retries. Four-landscape sample/MAX reconstruction checks exact formatted positions/points with an independent numeric oracle, full raw values/order, title/introduction, table semantics and actual cell/text bounds. Coverage includes unsorted scores/ties/zero/999999, poll idempotence/raw public snapshot invariance, seven-template round trips/full dwell, cached refusals/fresh visibility+resize, literal HTML/private edit/republish and withdrawal/failure/unsupported recovery.

Five genuine scratch mutations were caught with actual assertion failures: sorting by score, restarting page numbering, omitted cell-text fit guard, hidden disclosure and omitted visibility epoch allowing a withdrawn-row flash. Mutated copies were removed. The cell-guard fixture explicitly proves text escapes a cell while the outer panel fits; earlier column/padding experiments did not isolate that condition and are not counted as caught regressions. All final positive suites were rerun after the corrected fixture. Prior trusted-logo/format expectations were narrowly updated; injected copy images/scripts remain forbidden.

Actual identical-input synthetic reference/before/after/four-size captures were inspected. The student approved this team-rankings composition with no requested changes. Fedora and Ubuntu independently passed syntax/lint and548Node/HTTP cases each, with0failed/0cancelled/0skipped, for implementation0776776. Both complete captured Docker logs were inspected and all67allowlisted build/test source hashes still matched after each run. Transfers excluded actual profiles, secrets, databases, private operational docs and host dependencies. Docker runs Node/HTTP, not Chromium or deployment. Public push/PR/actual hosted checks and separately approved merge remain pending; prior545-case CI evidence does not cover this increment.

The known LOW development-only minimatch advisory remains explicitly deferred; dependencies are unchanged. High-threshold audit passes and production-only audit reports zero known findings, NOT overall audit0. No actual demo profile/data, deployment or physical-TV/full accessibility/security/reliability/backup/final visual/full PDF MVP acceptance is implied.
