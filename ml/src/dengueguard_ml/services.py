"""High-level service the existing FastAPI backend calls. ML <-> database glue lives here.

    from dengueguard_ml.services import DengueMLService
    svc = DengueMLService.from_env()           # Settings + Database + latest model (loaded lazily)
    svc.init_db()
    svc.import_monthly_file("ml/data/raw/dengue_monthly_division.xlsx")
    result = svc.run_forecast(trigger="manual", triggered_by="admin-123")
    svc.latest_forecast()                      # dict, ready to serialise
    svc.latest_forecast_frontend()             # shaped like the frontend ForecastRun type
"""
from __future__ import annotations

import calendar
import logging
from dataclasses import dataclass
from pathlib import Path

import pandas as pd

from . import clinical as clin
from .config import Settings
from .db import repositories as repo
from .db.connection import Database
from .db.migrate import migrate
from .ingestion import HttpJsonSource, LiveDataSource, normalize_records
from .loading import load_monthly_dataset
from .predict import ForecastPredictor

log = logging.getLogger(__name__)


@dataclass
class ImportResult:
    received: int
    inserted: int
    updated: int
    rejected: int
    errors: list


@dataclass
class RunResult:
    run_id: int
    status: str            # succeeded | partial | failed
    model_version: str | None
    n_ok: int
    n_unavailable: int
    risk_changes: list[dict]
    message: str


class DengueMLService:
    def __init__(self, db: Database, settings: Settings | None = None, predictor: ForecastPredictor | None = None):
        self.db = db
        self.settings = settings or Settings.from_env()
        self._predictor = predictor

    @classmethod
    def from_env(cls) -> "DengueMLService":
        st = Settings.from_env()
        return cls(Database(st.database_url), st)

    # ---------------------------------------------------------------- setup
    def init_db(self) -> list[str]:
        """Create / upgrade the ml_* tables. Safe to call repeatedly."""
        return migrate(self.db)

    @property
    def predictor(self) -> ForecastPredictor:
        if self._predictor is None:
            self._predictor = ForecastPredictor.load(self.settings.model_dir)
        return self._predictor

    # ---------------------------------------------------------------- historical + new data
    def import_monthly_file(self, path: str | Path) -> ImportResult:
        """One-off import of the historical monthly dataset (xlsx/csv) -> record_origin='csv_import'."""
        df = load_monthly_dataset(path)  # validates, raises DataValidationError on bad data
        with self.db.transaction() as s:
            b = repo.start_batch(s, "monthly", str(path), "csv_import")
            ins, upd = repo.upsert_monthly(s, df, origin="csv_import", source_ref=Path(path).name)
            repo.finish_batch(s, b, received=len(df), inserted=ins, updated=upd, rejected=0)
        return ImportResult(len(df), ins, upd, 0, [])

    def ingest_records(self, records: list[dict], source: str = "manual", *, origin: str = "live_ingest",
                       provisional: bool = True) -> ImportResult:
        """Insert/update newly received monthly records. Invalid records are rejected individually."""
        df, rejected = normalize_records(records)
        with self.db.transaction() as s:
            b = repo.start_batch(s, "monthly", source, origin)
            ins, upd = repo.upsert_monthly(s, df, origin=origin, source_ref=source, provisional=provisional)
            errs = [f"#{r['index']}: {'; '.join(r['errors'])}" for r in rejected]
            repo.finish_batch(s, b, received=len(records), inserted=ins, updated=upd, rejected=len(rejected), errors=errs)
        return ImportResult(len(records), ins, upd, len(rejected), errs)

    def pull_live(self, source: LiveDataSource | None = None) -> ImportResult:
        """Fetch new records from a live source (default: HttpJsonSource from env) and ingest them."""
        src = source or HttpJsonSource.from_settings(self.settings)
        with self.db.transaction() as s:
            last = repo.latest_period(s)
        records = src.fetch(since=last)
        return self.ingest_records(records, source=getattr(src, "name", "live"), origin="live_ingest")

    def import_clinical_file(self, path: str | Path) -> ImportResult:
        df = clin.load_clinical_dataset(path)
        with self.db.transaction() as s:
            b = repo.start_batch(s, "clinical", str(path), "csv_import")
            ins, skipped = repo.insert_clinical(s, df, origin="csv_import")
            repo.finish_batch(s, b, received=len(df), inserted=ins, updated=0, rejected=0)
        return ImportResult(len(df), ins, 0, 0, [f"{skipped} rows already present"] if skipped else [])

    # ---------------------------------------------------------------- forecasting
    def run_forecast(self, trigger: str = "manual", triggered_by: str | None = None) -> RunResult:
        """SRS use case 05: forecast all 8 divisions, store with run time + model version, detect risk changes.

        If anything fails the run is recorded as 'failed' and the previous forecast stays the latest
        one (``latest_forecast`` only returns succeeded/partial runs).
        """
        with self.db.transaction() as s:
            run_id = repo.create_run(s, model_version=None, trigger=trigger, triggered_by=triggered_by)
        try:
            predictor = self.predictor
            with self.db.transaction() as s:
                history = repo.history_frame(s)
            results = predictor.predict(history)
        except Exception as e:  # noqa: BLE001 - any failure must be recorded and the old forecast kept
            msg = f"Forecast run failed; showing last forecast. ({type(e).__name__}: {e})"
            log.exception("forecast run %s failed", run_id)
            with self.db.transaction() as s:
                repo.finish_run(s, run_id, status="failed", n_ok=0, n_unavailable=0, data_through=None, message=msg)
            return RunResult(run_id, "failed", None, 0, 0, [], msg)

        rows = [r.to_dict() for r in results]
        n_ok = sum(r["status"] == "ok" for r in rows)
        n_un = len(rows) - n_ok
        status = "succeeded" if n_un == 0 else ("partial" if n_ok else "failed")
        with self.db.transaction() as s:  # one atomic write: forecasts + run status + changes + model registry
            self._ensure_model_registered(s, predictor)
            s.execute("UPDATE ml_forecast_runs SET model_version = ? WHERE id = ?", (predictor.version, run_id))
            repo.store_forecasts(s, run_id, rows)
            changes: list[dict] = []
            if status != "failed":
                prev_id, prev = repo.previous_levels(s, run_id)
                for r in rows:
                    p = prev.get(r["division"])
                    if r["status"] == "ok" and p and p != r["risk_level"]:
                        changes.append({"division": r["division"], "previous_level": p, "new_level": r["risk_level"]})
                repo.store_risk_changes(s, run_id, prev_id, changes)
            message = (f"Forecast updated for {n_ok} divisions." if status == "succeeded"
                       else f"{n_un} division(s) unavailable: " + "; ".join(
                           f"{r['division']} ({r['reason']})" for r in rows if r["status"] != "ok"))
            repo.finish_run(s, run_id, status=status, n_ok=n_ok, n_unavailable=n_un,
                            data_through=repo.latest_period(s), message=message)
        return RunResult(run_id, status, predictor.version, n_ok, n_un, changes, message)

    def _ensure_model_registered(self, s, predictor: ForecastPredictor) -> None:
        active = repo.get_active_model(s, "division_case_forecast_1_month")
        if active and active["version"] == predictor.version:
            return
        m = predictor.metadata
        repo.register_model(
            s, version=predictor.version, task=m.get("task", "division_case_forecast_1_month"),
            algorithm=m.get("algorithm", "unknown"), trained_at=m.get("trained_at", repo.utcnow()),
            params=m.get("params", {}), metrics=m.get("metrics_test_2024", {}),
            artifact_path=str(self.settings.model_dir / "forecast" / predictor.version),
            thresholds=predictor.thresholds, activate=True)

    # ---------------------------------------------------------------- retrieval
    def latest_forecast(self) -> dict | None:
        """Latest succeeded/partial run with its per-division forecasts, or None if none exists."""
        with self.db.transaction() as s:
            rid = repo.latest_run_id(s)
            return repo.get_run(s, rid) if rid else None

    def forecast_history(self, division: str, limit: int = 30) -> list[dict]:
        with self.db.transaction() as s:
            return repo.forecast_history(s, division, limit)

    def division_history(self, division: str, since: str | None = None, limit: int = 500) -> list[dict]:
        with self.db.transaction() as s:
            return repo.get_monthly(s, division, since, limit)

    def pending_risk_changes(self) -> list[dict]:
        with self.db.transaction() as s:
            return repo.pending_risk_changes(s)

    def mark_alerts_dispatched(self, change_ids: list[int]) -> None:
        with self.db.transaction() as s:
            repo.mark_risk_changes_dispatched(s, change_ids)

    def latest_forecast_frontend(self) -> dict | None:
        """Shape the latest run like the frontend's ``ForecastRun`` (src/api/types.ts).

        The model is MONTHLY. The frontend expects 7 daily rows, so each division's monthly forecast
        is spread evenly over the first 7 days of the forecast month (predictedCases = monthly /
        days-in-month). These rows are flagged ``derivedFromMonthly: true`` so the UI can say so.
        This is a presentation adapter, not a daily forecast.
        """
        run = self.latest_forecast()
        if not run:
            return None
        ok = [f for f in run["forecasts"] if f["status"] == "ok"]
        if not ok:
            return None
        target = pd.Timestamp(ok[0]["target_month"])
        days = [(target + pd.Timedelta(days=i)).strftime("%Y-%m-%d") for i in range(7)]
        dim = calendar.monthrange(target.year, target.month)[1]
        forecasts = []
        for f in ok:
            for d in days:
                forecasts.append({
                    "forecastId": f"{run['id']}-{f['division_id']}-{d}", "divisionId": f["division_id"],
                    "targetDate": d, "predictedCases": round(f["predicted_cases"] / dim, 2),
                    "riskLevel": f["risk_level"], "generatedAt": f["generated_at"],
                    "trend": f["trend"], "derivedFromMonthly": True,
                    "monthlyPredictedCases": f["predicted_cases"], "modelVersion": f["model_version"],
                })
        return {"generatedAt": ok[0]["generated_at"], "days": days, "forecasts": forecasts,
                "unavailableDivisions": [f["division_id"] for f in run["forecasts"] if f["status"] != "ok"],
                "granularity": "monthly", "dataThrough": run["data_through"]}
