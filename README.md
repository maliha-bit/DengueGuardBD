# MosquitoCare BD — Frontend

Bilingual (English / বাংলা), mobile-first web app (PWA) for dengue in Bangladesh. It shows a
division-wise 7-day dengue risk forecast and connects citizens to hospital beds, doctor
appointments, symptom triage, home care guidance, labs, blood/platelet donors and breeding-site
reporting. Staff portals cover Hospital Staff, Lab Staff, Health Authority Officers and the System
Administrator.

**Live demo:** https://maliha-bit.github.io/DengueGuardBD/

Requirements: `docs/DengueGuard_BD_SRS.pdf` (FR01–FR39, NFR01–NFR32, UC01–UC35).

> **Where the data comes from.** The FastAPI backend (`backend/`) and ML forecasting module (`ml/`)
> are both implemented. Citizen-facing demo content — hospitals, donors, breeding reports, staff
> accounts — is seeded, simulated data (`backend/app/seed`), clearly not real dengue statistics. The
> 7-day division risk forecast itself is produced by a model trained on a real monthly case-count
> dataset; see **Dataset and ML forecasting model** below. The frontend can still run standalone
> against the mock API layer (`src/api/mock`, `VITE_USE_MOCK=true`) with no backend running.

## Tech stack

React 18 · Vite · TypeScript (strict) · Tailwind CSS · React Router v6 · TanStack Query v5 ·
i18next · Recharts · react-leaflet + OpenStreetMap · lucide-react · react-hook-form + zod ·
vite-plugin-pwa · Vitest + React Testing Library · Playwright + axe-core · ESLint + Prettier

## Getting started

Requires Node.js 22.

```bash
git clone -b frontend https://github.com/maliha-bit/DengueGuardBD.git
cd DengueGuardBD
npm install
npm run dev          # http://localhost:5173
```

### Environment variables

| Variable        | Default                          | Meaning                                                              |
| --------------- | --------------------------------- | -------------------------------------------------------------------- |
| `VITE_USE_MOCK` | `true`                            | `true` serves simulated data from `src/api/mock` (300–600 ms delay). |
| `VITE_API_URL`  | `http://localhost:8000/api/v1`    | FastAPI base URL, used only when `VITE_USE_MOCK=false`.              |

`.env` and `.env.production` both set `VITE_USE_MOCK=true` for now; copy `.env.example` to `.env.local`
(or edit `.env`) and set `VITE_USE_MOCK=false` to point the frontend at a running backend instead.

Even with `VITE_USE_MOCK=false`, several features have no backend route yet and stay on simulated
data regardless of the flag: donors, labs, the chatbot, notifications, breeding-site reports,
citizen appointment booking, the bed/case-trend/weather-driver/prevention-tip widgets, password
change, notification preferences, alert subscriptions, division districts, a hospital's doctor
listing, and triage history. Most of the staff side is in the same state: registering only creates
citizen accounts, so an *approved* staff/admin account (e.g. a demo one) is the only way in, and
the hospital-staff beds/doctors/schedule screens still send a different shape or HTTP method than
the backend expects. Logging in as an already-approved staff or admin account now lands on that
role's portal (the user menu's **Open staff portal** link also reaches it from the citizen side),
but only the hospital-staff doctor list (read-only) and admin's forecast-run screen inside it talk
to the real backend. See
`docs/superpowers/plans/2026-11-30-b10-frontend-integration.md` for the endpoint-by-endpoint
breakdown and which backend phase each one is waiting on.

### Demo roles

Use **Demo role** in the user menu to switch the mock signed-in user: citizen, donor, hospital
staff, lab staff, health authority or administrator. Public pages (risk map, hospital and lab
search, symptom checker, home care, chatbot, emergency, offline help) work without signing in.

## Scripts

| Command                 | What it does                                                         |
| ----------------------- | -------------------------------------------------------------------- |
| `npm run dev`           | Vite dev server                                                      |
| `npm run build`         | Type-check (`tsc -b`) and production build into `dist/`              |
| `npm run preview`       | Serve the production build                                           |
| `npm run lint`          | ESLint (incl. `jsx-a11y`), zero warnings allowed                     |
| `npm run format`        | Prettier (with Tailwind class sorting)                               |
| `npm run test -- --run` | Vitest unit/component tests, incl. the en/bn missing-key test        |
| `npm run test:e2e`      | Playwright on desktop (1280×800) and phone (390×844), incl. axe      |
| `npm run test:preview`  | Playwright against the production build: manifest, service worker, offline reload, base path |

Before committing: `npm run lint`, `npm run test -- --run`, `npm run test:e2e`, `npm run build`.

## Project structure

```
src/
  app/            router, providers, shells (CitizenShell, StaffShell), RequireRole guard
  components/ui/  Card, StatCard, Pill, Badge, Button, Skeleton, EmptyState, ErrorState, Modal, Sheet…
  components/     Sidebar, BottomNav, Topbar, RiskBadge, EmergencyButton, Disclaimer, InstallButton…
  features/       one folder per area (risk, hospitals, appointments, triage, homecare, chatbot,
                  donors, labs, reports, offline, hospital-portal, lab-portal, authority, admin…)
  api/            client.ts, staffClient.ts, queries, types.ts (ERD names), mock/ (handlers + seed)
  locales/        en.json, bn.json, locales.test.ts
  lib/            formatters (Bangla digits), risk rules, PWA hooks, lazyPage, utils
e2e/              Playwright tests against the dev server
e2e-preview/      Playwright tests against the production build (PWA)
```

## Accessibility and language

- WCAG 2.1 AA: risk is always text + icon + colour; touch targets ≥ 44×44 px; visible focus rings;
  skip link; dialogs trap focus, close on Esc and return focus.
- `e2e/a11y.spec.ts` runs axe (WCAG 2.0/2.1 A + AA) on every citizen page, the Bangla dashboard and
  every staff portal page. Serious or critical findings fail the run.
- Every string goes through i18next. `src/locales/locales.test.ts` fails if a key is missing or
  empty in either language, or if `{{placeholders}}` differ between languages.
- Medical screens show "Follows DGHS/WHO guidance. Not a diagnosis."

## Report reading and explanation

- Scanning a report photo or PDF (JPG/PNG via `tesseract.js`, PDF text layer or page-render-then-OCR
  via `pdf.js`) runs entirely in the browser, in `src/lib/ocr.ts` and
  `src/features/health-record/reportParsing.ts`. It only ever **prefills** the report values form —
  the user must review and confirm every field, with a "check these values" message, before anything
  is saved. Nothing is read directly into a saved value.
- `GET /reports/{id}/explain` returns a rule-based, bilingual, plain-language explanation of a lab
  report the caller owns: what each measured test is, whether it's within/above/below the normal
  range printed on that report, and the change since the previous report that measured the same
  test. It never names a medicine or a dose and never diagnoses; every normal explanation ends with
  "This is not a diagnosis. Please show this report to a doctor." The frontend ports the same logic
  (`src/features/health-record/reportExplanation.ts`) for mock mode on GitHub Pages, which has no
  backend to call.
- Danger thresholds (`backend/app/services/danger_thresholds.py`, ported to
  `src/features/health-record/reportExplanation.ts`) are checked **before** any explanation is built;
  if any is hit, the urgent "go to a hospital now" message is returned instead of the normal
  explanation:
  - platelet count below 20,000/µL
  - platelet count fallen 50% or more since the previous report that measured it
  - haematocrit risen 20% or more above the previous report that measured it
  - ALT or AST at or above 1,000 U/L
  - creatinine above 2.0 mg/dL

  These five numbers are a first-pass safety net, not clinical guidance, and must be reviewed and
  confirmed by a licensed doctor before being relied on for real patient-safety decisions.
- The chatbot's "Explain my latest report" (button and typed intent, English and Bangla) calls the
  same explanation for the logged-in user's most recent report, in both real and mock mode. A user
  with no reports yet is pointed to their health record; an anonymous user is asked to log in first.

## Performance

Every page is lazy-loaded through `src/lib/lazyPage.tsx`, which wraps `React.lazy` and adds
`preload()`. Vendor code is split into separate cached chunks (`vendor-react`, `vendor-query`,
`vendor-i18n`, `vendor-forms`, `vendor-recharts`, `vendor-leaflet`, `mock-data`). Leaflet and
Recharts load only on the pages that use them. The app-shell entry chunk is about 142 kB
(about 44 kB gzip).

## PWA and offline

- Installable: web manifest with 192/512 px and maskable icons. The **Install app** button in the
  top bar appears only when the browser offers installation.
- The service worker (Workbox, `autoUpdate`) precaches the whole app shell, every lazy page and both
  languages. Google Fonts and OpenStreetMap tiles are cached at runtime.
- When offline, a banner appears with a link to `/offline`. That page lists emergency numbers
  (999, 16263) and the last-seen division risk saved on the device. If a page's code cannot load,
  the route error screen offers Retry and a link to offline help.

## How to run the full project

The project has three parts, each its own Python/Node environment: the FastAPI **backend**
(`backend/`), the **ML** forecasting module (`ml/`), and this **frontend**. The backend imports the
ML module as a library, so install the ML module into the backend's virtualenv too.

### 1. Backend (FastAPI + database)

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate          # Windows; use `source .venv/bin/activate` on macOS/Linux
pip install -r requirements.txt
pip install -e ../ml            # the backend imports dengueguard_ml for forecasting
copy .env.example .env          # then paste your real Neon DATABASE_URL into .env
alembic upgrade head
python -m app.seed              # demo users, hospitals, labs, donors (simulated; safe to rerun)
uvicorn app.main:app --reload --port 8000
```

`GET http://localhost:8000/api/v1/health` returns `{"status", "version", "database"}`. `database`
is `"disconnected"` until `.env` has a real, reachable `DATABASE_URL`. Seeding does not create a
forecast, but the backend runs one itself at startup if the latest stored run
doesn't already cover today, and again every 24h after that (see **Running/refreshing the
forecast** under Deployment) — or trigger one immediately as an admin
(`POST /api/v1/admin/forecasts/run`), or run the ML module's own `forecast` command below. Either
way, `GET /api/v1/forecasts/latest` then returns 7 days for all 8 divisions.

Run tests with `pytest` (per-file timeout already set to 60s in `pyproject.toml`), lint with
`ruff check .`.

### 2. ML module (forecasting)

Can be installed standalone (its own venv) or, as above, editable-installed straight into the
backend's venv. It ships a pre-trained model, so training is optional.

```bash
cd ml
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
pip install -e .
copy .env.example .env          # leave DENGUEGUARD_DATABASE_URL empty to use local SQLite,
                                 # or paste the same Neon URL as the backend to share its database
python -m dengueguard_ml.cli init-db
python -m dengueguard_ml.cli import-monthly    # historical monthly data -> ml_dengue_monthly
python -m dengueguard_ml.cli forecast          # runs the shipped model once, stores the result
python -m dengueguard_ml.cli latest            # prints the stored forecast
pytest
```

`requirements.txt` pins `scikit-learn==1.6.0` to match the version the shipped model artifact was
pickled with — installing a newer scikit-learn here will fail to load it with an
`AttributeError`/`ArtifactError` (retrain with `train-forecast` instead, if that ever happens).
See `ml/README.md` for the full command reference (`train-forecast`, `status`, `ingest-live`, …).

### 3. Frontend

```bash
npm ci
npm run lint
npm run test -- --run
npm run build
npm run dev                     # http://localhost:5173
```

Set `VITE_USE_MOCK=false` and `VITE_API_URL` (see **Environment variables** above) to point the
frontend at the running backend instead of the mock API layer. With the backend from step 1 running
on port 8000:

```bash
VITE_USE_MOCK=false npm run dev
```

Login/register, profile, hospital search and the forecast chart then hit the real API; everything
listed above as still-simulated keeps working against the mock layer regardless.

### Environment files

| File | Copy from | Key variables |
| --- | --- | --- |
| `backend/.env` | `backend/.env.example` | `DATABASE_URL` (Neon, `postgresql+asyncpg://…`), `JWT_SECRET`, `CORS_ORIGINS`, `TEST_DATABASE_URL` (optional) |
| `ml/.env` | `ml/.env.example` | `DENGUEGUARD_DATABASE_URL` (empty = local SQLite, or the same Neon URL as the backend) |
| `.env` / `.env.production` (repo root) | already committed; `.env.example` shows the real-backend values | `VITE_USE_MOCK`, `VITE_API_URL` |

Never commit `backend/.env` or `ml/.env` — both are gitignored.

## Dataset and ML forecasting model

The 7-day division risk forecast is trained on a monthly dengue case-count dataset covering **8
divisions × 72 months (2020–2025)**: infected and death counts plus temperature, humidity,
pressure, pollution and population density per division-month. (A separate, unrelated 1,000-row
synthetic patient dataset is used only for a research-only clinical classifier — never for the
forecast, and never wired into triage or the chatbot.)

The selected model is **Ridge regression on log1p(cases)**, chosen over random forest and gradient
boosting by expanding-window cross-validation. Measured once on the 2024 test season (96 rows, 8
divisions × 12 months, never used for tuning) — full numbers in `ml/reports/forecast_evaluation.md`:

| Metric | Ridge (selected) | Persistence baseline | Seasonal-naive baseline |
| --- | --- | --- | --- |
| MAE | **327.69** | 650.64 | 2,386.93 |
| RMSE | **900.75** | 1,757.81 | 6,550.92 |
| R² | 0.90 | 0.61 | −4.38 |

- Beats both baselines on both MAE and RMSE in **8 of 8 divisions** (2024 test season).
- High-risk recall: **0.79** (target in the SRS is ≥ 0.80 — reported as measured, not met).

These numbers hold only for the 2024 test season; a 2025 holdout is weaker (beats both baselines in
5/8 divisions) — see `ml/README.md` §2 and §8 for the honest limitations list.

## Deployment

`.github/workflows/deploy.yml` deploys `dist/` to GitHub Pages on every push to `frontend`, live at
https://maliha-bit.github.io/DengueGuardBD/. Production builds use the `/DengueGuardBD/` base path
(set in `vite.config.ts`, case-sensitive), and `404.html` is a copy of `index.html` so deep links
work. The build step reads `VITE_USE_MOCK`/`VITE_API_URL` from the repo's Actions variables (see
step 5 below) and defaults to `VITE_USE_MOCK=true` when they're unset, so the live demo keeps
running on mock data until those variables are set.

### 1. Backend (Render)

Create the service from this repo via Render's **New +** → **Blueprint**, pointing at this repo —
Render reads the repo-root `render.yaml` and creates the `dengueguard-bd-api` web service from it
(region and plan also come from the blueprint).

### 2. Environment variables to set in the Render dashboard

`render.yaml` marks two variables as not synced, so Render will prompt for them when the Blueprint
is created (names only — never paste real values anywhere they'd get committed):

- `DATABASE_URL` — your Neon connection string, `postgresql+asyncpg://...`, using the `-pooler`
  endpoint Neon gives you, with `?ssl=require`.
- `JWT_SECRET` — see step 3.

`CORS_ORIGINS`, `UPLOAD_FOLDER`, `ENV` and `PYTHON_VERSION` already ship with safe defaults from
`render.yaml` and don't need to be set manually.

Two more are optional, with safe defaults, but worth setting explicitly before seeding a real
production deployment:

- `DEMO_PASSWORD` — the password the seed script hashes for every demo account. Defaults to the
  public `Demo@1234` used in this repo; set it to something else before seeding a deployment
  whose demo accounts shouldn't be guessable.
- `DEMO_ACCOUNTS_ENABLED` — set to `false` before seeding a deployment that must not ship demo
  logins at all (a seed run then creates no demo accounts, and skips the demo-account-attributed
  rows that depend on them). Only affects *future* seed runs — it does not retroactively remove
  demo accounts an earlier seed run already created on that database; re-seed with `--reset`, or
  delete those rows by hand, for that.

### 3. Generating a strong `JWT_SECRET`

```bash
python -c "import secrets; print(secrets.token_urlsafe(64))"
```

Run it locally and paste the output straight into the Render dashboard field — never into a file
that gets committed.

### 4. Running the seed once

Open a Shell on the Render service (Render dashboard → the service → **Shell**) and run:

```bash
python -m app.seed
```

### 5. Running/refreshing the forecast

Seeding does not create a forecast run on its own. The backend handles this itself once deployed:
at startup, and again every 24h, it checks whether the latest stored forecast run
already covers today and starts a new one if not — so a freshly deployed or long-idle instance
catches up without anyone triggering it by hand. Each run loads the model, predicts, then releases
both from memory immediately afterward, so only one run's worth of memory is ever held at a time on
Render's 512 MB free tier.

To trigger a run immediately instead of waiting for the automatic check — right after the first
deploy, for example — sign in as the admin demo account and use the admin portal's **Run forecast**
screen, or call `POST /api/v1/admin/forecasts/run` directly as an authenticated admin. If a stored
forecast doesn't cover today by the time someone loads the dashboard, it still renders with a
"Showing the last available forecast" label rather than an empty state.

### 6. Switching GitHub Pages to the real backend

In this repo's **Settings → Secrets and variables → Actions → Variables** tab, add:

- `VITE_USE_MOCK` = `false`
- `VITE_API_URL` = `https://<your-render-service>.onrender.com/api/v1`

then re-run the "Deploy to GitHub Pages" workflow (Actions tab → **Run workflow**, or push to
`frontend`).

### Free-tier cold starts

Render's free tier spins the service down after inactivity — the first request after idle can take
roughly 50 seconds. Neon's free tier also idles its compute. Both are already handled on the
backend side: `backend/app/db.py`'s connect timeout fails fast instead of hanging, and
`pool_pre_ping` re-establishes a stale connection instead of erroring on it.

> **Lab report file storage.** Uploaded test-report files (JPG/PNG/PDF) are written to local disk
> under `backend/var/uploads` behind a storage interface (`backend/app/services/storage.py`). On
> free/ephemeral hosting this storage does not persist across deploys or restarts — it is meant to
> move to cloud object storage (e.g. S3-compatible storage) later by swapping in one new class, with
> no change to any router.

## Contributions

Taken from git commit authorship (see `JOURNAL.md` for the day-by-day breakdown).

| Member | Student ID | Contributions |
| --- | --- | --- |
| Maliha Rahman | 232-35-229 | Frontend (project scaffold, UI kit, all feature phases, staff portals, PWA/offline support, Playwright end-to-end tests, GitHub Pages deployment) and backend (FastAPI scaffold, database models/schemas, migrations) (to be confirmed) |
| Safin Siddiqua | 232-35-435 | Dataset collection, Machine Learning, Database, Chatbot |

## Tools used

React, Vite, TypeScript, Tailwind CSS, FastAPI, PostgreSQL (Neon), Git/GitHub, and an AI coding
assistant (Claude Code) for parts of the code.
