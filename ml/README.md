# DengueGuard BD — ML and database module (`ml/`)

Self-contained Python package that adds **dengue forecasting** and **database integration** to the existing
project. It does not touch the frontend, adds no API server and no Docker files, and **modifies no existing file**.
The backend (FastAPI) imports it as a library.

> The repository ZIP I received was the **frontend branch only** (React + mock API). The FastAPI backend and its
> models live on another branch that was not included, so I could not read its models, Alembic setup or folder
> layout. Everything here is therefore namespaced (`ml_*` tables, package `dengueguard_ml`) so it cannot collide
> with it. Section 7 lists what to check when you merge.

---

## 1. What was built

| Area | Module (`ml/src/dengueguard_ml/`) | What it does |
|---|---|---|
| Loading / validation | `loading.py` | Reads `dataset.xlsx`, fixes its quirks (merged Division/Year cells, `"28 °C"` text, trailing spaces), validates ranges, duplicates, grid completeness |
| Features | `features.py` | Lagged cases (t, t-1, t-2), 3-month mean, growth, same-month-last-year, deaths, weather, month sin/cos, pollution/density, division. **No look-ahead** (tested) |
| Risk | `risk.py` | Per-division thresholds (P50/P80 of training months) → low/medium/high; trend arrow |
| Training | `training.py`, `evaluate.py`, `reporting.py` | Time-aware split, CV model selection, baselines, metrics, per-division report, feature-group importance |
| Inference | `predict.py` | `ForecastPredictor` – loads artifact, validates input, returns structured `DivisionForecast` objects |
| Patient model | `clinical.py` | Research-only classifier for `dataset2.csv` (see §3) |
| Database | `db/connection.py`, `db/migrate.py`, `db/migrations/0001_initial.sql`, `db/repositories.py` | Connection/transaction management, schema, insert/update/query functions |
| Ingestion | `ingestion.py` | Validates new monthly records; `LiveDataSource` interface + generic `HttpJsonSource` |
| Glue | `services.py` | `DengueMLService`: import, ingest, run forecast, store, retrieve, risk-change detection |
| CLI | `cli.py` | `python -m dengueguard_ml.cli <command>` |

### SRS requirement mapping

| SRS | Status |
|---|---|
| FR04 data prep + training, time-based split, baselines | Done on the supplied **monthly** data (no daily/rainfall/sunshine). ARIMA and XGBoost not used (see §8) |
| FR05 / UC05 forecast all 8 divisions, risk class, trend, top drivers, store with run time + model version, compare with previous run, keep last forecast on failure, mark a division unavailable if data is missing | Done (`run_forecast`) – **monthly, one month ahead, not 7 daily** |
| FR06/FR07 data for the map and alerts | `latest_forecast()` / `latest_forecast_frontend()`; risk changes in `ml_risk_changes` (the backend sends the notifications) |
| NFR19 refresh ≤ 5 min | A full run takes about 0.1 s on the sandbox (measured, SQLite) |
| NFR20 beats persistence & seasonal naive overall and in ≥ 6/8 divisions | **2024 test: met (8/8)**; 2025 holdout: 5/8 (not met) |
| NFR21 high-risk recall ≥ 0.80 | **2024 test: 0.79 – not met** (reported as measured); 2025 holdout 0.97 |
| Records model version + run time with every forecast | Done (`ml_forecasts.model_version`, `generated_at`, `ml_forecast_runs`) |

---

## 2. Measured results (nothing typed by hand — see `reports/forecast_evaluation.md`)

Protocol: target = cases in month *t+1*; **train** targets 2021-01…2023-12; **test** 2024 (SRS test season, used once);
**extra holdout** 2025; model chosen by expanding-window CV inside the training period (validate 2022, then 2023),
score = RMSE on log(1+cases). Seed 42. The production model is then refitted on all 2020–2025 months; reported
metrics always belong to the train-only model.

Selected model: **Ridge regression on log1p(cases)** (CV RMSE-log 1.222 vs random forest 1.237, gradient boosting 1.242).

| 2024 test (96 rows) | MAE | RMSE | R² |
|---|---|---|---|
| **Ridge (selected)** | **327.7** | **900.8** | **0.90** |
| Persistence | 650.6 | 1,757.8 | 0.61 |
| Seasonal naive | 2,386.9 | 6,550.9 | −4.38 |

* Beats both baselines on MAE and RMSE in **8 of 8** divisions (2024) — but only **5 of 8** in the 2025 holdout.
* Risk class (2024): accuracy 0.72, high-risk recall **0.79**, high precision 0.85. The seasonal-naive baseline has
  higher high-risk recall (0.97) because it over-predicts after the huge 2023 season, at much lower precision (0.61).
* Biggest misses are the Nov 2024 peaks (e.g. Dhaka actual 17,785, predicted 10,651): the model under-predicts peaks.
* Weather barely matters in this data: feature-group importance is recent cases 0.78, seasonality 0.18, everything
  else ≤ 0.013. So the "top drivers" are mostly "recent cases" and "same month last year".

---

## 3. The two datasets

| | `dataset.xlsx` → `ml/data/raw/dengue_monthly_division.xlsx` | `dataset2.csv` (already in repo as `data/dataset.csv`, identical) |
|---|---|---|
| Content | 8 divisions × 72 months (2020-2025): Infected, Death, temperature, Humidity, Pressure, Pollution, Density, Class | 1,000 patients, **all Dhaka**: serology, symptoms, platelets, WBC, `Outcome` |
| Used for | **Forecasting** (the SRS requirement) + historical import into `ml_dengue_monthly` | Imported to `ml_clinical_cases`; **research model only** |
| Findings | No missing/duplicate rows after cleaning; 93 zero-case months; 2023 is an extreme year (323,971 cases vs 65,081 in 2022 and 101,252 in 2024). The `Class` column's cut-offs don't match the counts (e.g. Dhaka "Medium" up to 240, "High" from 92) so it is **not used as a label** | No missing/duplicates. `Outcome` = 1 whenever NS1 = 1 and is almost determined by NS1/IgG/IgM → **label leakage** if serology is used |
| Merged? | No. Different grain (division-month vs patient) and no shared key beyond "Dhaka" | |

Patient model (research only, `reports/clinical_evaluation.md`): serology is **excluded**. On a held-out 20% (200 rows)
it scores accuracy 0.985, ROC-AUC 0.999. **That is suspiciously high** — with serology included it is 1.000 — which suggests
`Outcome` was generated from the other columns by a rule (synthetic or curated data). Do not quote it as real-world
accuracy. The SRS says the system does not diagnose, so this model is **not wired into triage or the chatbot** and every
prediction carries `not_a_diagnosis: true`.

---

## 4. Database

Reuses PostgreSQL (the README says Neon). The same `DATABASE_URL` the backend uses works; a `postgresql+asyncpg://…?ssl=require`
URL is converted automatically. With no URL set it falls back to a local SQLite file for development/tests.

| Table | Purpose |
|---|---|
| `ml_dengue_monthly` | Monthly records. `record_origin` = `csv_import` (historical file) / `live_ingest` / `manual`; `is_provisional`; unique (division, month) |
| `ml_clinical_cases` | Patient rows from dataset2 (no personal identifiers in the source); idempotent re-import via content hash |
| `ml_ingest_batches` | Audit of every import/ingest: received / inserted / updated / rejected + reasons |
| `ml_model_versions`, `ml_risk_thresholds` | Model registry (one active per task) and the documented per-division thresholds |
| `ml_forecast_runs`, `ml_forecasts` | One run = trigger, who, status, data-through date; one row per division with predicted cases, risk, trend, drivers, model version, time |
| `ml_risk_changes` | Division risk changes between consecutive runs, with `alert_dispatched` for the backend to flag after notifying |

*Processed features are not stored*; they are rebuilt from raw rows on every run, so there is nothing to go stale.
Indexes: (division, period), origin, (division, generated_at), pending alerts. CHECK constraints reject unknown
divisions, negative counts, humidity outside 0–1. Each service call is one transaction (rollback on any error).

There is **no live data source**: the CSV/XLSX files are historical. `ingestion.py` defines the record contract and a
generic HTTP JSON source. **You must supply** `DENGUEGUARD_LIVE_URL` (+ `DENGUEGUARD_LIVE_TOKEN`) or implement `LiveDataSource`
for your real feed. The supplied data ends in **Dec 2025**, so until newer monthly records are ingested the forecast is
for Jan 2026 and is stale.

---

## 5. File placement

Unzip so that the `ml/` folder sits at the **root of your repository** (next to `package.json`, `data/`, `src/`).
Every file is **new**; **no existing file is replaced or modified.**

| File (inside `ml/`) | Destination in your repo | New / change | Why |
|---|---|---|---|
| `README.md` | `ml/README.md` | new | this guide |
| `pyproject.toml` | `ml/pyproject.toml` | new | makes `pip install -e ml` work (import `dengueguard_ml` anywhere) |
| `requirements.txt` | `ml/requirements.txt` | new | ML/DB dependencies (kept apart from the backend's requirements) |
| `.env.example`, `.gitignore` | `ml/` | new | config template; ignores `.env`, SQLite files |
| `src/dengueguard_ml/*.py` (`config, constants, loading, features, risk, training, evaluate, artifacts, predict, clinical, ingestion, services, reporting, cli, __init__`) | `ml/src/dengueguard_ml/` | new | ML pipeline, inference, services |
| `src/dengueguard_ml/db/*.py`, `db/migrations/0001_initial.sql` | `ml/src/dengueguard_ml/db/` | new | connection, migration runner, schema, repositories |
| `data/raw/dengue_monthly_division.xlsx` | `ml/data/raw/` | new | your `dataset.xlsx` (needed to train; not otherwise in the repo) |
| `models/forecast/…`, `models/clinical/…` | `ml/models/` | new | trained artifacts (≈ 45 KB) — commit them or regenerate with §6 |
| `reports/forecast_evaluation.{md,json}`, `clinical_evaluation.{md,json}` | `ml/reports/` | new | measured evaluation |
| `tests/*.py` | `ml/tests/` | new | 59 tests |

`dataset2.csv` is **not** duplicated: the CLI reads the existing `data/dataset.csv` at the repo root.

---

## 6. Setup and run (Windows PowerShell; run from the repo root)

```powershell
# 1. integrate (adds only the ml\ folder)
Expand-Archive -Path "$HOME\Downloads\DengueGuardBD-ml-integration.zip" -DestinationPath . -Force

# 2. environment + dependencies (Python 3.10+)
cd ml
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pip install -e .

# 3. configuration (optional: leave DENGUEGUARD_DATABASE_URL empty to use local SQLite)
Copy-Item .env.example .env
notepad .env                      # paste your Neon URL here to use PostgreSQL

# 4. database
python -m dengueguard_ml.cli init-db
python -m dengueguard_ml.cli import-monthly          # historical monthly data -> ml_dengue_monthly
python -m dengueguard_ml.cli import-clinical         # data\dataset.csv -> ml_clinical_cases

# 5. model (artifacts already included; run this to retrain and rewrite reports)
python -m dengueguard_ml.cli train-forecast
python -m dengueguard_ml.cli train-clinical          # optional research model
Get-ChildItem models\forecast                         # verify artifacts

# 6. predictions
python -m dengueguard_ml.cli forecast                 # runs, stores, detects risk changes
python -m dengueguard_ml.cli latest                   # prints the stored forecast
python -m dengueguard_ml.cli status

# 7. tests
pytest
```

Other commands: `ingest-live` (needs `DENGUEGUARD_LIVE_URL`), `train-forecast --from-db`, `train-forecast --no-register`.
Run `forecast` daily from Task Scheduler / cron / the backend's scheduler for the SRS "refreshed daily" behaviour.

Sequence for a fresh setup: install → `.env` → `init-db` → `import-monthly` → (`import-clinical`) → `train-forecast` (or use the shipped model) → verify `models/forecast/CURRENT` → wire the service into the backend (§7) → `pytest` → start the app with its normal startup.

---

## 7. Using it from the existing backend

```python
# anywhere in the backend (after `pip install -e ml`)
import asyncio
from dengueguard_ml.services import DengueMLService

ml = DengueMLService.from_env()      # reads DENGUEGUARD_DATABASE_URL or DATABASE_URL
ml.init_db()                          # once at startup (idempotent)
```

| Need | Call | Returns |
|---|---|---|
| Admin "Run forecast" / daily job (UC05) | `ml.run_forecast(trigger="manual"\|"scheduled", triggered_by=str(user_id))` | `RunResult(run_id, status, model_version, n_ok, n_unavailable, risk_changes, message)` |
| Risk map / dashboard (UC06) | `ml.latest_forecast()` | run dict + `forecasts[]` (risk_level, trend, predicted_cases, drivers, target_month…) or `None` |
| Same, in the frontend's `ForecastRun` shape | `ml.latest_forecast_frontend()` | `{generatedAt, days[7], forecasts[...], granularity:"monthly", unavailableDivisions, dataThrough}` |
| Division history of forecasts | `ml.forecast_history("dhaka", limit=30)` | list of dicts |
| Stored cases of a division | `ml.division_history("dhaka")` | list of dicts |
| Alerts to send (FR07) | `ml.pending_risk_changes()` then `ml.mark_alerts_dispatched([ids])` | `[{id, division_id, previous_level, new_level, …}]` |
| New monthly records | `ml.ingest_records([{"division":"dhaka","period":"2026-01","infected":120,...}], source="hospital-feed")` | `ImportResult` (bad records rejected one by one) |
| Live pull | `ml.pull_live()` | `ImportResult` |
| Direct prediction without DB | `ForecastPredictor.load().predict(history_df)` | `list[DivisionForecast]` |

The service is **synchronous**. In async FastAPI routes call it through a thread (this snippet is illustrative —
FastAPI is not installed here, so the route code itself is untested; the service calls it wraps are tested):

```python
@router.get("/forecast/latest")
async def latest_forecast():
    data = await asyncio.to_thread(ml.latest_forecast_frontend)
    if data is None:
        raise HTTPException(503, "Forecast is not available right now.")   # UC06 failed end condition
    return data

@router.post("/admin/forecast/run")                       # your existing admin auth dependency
async def run_forecast(user=Depends(require_admin)):
    r = await asyncio.to_thread(ml.run_forecast, "manual", str(user.id))
    return {"runId": r.run_id, "status": r.status, "message": r.message, "riskChanges": r.risk_changes}
```

**Things you must decide / check when merging (nothing in existing code was changed for them):**

1. **7-day vs monthly.** The frontend `Forecast` is one division × one *day*. The data is monthly, so
   `latest_forecast_frontend()` spreads each monthly forecast evenly over the first 7 days of the forecast month
   (`predictedCases = monthly / days_in_month`) and marks rows `derivedFromMonthly: true`. It is a presentation
   adapter, **not** a daily forecast. Real daily forecasting needs the daily dataset the SRS describes.
2. **Drivers.** The frontend `DriverFactor` is `rainfall|humidity|temperature|sunshine`. This data has no rainfall/sunshine,
   and the drivers the model returns are `recent_cases`, `seasonality`, `temperature`, `humidity`, `pressure`. The frontend type/UI needs
   those names (or map only `temperature`/`humidity`).
3. **Existing tables.** If the backend already has `forecast`/`forecast_job` tables, keep them as the API-facing tables and
   copy from `ml_forecasts`, or point to `ml_*` directly. No FK to the backend's `divisions` table exists because I could not see it; `division_id` uses the same slugs as the frontend.
4. **Migrations.** `init_db()` uses its own `ml_schema_migrations`. If you use Alembic, paste `0001_initial.sql` into a revision (replace `{PK}` with `BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY` and `{TS}` with `TIMESTAMPTZ`).
5. **Driver.** The package uses synchronous `psycopg` (v3) for PostgreSQL; the backend's `asyncpg` is untouched. `psycopg[binary]` is the only added dependency and is needed only for PostgreSQL.
6. Python/package versions: `scikit-learn` pickles are version-specific; the artifact records the version and warns on mismatch — retrain if so.

---

## 8. Known limitations (honest list)

* **Not the SRS dataset.** SRS wants daily division data with rainfall/sunshine (Mendeley, 2022-2024). The supplied file is monthly, 2020-2025, no rainfall/sunshine. So: one-month-ahead forecast, no 7-day forecast.
* **ARIMA and XGBoost are not included**: `statsmodels`/`xgboost` were not installable in my environment (no network). Baselines are persistence and seasonal naive; models are Ridge, Random Forest, Gradient Boosting (scikit-learn).
* **Small data**: 8 × 36 training rows; 2023 is an extreme outlier season; the model under-predicts peaks; per-division high-risk recall rests on 1-8 cases per division.
* NFR21 (high-risk recall ≥ 0.80) is **not met** on 2024 (0.79).
* **Risk thresholds** (P50/P80 per division) are my choice, documented in `risk.py` and stored per model version; the SRS asked for "documented per-division thresholds" but gave none. Review them with a domain expert.
* The patient model is research-only and likely trained on a rule-generated label (see §3).
* A live feed is not configured; forecasts are stale until newer data is ingested.

## 9. What was and was not tested

Ran (59 pytest tests, all passing, ≈ 50 s) on Python 3.13, pandas 3.0.5, numpy 2.5, scikit-learn 1.9.1, SQLite 3.53:
loading/validation, no-look-ahead features, chronological split, training, artifact save/load, prediction consistency, invalid input,
unavailable divisions, DB init/idempotency, insert/update/retrieve, rollback, constraint rollback, persistence across connections,
origin separation, model registry, risk-change alerts, failed-run-keeps-previous-forecast, partial runs, ingestion rejects,
HTTP source against a local server, frontend-shape and `types.ts` field check, clinical model/leakage/invalid input, a pip editable install, and the full CLI sequence of §6 on a fresh database.

**Not tested (environment limits):** a real PostgreSQL/Neon connection (code path exists; `psycopg` was not installable, only URL
conversion and the missing-driver error are tested), the FastAPI snippet, a real live endpoint (none provided), Windows/PowerShell
(commands are standard but were run on Linux), pandas 2.x / older scikit-learn (declared minimums `pandas>=2.0`, `scikit-learn>=1.3` are
untested).

## 10. Troubleshooting

| Problem | Fix |
|---|---|
| `ModuleNotFoundError: dengueguard_ml` | Activate the venv and run `pip install -e .` inside `ml\`, or set `$env:PYTHONPATH="src"` |
| `No module named 'sklearn'/'pandas'/'openpyxl'` | `pip install -r requirements.txt` in the active venv |
| `PostgreSQL URL given but 'psycopg' is not installed` | `pip install "psycopg[binary]>=3.1"` |
| `Could not connect to the database after 3 attempts` | Check URL/password, Neon project is awake, `?sslmode=require`; test with `python -m dengueguard_ml.cli status` |
| `Database URL is empty` / wrong DB used | Set `DENGUEGUARD_DATABASE_URL` in `ml\.env` or the environment (env vars beat `.env`) |
| `No trained 'forecast' model found … Train one first` | `python -m dengueguard_ml.cli train-forecast` (check `DENGUEGUARD_MODEL_DIR`) |
| `Could not load artifact … retrain` / sklearn warning | Model was trained with another scikit-learn version → retrain |
| `Monthly dataset not found` / `Patient dataset not found` | Pass `--data <path>`; defaults are `ml\data\raw\dengue_monthly_division.xlsx` and `<repo>\data\dataset.csv` |
| `no such table: ml_…` / `relation "ml_…" does not exist` | Run `init-db` against the same database URL |
| `CHECK constraint failed` / `DatabaseError` on import | The data has an unknown division, negative cases or humidity outside 0–1 |
| Run status `partial` | A division has < 12 months or a missing recent month; see `reason` in `ml_forecasts` |
| `failed` run, old forecast still shown | Expected (UC05): read `ml_forecast_runs.message` for the cause |
| `PermissionError` activating venv | `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` |
| Version conflicts with the backend | The package needs only numpy, pandas, scikit-learn, joblib, openpyxl; install it in the backend's venv and loosen pins in `pyproject.toml` rather than upgrading the stack |
