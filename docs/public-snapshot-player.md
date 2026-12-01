# Minimal public snapshot player

## Original single-item scope and later status

This record describes the original single-item increment. It subsequently passed actual PR#7/main46714236956 checks and merged at0a9e145 with separate approval. The newer local rotation extension changes selection/control behavior; see announcement-rotation.md for its current315Node/74browser scope and pending host/CI checks.

`/display` is a read-only single-announcement screen. It reads only `/api/display-feed`, shows the **first eligible published snapshot** in the feed's existing deterministic order and counts the eligible results. It does not access staff APIs, authenticate viewers or offer mutations. Saving a private draft never changes the displayed snapshot; deliberate republishing does. Withdrawal/expiry is observed on a subsequent successful feed check.

The original player passed both Docker hosts by student report and actual GitHub push46713584379/PR46713600888/main46714236956 with307Node/67browser cases. It is not deployed. Authentication/draft storage/publication were already merged through PR#6 at15b6d81. No actual credentials, real course content or working-tree demo database were created. Preview/test apps and databases were temporary synthetic fixtures and removed.

This is not automatic rotation, manual playlist navigation, the eight templates, a countdown, full Rally Poster artwork/logo integration or a complete signage product. It starts with the selected maroon/near-black palette. No RSS fetching, student uploads or registration collection. Those restricted-demo boundaries remain unchanged.

## Runtime and safety behavior

Fixed anonymous routes serve only display.html, display.css, display.js and display-feed-model.js under `/display` and `/display-assets/…`. The existing restrictive CSP, framing/permissions policy, nosniff and no-store headers apply. No new dependency, environment variable, database migration, account or runtime exposure is added. Existing staff authorization/CSRF/loopback/private file controls are unchanged.

The static page is available without configuration, but no database/feed is implicitly created. An unconfigured app's feed404 becomes **Display unavailable**, not a successful empty playlist. A working feed with zero eligible items shows **No published announcements are currently eligible**. HTML embeds no snapshot data. If JavaScript is disabled, a visible explanation remains and refresh is disabled.

The client GET uses a fixed same-origin URL, omitted credentials, no-store, no referrer and redirect:error. No private endpoint fallback, session creation, localStorage, sessionStorage, service worker or intentional offline content cache. All feed items are validated before anything is rendered: exact root/item field sets, maximum100, separate UUIDv4 public IDs, uniqueness, announcement text limits and valid nullable UTC windows. Malformed data, even in a later item, rejects the entire response. JSON is parsed before validation; this is not a streaming download quota or malicious-server/resource-exhaustion certificate.

Only textContent renders title/body; markup-like text remains literal and newlines are preserved. Unchanged polls do not rewrite the content/live-status text. The server clock remains the eligibility authority; a skewed browser date cannot override it. The screen intentionally does not refilter with an untrusted display clock.

The first fetch starts on page load. A single serialized request has a nominal5-second abort timer; the next automatic request is scheduled10seconds after completion. Refresh is disabled while pending. A successful poll replaces the displayed content; error/timeout/invalid schema clears and hides it, without exposing server error details. An offline event aborts/clears; an online event attempts a fresh read (a pending request can delay it until the next scheduled check). Pagehide stops timers, aborts and clears; a persisted pageshow resumes fresh reading. No stale-response fallback or overlapping automatic/manual fetches.

The previous successful item can remain visible while a later request is pending, until success/error/timeout. Timer throttling, suspended tabs and unavailable networks mean **no45-second update or2-second expiry SLA is certified**. This favors hiding content on detected failure over an offline last-known-good display; approved outage/reliability behavior remains Phase8 work. Header/cache behavior cannot erase content already received elsewhere.

## Layout boundaries

The page uses real headings, a polite status, keyboard-focusable refresh and no animated transitions. Long words wrap; all text remains in normal document flow. A maximum-length2000-character body can require **vertical scrolling**, including at desktop/TV resolutions. It is not silently truncated or squeezed into an unreadable fixed16:9 frame. Automatic pagination, content-density rules, TV viewing distance, full screen-reader/WCAG/device acceptance and the rest of the selected templates remain future work.

## Actual local checks

Fresh Node24.22.3/npm11.19.1 locked install without lifecycle scripts passed syntax/ESLint, **307Node/storage/HTTP cases and67sandboxed Chromium cases**. The23new player browser cases repeated twice yielded46passes/no retries. Audit reported0known findings, not full security certification. Existing Node2/browser1 concurrency and OS/container/browser protections remain unchanged.

Tests cover default fixed assets/security headers/no sessions, denied unrelated asset paths/mutations, strict public feed validation/bounds/unique IDs, no private drafts or staff requests, omitted feed cookies/no browser storage, actual save-versus-published isolation, deliberate republish, a real two-context staff sign-in/create/review/publish/withdraw-to-display workflow without restarting the app, automatic withdrawal polling/recovery, controlled server start/end boundaries despite a skewed viewer clock, literal HTML-looking text, whole-feed rejection, HTTP errors/malformed JSON/private fields/wrong MIME/redirect rejection, timeout/offline/recovery, serialized clicks, no redundant live-text updates and JavaScript-disabled fallback. Maximum text avoids horizontal clipping at1920x1080,1366x768,1280x720 and360x800; keyboard focus/reduced-motion behavior is checked, not comprehensive accessibility certified.

An initial no-JavaScript text locator failed even though the fallback was visible; the corrected explicit noscript paragraph locator still asserts visibility and exact explanatory content. The first scratch negative-control command matched no tests; its filter was corrected, and the actual stale-content assertion then failed as intended. Scratch-only removal of strict item fields and retention of stale content each produced the expected failing assertions. Real source remained passing. Synthetic desktop/narrow screenshots were inspected; temporary preview app/database were removed.

The student subsequently reports307passes/0failures in Docker Node/HTTP tests on BOTH Fedora and Ubuntu. All transferred tracked build/source/test/helper/page files matched SHA256; no credentials, actual data, private operational documents, Git history or host dependencies were copied. These container results are student reports, not independently captured full logs. Actual GitHub307Node/67browser jobs subsequently passed as recorded above. New315Node/74browser rotation checks remain pending. Prior275/44results do not cover this increment. Docker runs Node/HTTP only. Separate explicit code-branch push/PR and merge approvals remain required; no deployment, real account/content setup, production/privacy approval or completion of Phase7/8 is implied.
