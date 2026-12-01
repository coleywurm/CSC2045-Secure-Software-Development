# Agreed course-demo direction

The original Monday, November30,2026 demonstration target was not met. The student now aims for the following day around1:30p.m. Mountain time, with limited availability; this is a tentative aim, not a delivery guarantee. This is a course demonstration, not the entire source specification's production MVP. Delivery status must be reported honestly; the foundation/internal draft-storage increment does not yet meet these goals.

- Rally Poster visual direction with eight rotating demo pages.
- Protected staff editing, playlist ordering and removal/archive.
- Draft/save must not change the public display; explicit publish and withdrawal update it without a manual restart.
- Configurable live countdown and scheduled-content eligibility.
- SQLite persistence across application restarts, with separate test/demo storage.
- Meaningful automated checks and documented reproducible setup.

Live RSS ingestion and student uploads are deferred; any related demo screens must be clearly labeled placeholders. Registration collection, campus production identity, public deployment and physical device acceptance must not be silently claimed as implemented.

## Selected tools

JavaScript/Node24LTS, npm, Express and SQLite; WebStorm on Fedora; Git/GitHub; Node's built-in test runner, Playwright and ESLint; Docker Engine/Compose; GitHub Actions. These are staged decisions, not a statement that all tools/features are installed.

The required server is Ubuntu. Existing approved network/SSH access is separate from application authentication. The course emphasizes secure development and automated checks, not offensive testing. One developer needs access.

Unknown campus identity, public-access, privacy and accessibility approvals remain unknown. Use synthetic data. Confirm whether the instructor requires test execution on Ubuntu itself. Containers on one host are not complete isolation for destructive security tests.

## Explain, implement, verify

Proceed in small understandable increments. Explain each step before applying changes, then record versions, commands, observed results and limitations. Do not substitute empty tests for feature verification or refer to an earlier prototype as the new product.
