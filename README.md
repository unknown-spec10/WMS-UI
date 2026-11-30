# Warehouse Management System — Frontend

React 18 + TypeScript + Vite + Tailwind CSS frontend for the Warehouse Management
System, with a Chromium-only Playwright suite. The integration suites exercise
the real Django REST API; deterministic regression specs intercept API responses
and serve an in-memory UI build without starting a server.

## Documentation and links

- [Design and engineering decisions](DESIGN.md)
- [AI workflow and verification](AI_USAGE.md)
- API setup and contract: [API repository README](https://github.com/unknown-spec10/WMS#readme).
- Public UI repository: https://github.com/unknown-spec10/WMS-UI
- Public API repository: https://github.com/unknown-spec10/WMS
- Hosted UI: https://wms-ui-mu.vercel.app
- Hosted API: https://wms-api-7fbc.onrender.com
- Browser login: https://wms-ui-mu.vercel.app/login

## Tested runtime

- **Node.js v24.11.0** (npm 11.6.1)
- React 18.3.1, Vite 5.4.20, TypeScript 5.6.3, Tailwind CSS 3.4.17
- `@playwright/test` 1.65.1 with Chromium (Chrome for Testing 159.0.8154.6)

## Setup

```powershell
npm install
cp .env.example .env   # optional: edit values; .env is never committed
```

## Run

```powershell
npm start
```

`npm start` runs `scripts/start.mjs`, which loads `.env` files for `HOST` and
`PORT` (real process environment values win) and launches Vite with
`--host $HOST --port $PORT --strictPort` (defaults `127.0.0.1` / `3000`). The
launcher uses Node's `spawn` with the Vite JS entry point, so it behaves
identically on Windows and Linux. `npm run dev` is an alias.

### API base URL resolution

The first non-empty value wins, and trailing slashes are stripped before use:

1. `VITE_API_BASE_URL`
2. `REACT_APP_API_BASE_URL`
3. `API_BASE_URL`
4. `http://127.0.0.1:8000`

`vite.config.ts` loads `.env` files and injects the resolved value as the
compile-time global `__API_BASE_URL__`; real process environment values take
precedence for the same variable name. `src/api/client.ts` normalises it again
at runtime so URLs are always `${base}/api/...`, never `${base}//api/...`.
Playwright's config and helpers use the same `.env` loading and process-environment precedence for the UI target, JSON report path, API target and `EVAL_*` credentials.

## Build

```powershell
npm run build   # tsc --noEmit && vite build
```

## Tests

```powershell
npm test
```

Playwright uses Chromium only, `list` plus a full `json` reporter, and no
`webServer` block — the external evaluation harness starts both servers. The
JSON report defaults to `./tmp_eval/report.json`. Set these before running the
integration suites:

| Variable | Purpose |
| --- | --- |
| `UI_BASE_URL` / `BASE_URL` | Browser target (default `http://127.0.0.1:3000`) |
| `API_BASE_URL` | API target used by direct API assertions |
| `EVAL_ADMIN_USERNAME` / `EVAL_ADMIN_PASSWORD` | Admin credentials |
| `EVAL_AUDITOR_USERNAME` / `EVAL_AUDITOR_PASSWORD` | Auditor credentials |
| `EVAL_TECHNICIAN_USERNAME` / `EVAL_TECHNICIAN_PASSWORD` | Technician credentials |
| `PLAYWRIGHT_JSON_OUTPUT_FILE` | Override the full JSON report path (default `./tmp_eval/report.json`) |

Example full-stack run (servers already running):

```powershell
$env:UI_BASE_URL='http://127.0.0.1:3001'
$env:API_BASE_URL='http://127.0.0.1:8001'
$env:PLAYWRIGHT_JSON_OUTPUT_FILE='./tmp_eval/report.json'
npm test
```

Suites: technician load/unload lifecycle, cross-session polling within 5 s,
RBAC + dashboard, shuttle + admin user management, successful admin password
reset with old-token invalidation, validation/conflict feedback, and offline
regressions for focus containment, cross-account refresh races, concurrent
401 deduplication, dialog in-flight guards, out-of-order user loads, polling
retry, chart accessibility, 390 px layout, malformed warehouse payloads, and
environment/reporter configuration. All integration credentials come from the
environment.

### Recorded verification

- `npm run build` — passed (`tsc --noEmit` and Vite production build).
- Full `npm test` against the hosted Vercel UI and Render API — **39 passed, 0 skipped** in the final run, with a full JSON report containing 39 expected and 0 unexpected results. An earlier pre-final run passed 36/37 before one Render cold-start timeout; that test passed on a warm rerun and the gap is disclosed in `AI_USAGE.md`.
- Offline regression/config subset — **33 passed, 0 skipped**.
- Production bundles: main **208.52 kB** (65.20 kB gzip), dashboard **393.01 kB**
  (108.26 kB gzip).

## Application notes

- Tokens live in `localStorage`; a cached user without either token is discarded
  on boot. `/api/auth/me/` hydrates the user on boot and on window focus (at most
  once every 10 s), with a generation guard so a stale response cannot repopulate
  state after logout. Session epochs and expected-refresh-token guards prevent
  stale refresh success/failure from touching a later account. Concurrent 401s
  share one refresh request. Only definitive 401 (after refresh fails) or 403
  end the session; network errors, timeouts and 5xx responses keep the session
  and show a non-destructive banner with Retry.
- Requests time out after 60 s; a request still pending after 3 s shows a subtle
  `Waking up server…` pill for free-tier cold starts.
- The warehouse map polls every 3 s and the auditor dashboard every 4 s, both
  with chained timeouts, sequence guards (a slow old response never overwrites a
  newer snapshot), hidden-tab pausing, and immediate refresh on visibility. An
  initial failure clears Loading and offers Retry. Incomplete, duplicate or
  invalid location payloads show an error and render missing cells as disabled
  Unknown values rather than inventing FREE capacity. Loading is disabled unless
  the exact 25-cell grid is valid; the dialog separately requires 24 valid unique
  storage cells before distinguishing free capacity from an all-full warehouse.
- Modals hold their own state, so polling never closes them or overwrites form
  input. A cell unloaded elsewhere shows an inline stale banner while the modal
  is open. All dialogs support `Escape` to close, focus their first control,
  restore focus on close, and contain Tab navigation. Failed password resets keep
  the dialog open with the error and typed value intact. Create/reset dialogs
  block duplicate in-flight submissions and disable their controls; user-list
  responses are sequence-guarded against out-of-order overwrites.
- The destination picker disables occupied cells and reports when all 24 are
  full. Chart dates render as `MM-DD` on small screens while tooltips keep the
  full `YYYY-MM-DD`; the chart has an accessible name and a screen-reader table
  containing all seven dates and values.
- `DashboardPage` is lazy-loaded, so Recharts ships in its own chunk instead of
  the initial bundle.
- `vercel.json` rewrites all paths to `/` for SPA deep links.

### Pallet details

`GET /api/warehouse/` embeds `pallet: null | {id, pallet_number, barcode,
product_name, quantity, loaded_at}` on every location. The grid's occupied-cell
previews and the detail modal render those fields directly — for every role,
including an auditor who never visits `/dashboard`. An open modal keeps the last
API value visible if another session unloads the cell mid-inspection, alongside
the "unloaded in another session" banner.

## Demo usernames

- `demo_admin`
- `demo_auditor`
- `demo_technician`

Hosted passwords are submitted separately and are never stored in this repository.

## Known limitations

- Polling is used instead of WebSockets.
- Historical occupancy is seeded synthetic data plus live current state; there is no daily snapshot cron.
- Hosted PostgreSQL was verified with live login, load/unload and concurrency stress; provider pooling and production TLS/proxy settings remain environment-specific.
- JWTs are stored in localStorage for this demo.
- Login throttling, backups and monitoring are deferred.
- Free-tier cold starts and 14-day availability depend on the selected providers.
