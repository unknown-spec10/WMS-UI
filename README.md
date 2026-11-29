# WMS Frontend UI (Phase 2)

React 18 + TypeScript + Vite + Tailwind CSS frontend for the Warehouse Management
System, with a Chromium-only Playwright E2E suite. It talks exclusively to the
real Django REST API in the separate backend repository — there are no mocks and
no backend code here.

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

`npm start` runs `scripts/start.mjs`, which launches Vite with
`--host $HOST --port $PORT --strictPort` (defaults `127.0.0.1` / `3000`). The
launcher uses Node's `spawn` with the Vite JS entry point, so it behaves
identically on Windows and Linux. `npm run dev` is an alias.

### API base URL resolution

The first non-empty value wins, and trailing slashes are stripped before use:

1. `VITE_API_BASE_URL`
2. `REACT_APP_API_BASE_URL`
3. `API_BASE_URL`
4. `http://127.0.0.1:8000`

`vite.config.ts` injects the resolved value as the compile-time global
`__API_BASE_URL__`; `src/api/client.ts` normalises it again at runtime so URLs
are always `${base}/api/...`, never `${base}//api/...`.

## Build

```powershell
npm run build   # tsc --noEmit && vite build
```

## Tests

```powershell
npm test
```

Playwright uses Chromium only, a `list` reporter, and no `webServer` block — the
external evaluation harness starts both servers. Set these before running:

| Variable | Purpose |
| --- | --- |
| `UI_BASE_URL` / `BASE_URL` | Browser target (default `http://127.0.0.1:3000`) |
| `API_BASE_URL` | API target used by direct API assertions |
| `EVAL_ADMIN_USERNAME` / `EVAL_ADMIN_PASSWORD` | Admin credentials |
| `EVAL_AUDITOR_USERNAME` / `EVAL_AUDITOR_PASSWORD` | Auditor credentials |
| `EVAL_TECHNICIAN_USERNAME` / `EVAL_TECHNICIAN_PASSWORD` | Technician credentials |
| `PLAYWRIGHT_JSON_OUTPUT_FILE` | Optional JSON report path |

Example full-stack run (servers already running):

```powershell
$env:UI_BASE_URL='http://127.0.0.1:3001'
$env:API_BASE_URL='http://127.0.0.1:8001'
$env:PLAYWRIGHT_JSON_OUTPUT_FILE='./tmp_eval/report.json'
npm test
```

Suites: technician load/unload lifecycle, cross-session polling within 5 s,
RBAC + dashboard, shuttle + admin user management, and validation/conflict
feedback. All credentials come from the environment.

## Application notes

- Tokens live in `localStorage`; a cached user without either token is discarded
  on boot. `/api/auth/me/` hydrates the user on boot and on window focus (at most
  once every 10 s), with a generation guard so a stale response cannot repopulate
  state after logout. Concurrent 401s share one refresh request. Only definitive
  401 (after refresh fails) or 403 end the session; network errors, timeouts and
  5xx responses keep the session and show a non-destructive banner with Retry.
- Requests time out after 60 s; a request still pending after 3 s shows a subtle
  `Waking up server…` pill for free-tier cold starts.
- The warehouse map polls every 3 s and the auditor dashboard every 4 s, both
  with chained timeouts, sequence guards (a slow old response never overwrites a
  newer snapshot), hidden-tab pausing, and immediate refresh on visibility.
- Modals hold their own state, so polling never closes them or overwrites form
  input. A cell unloaded elsewhere shows an inline stale banner while the modal
  is open. All dialogs support `Escape` to close, focus their first control,
  restore focus on close, and contain Tab navigation. Failed password resets keep
  the dialog open with the error and typed value intact.
- The destination picker disables occupied cells and reports when all 24 are
  full. Chart dates render as `MM-DD` on small screens while tooltips keep the
  full `YYYY-MM-DD`.
- `DashboardPage` is lazy-loaded, so Recharts ships in its own chunk instead of
  the initial bundle.
- `vercel.json` rewrites all paths to `/index.html` for SPA deep links.

### Pallet details

`GET /api/warehouse/` embeds `pallet: null | {id, pallet_number, barcode,
product_name, quantity, loaded_at}` on every location. The grid's occupied-cell
previews and the detail modal render those fields directly — for every role,
including an auditor who never visits `/dashboard`. An open modal keeps the last
API value visible if another session unloads the cell mid-inspection, alongside
the "unloaded in another session" banner.
