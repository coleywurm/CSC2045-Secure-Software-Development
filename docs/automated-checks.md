# Automated GitHub checks — Phase6

## Status

`.github/workflows/checks.yml` is active on main. With explicit student approval, PR#1 was published, its actual hosted checks inspected, then separately approved for merge. Merge commit562631cf1c764926144072a71272965f39d8d218 completed the Phase6 exercise. Branch/PR/post-merge runs passed with42tests/0failures and0known dependency findings. This does not prove branch-protection enforcement or verify subsequent feature changes automatically.

## What the workflow does

On pushes, pull requests and manual dispatch, a GitHub-hosted Ubuntu24.04 runner selects the exact Node version in `.node-version` (currently24.22.3). It records Node/npm versions, installs the lockfile using `npm ci --ignore-scripts --no-fund`, runs `npm run check` (syntax, ESLint and unit tests), and runs `npm run audit:dependencies`.

The audit step runs even if code checks fail, provided dependency installation succeeded and the run was not cancelled. Installation or check failures fail the job; no failure is silently accepted. Superseded runs on the same workflow/ref are cancelled, and jobs have a ten-minute timeout. npm cache accelerates downloads; it does not replace the locked installation.

`actions/checkout` and `actions/setup-node` are pinned to full commit revisions resolved from their official v6 tags during preparation. Review and validate updates deliberately, including their upstream changes. Checkout does not persist credentials. The workflow token has only `contents: read`; there are no deployment steps, server connections, private keys, application secrets or write permissions. It uses ordinary `pull_request`, not privileged `pull_request_target`.

A subsequent approved workflow change adds a separate `Chromium sign-in workflows` job on hosted Ubuntu22.04: locked installation, explicit Chromium/OS dependency installation on that disposable runner, then `npm run test:browser`. Chromium sandboxing stays enabled. The existing Node/audit job remains on Ubuntu24.04. This browser job passed on actual PR#4 and post-merge main46572468036 with16browser cases; the new local draft editor expands to30cases and needs its own hosted verification. Browser tests use synthetic per-test apps and no actual credentials, with screenshot/video/trace capture disabled.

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

## Verified GitHub exercise and ongoing gates

PR#1: https://github.com/coleywurm/CSC2045-Secure-Software-Development/pull/1

Successful run IDs: push46543895108, pull-request46543895738 and merged-main46546299301. The inspected PR log confirmed Node24.22.3/npm11.19.1 and read-only Contents token permission, in addition to successful install/check/audit steps. The student approved publishing the reviewed branches and separately approved merging; local main was synchronized afterward. No application deployment occurred.

For each new increment, review contents before public upload, publish/open a PR with approval, inspect its own hosted results and obtain review/merge approval. No required-check/branch-protection settings have been configured or verified. Passing checks are not enforced review policy and do not certify missing application functionality. The107-case draft-storage increment subsequently passed actual PR#2 and post-merge main checks (merge3a30ae0, main run46564319399). The180-case demo-auth increment also passed PR#3 and post-merge main46568761786 (merge8728edf). The183-Node/16-browser sign-in page increment passed actual PR#4 and post-merge main46572468036 (merge6db48cb). The229-Node/30-browser protected editor passed actual PR#5 and post-merge main46580235091 (merge58600f8). The275-Node/44-browser publication increment passed actual PR#6 and post-merge main46589659482 (merge15b6d81). The307-Node/67-browser player passed actual PR#7 and post-merge main46714236956 (merge0a9e145). The315-Node/74-browser rotation increment passed actual PR#8 and post-merge main46721217399 (merge352a93a). The359-Node/87-browser countdown increment passed actual PR#9 and post-main46732669570 (merge aa44973). The400-Node/105-browser hours/rules increment passed actual PR#10/post-main46747433600 (merge2c8e833). The443-Node/131-browser remaining-screen increment subsequently passed actual PR#11/post-main46755724059 (merge babc680). The495-Node/156-browser staff-management increment subsequently passed actual PR#12/post-main46765970487 (merge8f24d05). The523-Node/215-browser TV-page increment subsequently passed actual PR#13/post-main46777689403 (merge87aecf3). The524-Node/230-browser unattended-display increment has local evidence only until its own actual hosted jobs are observed.
