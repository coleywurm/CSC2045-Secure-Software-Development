# Restricted demo sign-in page

## What is implemented

When demo auth is explicitly enabled, `/auth/sign-in` serves a small staff sign-in page with username/password labels, demo restrictions, status/errors, a verified-session panel and sign out. It uses the existing loopback-only authentication/CSRF/session controls; it does not create a second authentication path. When demo auth is off, the page/assets remain404.

The original sign-in increment has no announcement editor or publish action. A later local protected editor is documented in protected-draft-editor.md; sign-in offers its link only when the server confirms explicit storage configuration. No registration, campus sign-in or student data is added. It is a staff utility, not one of the eight signage templates or production branding/accessibility acceptance. No real credential file/account or persistent application deployment was created by this increment.

## Local use when explicitly agreed

Follow docs/demo-staff-auth.md to privately create `.env.demo` in an interactive terminal, then run `npm run start:demo`. Never paste that file, password/hash or session secret into chat, Git, screenshots or command-line arguments. Visit:

```text
http://127.0.0.1:3000/auth/sign-in
```

Do not replace an existing WebStorm app on3000 without review. Use only native loopback access or an approved SSH tunnel preserving the configured origin. The earlier Docker preview on3080 does NOT enable this login: demo auth remains off by default, and bridge peers are intentionally rejected. No new SSH tunnel, exposure, HTTPS proxy or service configuration was created here.

## Browser behavior and safeguards

External JavaScript uses same-origin requests and session-bound CSRF tokens, including token refresh after session rotation. It verifies `/auth/session` before showing staff status; page state is never authorization. Success moves focus to the signed-in heading. Wrong credentials use a generic announced error; passwords are cleared immediately after submission and not written by the page to localStorage, sessionStorage or URLs. Browser/password-manager behavior remains under the user's control.

Logout calls the protected POST API rather than merely hiding the panel. Interrupted logout is reported as an unconfirmed connection—not a claim that the server session ended. Retry rechecks the actual server session. Session status is checked every60seconds while signed in and on window focus; expiry returns to the form. Server expiry/authorization remains authoritative on every staff request even between polls.

Fetch requests have a10-second timeout. Network failure hides private status, clears displayed account text/password and disables sign in until a successful retry. It cannot guarantee server logout when disconnected. Initial form fields are disabled until the script obtains a session-bound token; with JavaScript disabled, the page explains why credentials are unavailable rather than using an unsafe fallback.

Only fixed HTML/JS/CSS asset filenames are served. There are no inline scripts/styles or third-party resources. CSP permits scripts/styles/connect/form only from self, denies other resources by default and forbids framing/base changes; X-Frame-Options DENY and restrictive Permissions-Policy accompany the assets. Untrusted account text is assigned with textContent, never innerHTML. All responses remain no-store and assets alone do not create anonymous sessions. Existing HTTP-loopback cookie exceptions and production limitations still apply.

The layout has associated labels, visible focus, status/alert announcements, large controls and no animation. Keyboard-only and320px reduced-motion cases are automated, not a full accessibility audit; screen-reader, cross-browser, physical display and campus acceptance remain unperformed.

## Test commands and separation

```bash
npm run check
npm run test:browser
npm run check:all
```

`check` runs syntax/ESLint and183 Node/HTTP cases. `test:browser` runs16 real Chromium workflows through Playwright1.65.1. `check:all` runs both. Each browser test starts/closes its own temporary loopback app with synthetic credentials and isolated memory sessions; no `.env` or actual account is loaded, and no existing app process is reused or killed. Browser session expiry uses an injected server clock, not a15-minute wait or test-only HTTP backdoor.

Chromium runs headlessly with its sandbox enabled. Screenshots, traces and videos are off; generated reports stay ignored. This Fedora workstation already had matching Chromium revision1255 (159.0.8154.6) in the user browser cache; no system packages or OS security policies were changed. On a supported host without the browser, explicitly install the pinned driver's browser using `npx --no-install playwright install chromium`. Review missing OS dependencies separately; do not disable SELinux/AppArmor or sandboxing as a shortcut.

Docker's existing test target continues to run the Node/HTTP suite only; it contains the page assets for HTTP checks, but no browser binary or Playwright configuration/spec files. The prepared GitHub workflow adds a separate browser job on a hosted Ubuntu22.04 runner, installing Chromium/runner dependencies there; the existing Node/audit job remains on Ubuntu24.04. Both retain full-SHA action pins, read-only contents permission and no secrets. Hosted browser execution subsequently passed on PR#4 and post-merge main46572468036, but is not a test on the actual Ubuntu26.04 course server. Required-check/branch-protection enforcement is not configured.

## Observed verification

A fresh disposable copy using Node24.22.3/npm11.19.1 passed locked installation without lifecycle scripts, syntax/ESLint,183Node/HTTP cases and16Chromium cases. Browser suite repeated twice:32passes with no retries. Dependency audit reported0known findings at verification. actionlint1.7.12 accepted the updated two-job workflow; local configuration checks do not constitute GitHub execution.

Browser cases cover required fields, failed/successful login, cookie rotation/HttpOnly behavior, no page storage/URL credentials, reload, logout, controlled expiry, network loss at bootstrap/login/logout/polling, retry, throttling response, keyboard/narrow-layout/reduced-motion, disabled JavaScript, safe account text and CSP inline blocking. Negative control in a disposable copy skipped the server logout call; its browser test correctly failed rather than accepting fake UI logout. Actual source remained unchanged/passing.

A synthetic screenshot of the blank sign-in form was visually inspected; its temporary listener was closed. This is not a deployed service or manual screen-reader/physical-device test.

The student subsequently reports the expanded183-case Node/HTTP Docker suite passed on BOTH Fedora and Ubuntu (Fedora explicitly183passes/0failures; Ubuntu all tests passed). Required tracked build/source/test/helper/page files were transferred to a fresh Ubuntu verification folder over strictly verified SSH, with every file's SHA256 matching. No actual credentials, private operational documents, Git history or host dependencies were copied. These are student-observed container outcomes, not independently captured full logs. The student subsequently approved publishing and separately merging PR#4 at6db48cb; actual PR/post-merge main46572468036 jobs passed183Node/16Chromium cases. User credential setup/demonstration remain pending. The later229Node/30browser draft-editor increment needs its own host/hosted checks. Docker runs the Node/HTTP suite, not the16Chromium cases. No application deployment or real account setup occurred.
