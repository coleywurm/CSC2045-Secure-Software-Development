# Restricted demo staff authentication — API increment

## Status and limits

The student approved one synthetic demo-only publisher account. The original increment implements the authentication API and a protected read-only staff-status endpoint. Later protected draft create/edit routes reuse these guards and passed approved PR#5 verification. The new local publication extension also reuses them and needs its own verification; see protected-draft-editor.md and publication-snapshots.md. A later local browser sign-in/status/logout page is documented separately in demo-sign-in-page.md; protected editing is now merged and explicit publication is locally implemented with separate pending verification; see protected-draft-editor.md and publication-snapshots.md. Neither feature grants production/campus identity permissions. It is disabled by default. No real credentials, campus identity, persistent sessions, public exposure or application deployment were created.

This is deliberately a single-process, loopback-only course-demo mechanism, not production authentication. School identity integration and campus hosting/access approvals remain separate gates. The foundation and liveness routes remain available without sessions; when auth is disabled, auth/staff paths return404.

## Configuration and private credential creation

Do not send a password, hash, session secret or `.env.demo` file through chat or commit them. Do not place passwords in shell arguments/history, screenshots, logs or the repository example file. Do not enable dependency DEBUG logging for sessions; it can expose session data.

When ready for an actual local demo, run these in a local interactive terminal from the repository:

```bash
npm run demo:credentials
npm run start:demo
```

The helper prompts twice without echoing the password, requires15–128 characters, hashes it using Node's asynchronous scrypt (N32768/r8/p3, roughly32MiB work memory), and generates a random32-byte session-signing secret. It creates ignored `.env.demo` with mode0600 and exclusive creation; existing files/symlinks are never overwritten. No plaintext password is written. It refuses piped/CI input. Choose a unique strong demo passphrase, not a campus password.

The configured account is `demo-publisher`; its server-assigned role is publisher. The helper selects HOST127.0.0.1, PORT3000 and exact origin http://127.0.0.1:3000. Stop any previous app on that port before starting; do not kill an IDE process without review. If intentionally changing ports, update both PORT and DEMO_AUTH_ORIGIN privately. `npm start` retains the existing default configuration; only `npm run start:demo` explicitly loads `.env.demo`.

No credential file has been created in the real working tree by the assistant. Helper verification used only synthetic data in a disposable scratch folder. The helper now also prepares an owned0700 .local-data/demo directory and explicitly records DEMO_DRAFT_DB; app startup requires a private regular0600 file and no storage is shared implicitly with tests. Existing credentials/data are never overwritten by the helper. Actual account setup/user demonstration remains later work; the new local sign-in page has separate Playwright verification in demo-sign-in-page.md.

The server rejects incomplete/ambiguous enabled configuration and rejects all-interface/campus listening hosts before listening. Login routes independently require a loopback socket peer and exact Host; unexpected Origin and cross-site fetch metadata are rejected. Forwarded headers are not trusted. Approved SSH tunnelling can preserve loopback access; no new tunnel/exposure is configured by this increment.

The cookie is HttpOnly, SameSite=Strict, host-only and path `/`. **Secure is false only because this explicitly restricted demo uses HTTP loopback.** This is not suitable for a public network or a production login. HTTPS, proxy trust and production cookies require a separately reviewed deployment design. Docker bridge peers are intentionally rejected; this does not enable authentication via the earlier Docker-published preview. Docker auth remains off by default, and no real secrets are copied into images.

## Sessions, CSRF and throttling

Pinned express-session1.19.0 handles opaque session IDs and signing. Pinned memorystore1.6.8 provides bounded memory storage (maximum100 sessions with periodic expiry checks), rather than the library's unbounded default development store. Sessions are not shared between processes and disappear on restart. This may sign users out and requires re-login; it must not delete persistent announcement data.

Successful login regenerates the session ID and CSRF token. Server-side publisher authorization checks the configured username/role and a fixed15-minute expiry; activity does not extend that deadline. Logout requires POST, destroys the server session and expires its cookie. Signed-cookie tampering, replay after logout and old pre-login session IDs cannot grant staff access.

Every state-changing auth/staff request requires both an exact Origin and the session-bound random CSRF token in `X-CSRF-Token`. Login itself is protected against login CSRF. Missing, foreign-session and old tokens are rejected. Future staff mutations must remain behind the router's authorization and CSRF guards; adding a separate unguarded route would be a security regression.

The demo instance allows at most5 credential attempts (including successful attempts) per5-minute window, across new cookies and forwarded-IP claims. At most one scrypt verification runs at once; excess requests return429 with Retry-After. Failed known/unknown usernames get the same generic response and both perform password work. Throttling is process-local and resets on restart; this is not production/distributed abuse protection. A local user can still deny service to this small demo, and bounded session eviction may sign users out.

## API contract used by the local sign-in page

- GET `/auth/csrf`: obtains a pre-login CSRF token/session cookie; response is no-store.
- POST `/auth/login`: JSON username/password only, exact Origin and CSRF header required. Success returns username/publisher role and a rotated CSRF token, not password hashes or session IDs.
- GET `/auth/session`: requires an active configured publisher session and returns its username/role/expiry.
- POST `/auth/logout`: active session, exact Origin and current CSRF token required; success204.
- GET `/staff/status`: protected read-only status, not an editing or publishing feature.

JSON login bodies are limited to4KiB; unsupported fields/types, excessive credential lengths and malformed JSON are rejected without echoing passwords or stack traces. There is no self-registration, caller-selected role, password reset or production sign-in bypass. A browser sign-in page and Playwright workflow tests are now implemented locally; see demo-sign-in-page.md for their pending hosted/container verification.

## Verification observed locally

Clean Node24.22.3/npm11.19.1 installation with lifecycle scripts suppressed succeeded. Syntax/ESLint and180 Node cases passed (107earlier cases plus73auth/config/boundary cases). Dependency audit reported0known findings at verification, not a general security certificate. Real HTTP tests use synthetic credentials and loopback temporary listeners, not a real demo account.

Tests cover unauthorized staff reads/writes, configuration failure, socket/Host/Origin boundaries, generic credential failures, throttling/concurrency, session rotation, cookie flags, fixed expiry, logout/replay, cross-session/old/missing CSRF tokens, body limits and session loss on a fresh app instance. Host-header tests use raw HTTP because fetch can replace an overridden Host header; the actual guard was not weakened to satisfy the tests.

A scratch-only negative control removed the anonymous-access guard; its test failed with200instead of401. The actual source remained protected. A separate pseudo-terminal check with synthetic data verified hidden password input, hash-only storage, mode0600 and refusal to overwrite an existing credential file. Noninteractive helper refusal is also an automated Node test.

The student subsequently reports the expanded180-case suite passed in BOTH Fedora and Ubuntu Docker with180passes/0failures on each host. Required tracked build/source/test/helper files were copied to a fresh Ubuntu verification folder over strictly verified SSH, with every file's SHA256 matching. No actual credential file, private operational documents, Git history or host dependencies were copied. These container outcomes are student-observed reports, not independently captured full container logs. Actual GitHub Actions subsequently passed180cases for PR#3 and post-merge main46568761786; approved merge8728edf44ad2fb312b6c2bb4b41ef5bc03138d51. This does not verify subsequent page changes. Prior107-case hosted/container results do not cover this new code. The original API checks did not verify a browser UI; newer browser behavior is covered locally in demo-sign-in-page.md. Actual credential setup, editing authorization over implemented mutations, HTTPS/campus identity and production security remain unverified. No application deployment occurred.
