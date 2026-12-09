# PCC E-Sports Digital Signage

CSC2045 Secure Software Development course project.

**Current local milestone: test-only resize completion synchronization.** Register a test observer after the existing synchronous app listener and before the real viewport command, then wait for native handling at the requested dimensions. Every original geometry assertion remains byte-for-byte unchanged; no application/styles/expiry/dependency changes. Local571Node/464sandboxedChromium pass; repaired case plus2newregressions repeated20times EACH=60passes/no retries. See [resize test synchronization](docs/resize-test-synchronization.md). Old failed actual-main CI is retained; new publication/hostedCI/separate merge/mainCI/sync remain pending. Docker's71inputs are unchanged; host-evidence reuse proposed, no new host run. No deployment/full-MVP acceptance.

**Previously merged: schedule-expiry fix.** See [schedule expiry](docs/schedule-expiry.md) for its reviewed historical checkpoint; its actual post-main run exposed the resize-test failure addressed by this test-only increment.

**Previously merged: disconnected photo composition.** See [photo composition](docs/photo-composition.md) for its reviewed historical checkpoint.

**Previously merged: disconnected news composition.** See [news composition](docs/news-composition.md) for its reviewed historical checkpoint.

**Previously merged: signup composition.** See [signup composition](docs/signup-composition.md) for its reviewed historical checkpoint.

**Previously merged: team-rankings composition.** See [rankings composition](docs/rankings-composition.md) for its reviewed historical checkpoint.

**Previously merged: countdown composition.** See [countdown composition](docs/countdown-composition.md) for its reviewed historical checkpoint.

**Previously merged: lab-rules composition.** See [rules composition](docs/rules-composition.md) for its reviewed historical checkpoint.

**Previously merged: lab-hours composition.** See [hours composition](docs/hours-composition.md) for its reviewed historical checkpoint.

**Previously merged: announcement composition.** See [announcement composition](docs/announcement-composition.md). Extra mockup event-detail fields are not implemented.

**Previously merged: shared brand theme.** All four pages share palette/font/spacing values; staff pages use the signage brand family. See [shared theme](docs/shared-theme.md). The separately disclosed development-only dependency advisory remains open.

**Previously merged milestone: unattended public signage.** The eight restricted-demo concepts, staff management and TV content pages are merged. The public view now runs locally with **no buttons/navigation/visible diagnostic chrome**, **30 seconds per content page**, and automatic valid-feed recovery. Staff editing remains separate. New host/CI checks and human/device/operational acceptance remain pending. No live RSS, uploads or registration collection. Saving never changes the public copy. Feed refresh continues during automatic playback; detected failures clear cached feed content and visible rendering. Auth/storage still require explicit private configuration and are off by default; the unconfigured static screen cannot create a feed/database. No deletion/historical revision restore, campus identity, student submissions or production deployment is claimed. See docs/unattended-display.md and earlier guides for scope/evidence. Fitted desktop pages retain full content; loading/empty/error/unfittable views show a neutral branded holding poster, not stale or clipped content. OS screensaver/kiosk/fullscreen setup is separate.

## Prerequisites

- Node.js24.22.3 (24LTS baseline) and npm11.19.1.
- Git; WebStorm is the selected IDE, but the project is not IDE-dependent.
- A free local port3000, or another PORT value chosen explicitly.

The Node major is enforced by package.json/.npmrc, while .node-version and .nvmrc record the baseline patch. These files do not install Node automatically. The npm packageManager field documents the intended tool version; npm ci plus the lockfile reproduces application package versions.

### This Fedora workstation

Node24 was installed from the official Linuxx64 archive under the user's directory. Its SHA256 was compared with the checksum published by nodejs.org. The system Node26 installation and shell startup files were left unchanged.

For a new terminal session, run:

```bash
export PATH="$HOME/.local/opt/node-v24.22.3-linux-x64/bin:$PATH"
cd "$HOME/Projects/CSC2045-Secure-Software-Development"
node --version
npm --version
```

On another computer, install a compatible Node24 release using an appropriate supported method; do not copy a Linux executable to another OS/architecture. Exact versions and any upgrades should be reviewed and documented.

## Install and run

```bash
npm ci --ignore-scripts
npm run check
npm start
```

Visit http://127.0.0.1:3000/ or http://127.0.0.1:3000/health/live . Stop with Ctrl+C. To restart automatically while editing JavaScript, use npm run dev instead of npm start.

Optional: copy .env.example to .env to customize local settings. Node reads .env when present. The example contains no credentials; .env is ignored by Git. Keep HOST=127.0.0.1 for workstation development. Do not bind to all interfaces or expose the application without an explicit deployment/access decision.

The health endpoint proves only that this Node process can respond. It is not database readiness, authorization or full application acceptance.

## Restricted demo login preparation

Demo auth is disabled by default. See docs/demo-staff-auth.md before running the private interactive credential helper (`npm run demo:credentials`) and explicit demo start (`npm run start:demo`). Never send the resulting `.env.demo`, password/hash or session secret through chat or Git. The sign-in page is `/auth/sign-in`; when an explicit private database is configured, its verified-session panel links to `/staff/drafts`. The updated helper prepares `.local-data/demo` privately and records its explicit database path; do not overwrite an older config/data file. Read docs/protected-draft-editor.md for current verification and setup limits. No campus/public binding or Docker-bridge login is enabled.

## WebStorm

Open this repository folder. In Settings → Languages & Frameworks → Node.js (the label may vary by version), select this workstation's interpreter:

```text
/home/nicole/.local/opt/node-v24.22.3-linux-x64/bin/node
```

Confirm the interpreter and npm version rather than assuming the terminal's system Node is the project version. The student selected Node24 in WebStorm and ran start; independent process inspection confirmed the intended executable and project directory. The assistant has not installed IDE plugins.

## Source control and dependencies

- GitHub remote: https://github.com/coleywurm/CSC2045-Secure-Software-Development
- Repository is public. Review every staged file before publishing.
- Commit package.json, package-lock.json, code and documentation.
- Do not commit node_modules, environment secrets, SSH/VPN files, database files or generated test reports.
- private=true prevents accidental npm publication; it does not make the GitHub repository private.
- A gitignore rule is not a secret scanner and does not remove already tracked sensitive files.
- Express is pinned as a direct dependency; npm resolves transitive versions in the lockfile.
- Review dependency updates and run checks. npm audit identifies known package vulnerabilities, not all application flaws.

The student approved Git author name Nicole and the account's GitHub no-reply email. These are configured for this repository only, not globally. No personal email address is used. Repository configuration is local and is not installed automatically when someone else clones the project; they should use their own approved identity.

## Next milestones

1. Review the completed Fedora/Ubuntu container foundation evidence in docs/container-workflow.md:42 passing tests on each host, healthy non-root app runtime and cleanup. Database storage isolation must be added with SQLite.
2. GitHub Actions is active on main after reviewed PR#1 and passing branch/PR/post-merge checks. New increments still need their own reviewed publication and actual CI verification. See docs/automated-checks.md.
3. Verify/review unattended playback and recovery, then obtain human/device and operational acceptance separately.
4. Add API/browser tests as those workflows exist.
5. Deploy only after the environment/access plan is agreed and tested.

## Automated checks

```bash
npm test
npm run lint
npm run check
npm run audit:dependencies
npm run test:browser
npm run check:all
```

npm test runs571 local Node/storage/HTTP cases with test concurrency capped at2. npm run test:browser runs464 sandboxed Chromium workflows; npm run check:all runs both suites. Prior462-case expiry evidence does not establish this new test-only increment or override the failed actual-main resize check. Docker's lightweight test target runs Node/HTTP cases only, not Chromium. npm run lint runs pinned ESLint10.16.0 with the repository's explicit small rule set. npm run check combines syntax, lint and unit checks. The dependency audit is separate and only identifies known reported package vulnerabilities. The GitHub workflow runs installation, combined checks and the audit with read-only permissions; see docs/automated-checks.md for its findings policy, local evidence and remaining GitHub verification. npm run test:watch reruns unit tests while editing.

Use WebStorm's package.json run arrow beside test or check, just as for start. Tests run separately from any existing development server and require no external database service, VPN, real-time delay or student data. SQLite tests create/remove isolated temporary databases; HTTP auth tests start/close temporary loopback listeners with synthetic credentials. They are not a full application/security audit. The earlier mockup checks are not tests of this new application's missing features.

Current locked dependencies install with lifecycle scripts suppressed. If future packages require build scripts, review that need and update the documented installation policy explicitly rather than enabling arbitrary scripts without review. See docs/testing-first-rule.md for the red-to-green evidence and coverage limits.

## Documentation

See docs/project-plan.md for scope, docs/setup-record.md for observed setup evidence, and docs/container-workflow.md for container commands, restrictions, observed Fedora/Ubuntu results and remaining feature-level limitations. Assignment reflection and source PDFs remain outside this fresh repository unless explicitly reviewed and added later.
