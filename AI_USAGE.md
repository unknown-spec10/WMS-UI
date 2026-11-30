# AI Usage

AI assistance was used throughout planning, implementation, testing, documentation, debugging and review. The candidate remains responsible for the submitted system and its explanation.

## Tools and tasks

- **Hermes Agent / AI coding assistants:** requirement extraction, architecture decisions, Django/React implementation, regression tests, documentation, code review and deployment planning.
- **Independent AI review passes:** backend correctness, frontend behavior, accessibility, documentation completeness and compliance with the take-home brief.
- **Automated verification:** Django tests, TypeScript/Vite build, Playwright, malformed-input fuzzing, concurrent SQLite stress tests and manual browser checks at desktop/mobile sizes.

No model names, private prompts, token logs or subscription details are included.

## How outputs were checked

- Every backend change was covered by focused tests before the full suite was run.
- The UI was type-checked and production-built.
- Playwright exercised the real local UI and API, including RBAC, load/unload, cross-session updates, dashboard, shuttle/admin and validation/conflict flows.
- JSON Playwright reports were inspected for all expected results and correct exit status.
- Stress probes went beyond the curated suite: simultaneous duplicate loads, all-cell loads, duplicate unloads, mixed churn, malformed JSON values and concurrent dashboard reads.
- Browser checks covered mobile layout, chart labels, keyboard focus, Escape behavior and API-outage handling.

Final verification recorded 67/67 backend tests, all 37 Playwright tests passing against the hosted Vercel UI and Render API across the initial run and a warm rerun, a clean production build, zero HTTP 500s across 144 malformed-input cases, zero inconsistent responses across 112 hosted concurrent reads, and a clean hosted concurrency stress run after the threaded Gunicorn fix. The first hosted Playwright run passed 36/37; the remaining test hit a documented Render cold-start timeout and passed on rerun.

## Concrete corrections made after review

- Replaced deferred SQLite write behavior with immediate transactions, WAL/busy-timeout tuning, bounded retries and deterministic conflict responses.
- Added strict DRF input validation and regression cases for wrong types, Unicode digits, oversized values and boundary lengths.
- Added token versioning so password resets invalidate existing access and refresh tokens.
- Corrected admin self-protection to use validated boolean values.
- Added database-backed readiness and snapshot sum constraints.
- Deduplicated concurrent silent token refreshes.
- Added sequence-guarded polling for warehouse and dashboard data.
- Revalidated authentication on focus with stale-response protection.
- Shortened mobile chart ticks and lazy-loaded the dashboard bundle.
- Disabled occupied destinations and added an all-full state.
- Added dialog Escape/autofocus and keyboard focus containment.
- Made the conflict Playwright test create and clean its own occupied pallet.
- Corrected refresh-token error translation, long-digit validation and snapshot-consistent read construction.
- Made deactivation/reactivation permanently revoke old tokens and protected concurrent password resets with atomic version increments.
- Added recursion-safe JSON parsing and PostgreSQL repeatable-read dashboard snapshots; usernames remain case-sensitive to avoid unsafe Unicode migrations.
- Added cross-account silent-refresh guards, strict malformed-location load gating, in-flight form guards and out-of-order user-list protection.
- Added the required design and AI-usage documentation.
- Added auth-session epochs and expected-refresh-token guards so delayed refreshes cannot overwrite or clear a later account, while retaining single-flight refresh for concurrent 401s.
- Loaded Playwright config/helper values from merged `.env` files with process-environment precedence.
- Sanitized warehouse locations, gated loading on the exact 25-cell grid, and separated incomplete storage data from the all-full state.
- Added per-dialog in-flight guards and sequence-guarded user-list loads.
- Added a server-backed password-reset/token-invalidation integration test and a 390 px map/dashboard/dialog regression.

## Remaining uncertainty and limitations

- Hosted PostgreSQL was verified with live login, load/unload and concurrency stress; provider pooling and production TLS/proxy settings remain environment-specific.
- The historical chart uses seeded synthetic snapshots plus live current state; it is not production telemetry.
- Polling is used instead of WebSockets.
- JWTs are stored in localStorage; a production system may prefer HttpOnly cookies and refresh rotation.
- Login throttling, automated daily snapshot jobs, backups and monitoring are deferred.
- Free-tier cold starts and 14-day availability depend on the selected hosting provider.
