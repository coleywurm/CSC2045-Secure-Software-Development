# Shared brand theme

This records the shared-theme checkpoint. The later [announcement composition](announcement-composition.md) preserves the base CSS extraction checkpoint but appends announcement-only layout rules; read that guide for current signage composition and expanded verification.

`src/web/theme.css` is the shared source of palette, display/UI font-family and common spacing values. It is served at the fixed public `/theme.css` URL and loaded before page-specific CSS by the display, sign-in, draft editor and playlist management pages.

- `--color-brand`, `--color-background`, `--color-text`: sampled maroon, near-black and white.
- Surface, selected, accent, muted, border, divider, placeholder, error and focus tokens cover their distinct roles.
- `--font-display` and `--font-ui` preserve separate signage and form typography. No remote fonts.
- `--space-page` and `--space-control` centralize common padding; layout-specific measurements stay local.

The palette derives from the supplied logo/Rally Poster reference, not an independently approved institutional brand guide. Staff/login pages now use the same brand family rather than the older green/gold palette. This increment does **not** redesign public signage to match mockup composition: expanding all display tokens reproduces the entire pre-theme display stylesheet exactly.

## Editing

Change semantic values in `theme.css`, not repeated hex literals in page CSS. All four pages use the changed sheet on their next page load; there is no live stylesheet editor, theme query switch or automatic CSS hot reload. Keep controls/forms in staff styles and TV-specific layout/pagination in display styles—sharing values does not mean sharing every selector.

Check readable text, control boundaries, selected/error/focus states and the full geometry/playback suite after changes. Typography/spacing can affect measured fit and page count. Preserve complete content, 30-second pages, automatic recovery and noninteractive public output; do not fix overflow by clipping or shrinking text arbitrarily.

## Asset/security boundary

The theme is a fixed, anonymous, session-free same-origin CSS asset, including with demo authentication disabled. It contains no account/configuration/data values. Only the explicitly allowlisted filename is served, not a static directory; query values cannot choose files or themes. GET/HEAD are available; write methods do not serve the sheet. Existing no-store/nosniff/no-referrer/CSP/framing protections remain. No inline CSS, third-party requests, relaxed CSP, authentication bypass or database migration is introduced.

## Local verification checkpoint

534 Node/HTTP cases and 243 sandboxed Chromium cases pass, including 10 new Node/HTTP and 13 new browser cases. New browser cases are repeated twice (26 passes), without retries. Scratch mutations removing the editor's theme link or hardcoding the public brand background cause genuine assertion failures. The display extraction has a byte-for-byte expanded-CSS regression checkpoint from `d9cca7d`.

Tests include actual stylesheet load order/computed values, one-sheet brand propagation across all four pages, representative contrast/control/focus checks, narrow staff layouts and save-only privacy. The student approved the staff palette in a synthetic screenshot review; this is not signage mockup acceptance. These are bounded checks, not complete accessibility, human visual, physical-TV, security or reliability acceptance.

Fedora and Ubuntu Docker test runs each passed syntax/lint and all 534 Node/HTTP cases, with zero failures/cancellations/skips. Both complete user-captured logs were inspected. All 62 allowlisted test/build source files matched across hosts by SHA256; no private configuration/data was transferred. Docker runs Node/HTTP, not Chromium. These checks do not constitute application deployment or physical-device acceptance.

A fresh dependency audit reports one **low-severity development-only minimatch advisory**, GHSA-3924-r96c-gp9w, in the existing unchanged lockfile (11.0.9 via ESLint). Production-only audit reports zero known findings; this is not an all-dependency zero-findings claim. Dependency remediation is tracked separately; this theme increment changes no dependencies. Docker compatibility is verified for this increment; public push/PR, hosted checks, merge and deployment remain separate gates. The student explicitly deferred the dependency patch; the low advisory remains open.
