# Automated GitHub checks — Phase6

## Status

`.github/workflows/checks.yml` is prepared and locally validated. It has NOT been pushed or executed on GitHub. A successful local run is not a successful GitHub Actions run or proof of branch protection. Phase6 remains open until the reviewed branch → pull request → checks → merge exercise is completed.

## What the workflow does

On pushes, pull requests and manual dispatch, a GitHub-hosted Ubuntu24.04 runner selects the exact Node version in `.node-version` (currently24.22.3). It records Node/npm versions, installs the lockfile using `npm ci --ignore-scripts --no-fund`, runs `npm run check` (syntax, ESLint and unit tests), and runs `npm run audit:dependencies`.

The audit step runs even if code checks fail, provided dependency installation succeeded and the run was not cancelled. Installation or check failures fail the job; no failure is silently accepted. Superseded runs on the same workflow/ref are cancelled, and jobs have a ten-minute timeout. npm cache accelerates downloads; it does not replace the locked installation.

`actions/checkout` and `actions/setup-node` are pinned to full commit revisions resolved from their official v6 tags during preparation. Review and validate updates deliberately, including their upstream changes. Checkout does not persist credentials. The workflow token has only `contents: read`; there are no deployment steps, server connections, private keys, application secrets or write permissions. It uses ordinary `pull_request`, not privileged `pull_request_target`.

The runner executes repository scripts; do not add privileged credentials or self-hosted campus runners for untrusted pull requests. Installation lifecycle scripts remain disabled under the current dependency policy. Review any legitimate future build-script requirements before changing that policy.

## Dependency findings policy

`npm run audit:dependencies` uses `npm audit --audit-level=high`, including development dependencies. Known high/critical findings fail the workflow. Lower-severity findings are still reported and must be reviewed, not treated as harmless because the command exits successfully.

For a finding, record the affected dependency/version, advisory/severity, relevant application use, proposed fix and follow-up owner in a tracked issue or review record. Review whether untrusted input can reach the affected behavior. Prefer a supported dependency update; review lockfile changes and rerun checks before merging. Do not use `npm audit fix --force`, disable the audit, or add an undocumented exception simply to make checks green. Unresolved high/critical findings block the normal merge exercise pending remediation or an explicitly reviewed, documented policy decision.

The audit depends on registry availability and reported advisories; a registry error is a failed check, not a clean audit. Zero findings is not proof of application security. Audits may send dependency metadata to the configured npm registry; no application data or credentials are intentionally supplied by this workflow.

## Local verification performed

- actionlint1.7.12 reported no workflow errors. Its official release archive was downloaded to disposable session scratch storage and checked against the release's SHA256 list; it was not installed globally. External ShellCheck/Pyflakes integration was disabled; inline shell is limited to the shown Node/npm commands.
- A fresh disposable local copy used Node24.22.3/npm11.19.1 and successfully ran the exact install/check/audit commands.
- Syntax and ESLint passed;42 unit cases passed,0 failed; npm audit reported0known vulnerabilities at this check.
- These are Fedora local checks, not GitHub runner execution. Earlier Fedora/Ubuntu container verification is documented separately in container-workflow.md. Whether the instructor requires all tests to execute on the actual Ubuntu server remains a clarification item.

## Remaining GitHub exercise

Review repository contents before any public upload. Then, with the student's approval, publish an appropriate branch, open a pull request, inspect the actual Actions logs/results and review the change before merging. The public remote currently has no uploaded baseline, so initial publication/branch arrangement needs explicit review. Do not claim CI, review enforcement or required checks are operational until verified on GitHub; any branch-protection settings are a separate configuration step.
