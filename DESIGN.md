# WMS Design

## Interpretation of the brief

This project implements a small, immediately consistent warehouse-management system for a synthetic 5×5 warehouse. `A1` is a transient transfer point; the other 24 cells are storage locations and each holds at most one active pallet. A load represents palletization at A1 followed by shuttle transfer. An unload returns the pallet to A1 and removes it from stock. No hardware integration, movement animation or tray-clear step is modelled.

The application is intentionally local-evaluation-first and provider-neutral: React/TypeScript for the UI, Django REST Framework for the required API, SQLite for local evaluation, and PostgreSQL for hosted persistence.

## Architecture

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS and Recharts. The dashboard is lazy-loaded so chart code is not in the initial bundle.
- **Backend:** Django 5, Django REST Framework and SimpleJWT. Roles are read from the live database user on every authenticated request.
- **Authentication:** JWT access/refresh tokens carry a `token_version`. Password changes increment that version, invalidating older access and refresh tokens.
- **Persistence:** `SQLITE_PATH` takes precedence locally; `DATABASE_URL` selects PostgreSQL when SQLite is unset. Hosted data must not rely on an ephemeral filesystem.
- **Cross-session updates:** the warehouse polls every three seconds and the dashboard every four seconds. Polling is chained, pauses in hidden tabs, refreshes on visibility, and discards stale responses by request sequence.

## Data relationships

- `User` has one role: `ADMIN`, `AUDITOR` or `TECHNICIAN`.
- `Location` is one of 25 unique codes. `A1` is `TRANSFER`; all others are `STORAGE`.
- `Pallet` has at most one active location through a one-to-one relationship. A partial unique constraint prevents duplicate active pallet numbers.
- `StockMovement` is an append-only audit record containing action, pallet, location, actor and timestamp.
- `Shuttle` stores the persisted identifier, status, battery level and update time.
- `DailyOccupancySnapshot` stores reproducible historical occupied/free counts, constrained to sum to 24.

Unloading preserves the pallet and movement history while clearing its active location. Revoking a user is a soft delete so historical actor references remain intact.

## Roles and permissions

- **Technician:** view map/details/shuttle; load and unload pallets.
- **Auditor:** view map/details/shuttle/dashboard; no stock or user mutations.
- **Admin:** all technician and auditor capabilities plus user creation, role assignment, password reset and access removal.

Restrictions are enforced in DRF permission classes and reflected in routes/navigation/controls. An administrator cannot demote, deactivate or delete their own account. The backend re-reads role and active status from the database, so client-side role caching is not the security boundary.

## Important workflows

### Load

1. The technician opens the load dialog and enters pallet number, barcode, product name, quantity and destination.
2. The UI requires exactly 25 valid unique map cells before enabling Load, sanitizes runtime payloads, and passes only validated storage cells to the dialog. Occupied choices are disabled; an incomplete grid is reported separately from a valid all-24-full warehouse.
3. Strict API serializers reject wrong types, blank values, Unicode digits, overlong strings and out-of-range quantities with `400`.
4. The API verifies that the destination exists, is storage and is free, and that the active pallet number is unique.
5. Pallet creation and the `LOAD` movement commit in one transaction. Success returns `201`; business conflicts return `409`.

### Unload

1. The technician selects an occupied storage cell.
2. The API rejects missing, transfer and already-free cells.
3. The pallet is made inactive, its location is cleared, and an `UNLOAD` movement is recorded atomically.
4. The map and dashboard refresh immediately and continue polling.

### Shuttle

All authenticated roles can read the single persisted shuttle record. Status editing, battery simulation and hardware communication are intentionally out of scope.

### Dashboard

The dashboard shows current occupied/free totals, utilization, active pallets and the latest 20 movements. The chart contains exactly seven chronological days:

- six prior days from `DailyOccupancySnapshot`;
- today computed from the current active-pallet set.

If a prior snapshot is absent, a deterministic date-based sample is used so the chart remains complete. This fallback is disclosed and is not presented as measured production history. Current counts, the live bar and active-pallet rows are derived from the same materialized result to avoid mixed snapshots.

## Validation and failure handling

- All JSON inputs use strict DRF fields/serializers; malformed input returns `400`, not `500`.
- Database constraints provide final protection for one pallet per cell, unique active pallet numbers, positive quantities and balanced snapshots.
- SQLite uses `IMMEDIATE` transactions, WAL, a busy timeout and bounded lock retries. Exhaustion returns a clear `503`; uniqueness/state conflicts return `409`.
- PostgreSQL uses row locks where appropriate and the same constraints.
- Refresh-token parsing errors are translated to authentication failures. Refresh does not require a valid access token in the request header.
- Deactivation and reactivation increment `token_version`, so revoked access and refresh tokens stay invalid even if an account is later reactivated. Password resets use an atomic version increment under concurrent writes.
- Usernames are case-sensitive and preserve their exact spelling across login, creation and demo seeding.
- A recursion-safe JSON parser converts excessively nested request bodies into `400` parse errors instead of `500`.
- Dashboard reads use `REPEATABLE READ` on PostgreSQL and one transaction/materialized result on SQLite.
- The frontend shares one in-flight silent refresh across concurrent `401`s. Login/logout advance a session epoch, and refreshes also check their expected refresh token; stale success or failure cannot set tokens, clear a later session or redirect it.
- Network/timeout/5xx failures preserve the session and surface retryable errors; only definitive authentication failures clear it.
- Dialogs support Escape, initial focus, Tab/Shift+Tab confinement and focus restoration. Create/reset forms block duplicate in-flight submissions, and user-list loads discard out-of-order responses.

## Security decisions

- Passwords are hashed by Django. API-created/reset passwords are 8–128 characters; hosted demo passwords are supplied separately and kept out of source.
- Production defaults to `DEBUG=false` and refuses to start without an explicit sufficiently long secret.
- CORS origins and allowed hosts are environment-driven.
- JWTs are stored in browser localStorage for this small demo. This is a conscious trade-off; a production system should evaluate HttpOnly cookies, CSRF protection and refresh rotation.
- No login throttling is implemented. This is a known limitation for an Internet-hosted demo.

## Trade-offs and deferred work

- Polling was chosen instead of WebSockets to satisfy the five-second requirement with minimal infrastructure.
- Historical snapshots are seeded sample data; there is no daily cron job yet.
- The shuttle is database-backed telemetry only.
- SQLite is supported for evaluation; hosted PostgreSQL was verified with live concurrency stress, while provider pooling and TLS/proxy settings remain environment-specific.
- Provider-level HTTPS, HSTS, proxy configuration, backups and uptime monitoring belong to deployment and must be documented with the chosen host.
