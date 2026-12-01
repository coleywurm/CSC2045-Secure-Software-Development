# Fresh project foundation — setup record

## Observed configuration

- Development workstation: Fedora, x86_64. The exact OS release should be recorded in the assignment's complete environment inventory.
- Project-local runtime target: Node.js24.22.3 LTS, npm11.19.1.
- User-local Node archive: node-v24.22.3-linux-x64.tar.xz, downloaded from nodejs.org. SHA2564f2b175a6d53a5c617a80dba2676238a0688cef28c6da4eba35c7d844e66fcfb matched the official release checksum.
- Fedora's existing Node26 and shell startup configuration were not replaced.
- Express5.3.0 is declared exactly. The initial install had65 dependency packages; adding pinned ESLint10.16.0 brought the clean install to141 packages, with142 packages audited including the project.
- Git remote was cloned from the empty public course repository. Initial commit a50d377 is on main; Phase4 work is on feature/display-window-tests. Git2.56.0 was observed. No push has occurred.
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

Phase4 added42 permanent Node unit tests for one pure scheduling-window rule, pinned ESLint and repeatable check scripts. The expected initial test failure and final clean passing run are recorded in testing-first-rule.md. The rule is not yet connected to an API/display. Docker/Compose definitions have subsequently been built and run on Fedora: the student reported42 passing container tests and supplied healthy app/non-root/runtime checks and successful cleanup. Matching Ubuntu test/app/user/runtime and cleanup checks subsequently passed by student-supplied results; see container-workflow.md for evidence and limitations. There is no SQLite driver/database, browser UI, authentication, publishing, full scheduling workflow, CI workflow, remote deployment or production-security certification. The home page is plain text and liveness does not check a database. No old mockups, PDF, private credentials or server connection details were copied into this fresh working tree.

The student subsequently approved Git author name Nicole and the GitHub account's no-reply email. The identity was configured repository-locally; global Git settings were not changed. The foundation was committed locally as a50d377; current feature work is separate. No GitHub push is implied: public upload is a separate step and must be verified.

## Next step

The student can run test/check through WebStorm and review the scheduling contract. Phase5 Docker/Compose definitions on feature/container-environment passed student-run Fedora and Ubuntu test/app/cleanup checks. CI is next; separate SQLite test/demo storage and persistence checks remain required when database functionality is introduced. No server changes were part of the first unit-test increment. Any public push should be explicitly reported and checked; keep private infrastructure configuration out of the repository.
