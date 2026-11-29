# Fresh project foundation — setup record

## Observed configuration

- Development workstation: Fedora, x86_64. The exact OS release should be recorded in the assignment's complete environment inventory.
- Project-local runtime target: Node.js24.22.3 LTS, npm11.19.1.
- User-local Node archive: node-v24.22.3-linux-x64.tar.xz, downloaded from nodejs.org. SHA2564f2b175a6d53a5c617a80dba2676238a0688cef28c6da4eba35c7d844e66fcfb matched the official release checksum.
- Fedora's existing Node26 and shell startup configuration were not replaced.
- Express5.3.0 is declared exactly. npm generated package-lock.json and resolved65 installed dependency packages.
- Git remote cloned from the empty public course repository; local branch is main. Git2.56.0 was observed.
- IDE launchers for WebStorm are available from earlier setup. The new project has not yet been opened or its interpreter selected in the GUI.

## Checks actually run

Using the selected Node24 interpreter:

1. npm install --ignore-scripts generated the lockfile and installed packages.
2. npm ci --ignore-scripts completed a clean locked reinstall.
3. npm run check:syntax passed for both JavaScript source files.
4. npm audit --audit-level=high reported0 known vulnerabilities at this checkpoint. This is not full security certification.
5. A temporary smoke check outside the repository started the actual server entrypoint on a loopback ephemeral port. It verified home200, liveness200/body, unknown-path404/body, unsupportedPOST404, absent X-Powered-By, nosniff header, gracefulSIGTERM exit and rejection of a nonnumeric port. The smoke-check process stopped the server afterward.
6. Git ignore checks confirmed installed packages, local env files, secret directory/key files, sample SQLite files and IDE metadata are excluded. .env.example remains eligible for tracking. Ignore patterns are not a complete secret-scanning system.

Installation scripts were suppressed for these initial dependency checks. Future dependencies may legitimately require build scripts; review that requirement deliberately rather than blindly suppressing or enabling scripts. README's normal npm ci should be evaluated as dependencies change.

## Not implemented or claimed

No permanent automated test suite, ESLint configuration, SQLite driver/database, browser UI, authentication, publishing, scheduling, Docker setup, CI workflow, remote deployment or production-security certification is present. The initial home page is plain text and liveness does not check a database. No old mockups, PDF, private credentials or server connection details were copied into this fresh working tree.

The student subsequently approved Git author name Nicole and the GitHub account's no-reply email. The identity was configured repository-locally; global Git settings were not changed. These foundation files are prepared for the initial local commit. No GitHub push is implied: public upload is a separate step and must be verified.

## Next step

Review the initial commit in Git, open the fresh folder in WebStorm and select the documented Node24 interpreter. Proceed to meaningful feature tests and linting as Phase4. Any public push should be explicitly reported and checked; keep private infrastructure configuration out of the repository.
