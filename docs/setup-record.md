# Fresh project foundation — setup record

## Observed configuration

- Development workstation: Fedora, x86_64. The exact OS release should be recorded in the assignment's complete environment inventory.
- Project-local runtime target: Node.js24.22.3 LTS, npm11.19.1.
- User-local Node archive: node-v24.22.3-linux-x64.tar.xz, downloaded from nodejs.org. SHA2564f2b175a6d53a5c617a80dba2676238a0688cef28c6da4eba35c7d844e66fcfb matched the official release checksum.
- Fedora's existing Node26 and shell startup configuration were not replaced.
- Express5.3.0 is declared exactly. The initial install had65 dependency packages; adding pinned ESLint10.16.0 brought the clean install to141 packages, with142 packages audited including the project.
- Git remote was initially cloned empty; initial commit a50d377 and Phase4 work were local at that checkpoint. Git2.56.0 was observed. Later student-approved publication/PR merges established main through87aecf3; current local unattended-display work remains separate until its own reviewed public branch upload.
- The student opened the fresh folder in WebStorm, selected Node24 and ran start. Process inspection independently verified the intended Node24 executable and fresh project directory; liveness returned200.

## Checks actually run

Using the selected Node24 interpreter:

1. npm install --ignore-scripts generated the lockfile and installed packages.
2. npm ci --ignore-scripts completed a clean locked reinstall.
3. npm run check:syntax passed for both JavaScript source files.
4. npm audit --audit-level=high reported0 known vulnerabilities at this checkpoint. This is not full security certification.
5. A temporary smoke check outside the repository started the actual server entrypoint on a loopback ephemeral port. It verified home200, liveness200/body, unknown-path404/body, unsupportedPOST404, absent X-Powered-By, nosniff header, gracefulSIGTERM exit and rejection of a nonnumeric port. The smoke-check process stopped the server afterward.
6. Git ignore checks confirmed installed packages, local env files, secret directory/key files, sample SQLite files and IDE metadata are excluded. .env.example remains eligible for tracking. Ignore patterns are not a complete secret-scanning system.

Installation scripts were suppressed for these initial dependency checks. Future dependencies may legitimately require build scripts; review that requirement deliberately rather than blindly suppressing or enabling scripts. README documents npm ci --ignore-scripts for the current dependency set; reassess that policy as dependencies change.

## Not implemented or claimed

Phase4 added42 permanent Node unit tests for one pure scheduling-window rule, pinned ESLint and repeatable check scripts. The expected initial test failure and final clean passing run are recorded in testing-first-rule.md. The rule is not yet connected to an API/display. Docker/Compose definitions have subsequently been built and run on Fedora: the student reported42 passing container tests and supplied healthy app/non-root/runtime checks and successful cleanup. Matching Ubuntu test/app/user/runtime and cleanup checks subsequently passed by student-supplied results; see container-workflow.md for evidence and limitations. Later approved PRs added internal SQLite drafts, restricted demo auth, a browser sign-in page and actual GitHub Node/browser checks. Protected editing/private runtime wiring passed229Node/30browser cases on approved PR#5 and post-merge main. Explicit snapshots/withdrawal and the JSON feed passed275Node/44browser cases on approved PR#6 and post-merge main46589659482; both Docker hosts passed by student report. The single-item `/display` player passed307Node/67browser cases on approved PR#7 and post-merge main46714236956. Rotation/pause/navigation passed315Node/74browser cases on approved PR#8 and post-main46721217399. Countdowns passed359Node/87browser cases on approved PR#9/post-main46732669570. Lab hours/rules passed400Node/105browser cases on approved PR#10/post-main46747433600. Remaining demo screens passed443Node/131browser cases on approved PR#11/post-main46755724059. Staff priority/archive/private restore passed495Node/156browser cases on approved PR#12/post-main46765970487. TV-oriented layout/full-content pages with30seconds per page passed523Node/215browser cases on approved PR#13/post-main46777689403. The revised noninteractive unattended public view is now local with524Node/230browser cases; new host/CI checks remain pending. Remaining templates, complete display workflows, actual demo setup, deployment and production-security certification remain absent. The home page is plain text and liveness does not check a database. No old mockups, PDF, private credentials or server connection details were copied into this fresh working tree.

The student subsequently approved Git author name Nicole and the GitHub account's no-reply email. The identity was configured repository-locally; global Git settings were not changed. The foundation was committed locally as a50d377; current feature work is separate. Public publication and individual merges occurred only after separate student approvals; no direct unreviewed feature push or deployment is implied. Subsequent uploads/merges still require review and clear reporting.

## Next step

The student can run check/check:all through WebStorm. Next verify the current524-case Node suite in both Docker hosts, inspect230browser cases in its own actual GitHub job after separately approved public branch upload, and obtain merge approval. Private runtime versus temporary test database paths and persistence are implemented/tested locally; no actual user database/account is set up. See unattended-display.md, tv-content-pages.md, staff-playlist-management.md, remaining-demo-screens.md, lab-hours-rules.md, structured-countdown.md and earlier guides for limitations. No server changes were part of the first unit-test increment; no app deployment is implied by later checks. Keep private infrastructure configuration out of the repository.
