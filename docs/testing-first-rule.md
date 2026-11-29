# First meaningful test: announcement display window

## What is being tested?

The pure function isWithinDisplayWindow(window, now) checks a schedule interval:

- Starts are inclusive: startsAt <= now.
- Ends are exclusive: now < endsAt.
- A null/omitted boundary is unbounded.
- Invalid windows/timestamps fail closed: return false rather than risk showing uncertain or expired content.

All non-null times are numeric milliseconds since the Unix epoch. Test fixtures use explicit UTC strings converted with Date.parse, avoiding host-local timezone interpretation. Date parsing, calendar/timezone validation in forms and database conversion are NOT implemented by this function. Passing a string directly is intentionally invalid.

The function does not mutate the input. A current-time argument lets tests control time; by default it uses Date.now. The test runner restores its mocked clock after the relevant test.

## Red: prove the tests detect missing behavior

The assistant first added the permanent test file and a deliberately unimplemented function that threw an error. npm test exited1 with:

```text
tests 42
pass 0
fail 42
Error: Not implemented yet: display-window eligibility
```

This was an expected temporary failure, not the submitted working state. It shows the test command actually exercised the missing rule. A planned failing demonstration is different from silently ignoring a broken check.

## Green: implement the rule and rerun

After implementing validation and boundary comparisons, npm test exited0 with:

```text
tests 42
pass 42
fail 0
```

The42 cases cover start/end boundaries, start-only/end-only/unbounded schedules, reversed/zero-length windows, timestamp0, negative timestamps, invalid types/NaN/infinities/out-of-range values, invalid window containers, an injected/default controlled clock and immutable inputs. Most are variations of one rule;42 tests does not mean42 application features are complete.

## Repeatable commands

Select the documented Node24 runtime, then from the repository root:

```bash
npm ci --ignore-scripts
npm test
npm run lint
npm run check
npm run audit:dependencies
```

The final clean install succeeded; syntax, ESLint and all42 unit tests passed. npm audit reported0 known vulnerabilities at this checkpoint. Dependency versions are pinned/locked. No known-vulnerability finding is not proof of secure design.

ESLint's explicit initial rules detect undefined/unused variables, unreachable code, debugger statements, loose equality and selected dynamic-code patterns. This is a small static-analysis baseline, not a comprehensive security scanner or style formatter. Configuration lives in eslint.config.js; tool version10.16.0 is locked as a development dependency.

A separate temporary smoke check also confirmed that the real application entrypoint still starts, responds and shuts down. The student-run development server's liveness response remained200. The smoke script was not substituted for the permanent domain tests.

## Scope limits

This function is NOT yet wired into a playlist, database or web endpoint. It does not decide whether content is published, archived or authorized; those will need separate rules and tests. No API authorization, draft isolation, browser scheduling, live countdown, outage clock handling or physical display behavior is claimed as tested here.

No Docker/server configuration, CI workflow, external feed or production data was involved. Checks were run on the Fedora development workstation; Ubuntu execution is a later environment milestone.

## AI/process disclosure

The assistant drafted the tests, demonstrated the intentional failure, implemented the function and reran the checks after explaining the contract. The student should review and run the suite, describe representative cases in their own words, and distinguish observed results from unimplemented features in the course reflection.
