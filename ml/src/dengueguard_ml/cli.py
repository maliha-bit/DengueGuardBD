"""Command line entry point:  python -m dengueguard_ml.cli <command> [options]

Commands
  init-db            create/upgrade ml_* tables
  import-monthly     import the historical monthly xlsx/csv into the database
  import-clinical    import the patient-level csv into the database
  train-forecast     train + evaluate the forecast model, save artifacts and reports (+ register in DB)
  train-clinical     train + evaluate the research patient model
  forecast           run a forecast now (reads DB, stores predictions)
  latest             print the latest stored forecast as JSON
  ingest-live        pull new monthly records from the configured live endpoint
  status             row counts, active model, last runs
"""
from __future__ import annotations

import argparse
import json
import logging
import sys
from pathlib import Path

from . import artifacts, clinical as clin, reporting
from .config import ML_ROOT, Settings
from .db import repositories as repo
from .loading import load_monthly_dataset
from .services import DengueMLService
from .training import train_forecast_model

DEFAULT_MONTHLY = ML_ROOT / "data" / "raw" / "dengue_monthly_division.xlsx"
DEFAULT_CLINICAL = ML_ROOT.parent / "data" / "dataset.csv"   # existing repo copy of dataset2.csv


def _print(obj) -> None:
    print(json.dumps(obj, indent=2, default=str))


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="dengueguard_ml", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("-v", "--verbose", action="store_true")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("init-db")
    p = sub.add_parser("import-monthly"); p.add_argument("--data", default=str(DEFAULT_MONTHLY))
    p = sub.add_parser("import-clinical"); p.add_argument("--data", default=str(DEFAULT_CLINICAL))
    p = sub.add_parser("train-forecast")
    p.add_argument("--data", default=str(DEFAULT_MONTHLY))
    p.add_argument("--from-db", action="store_true", help="train on rows stored in the database instead of the file")
    p.add_argument("--no-register", action="store_true", help="do not write the model to the database registry")
    p = sub.add_parser("train-clinical")
    p.add_argument("--data", default=str(DEFAULT_CLINICAL))
    p.add_argument("--from-db", action="store_true")
    p = sub.add_parser("forecast"); p.add_argument("--by", default="cli")
    sub.add_parser("latest")
    sub.add_parser("ingest-live")
    sub.add_parser("status")
    a = ap.parse_args(argv)
    logging.basicConfig(level=logging.INFO if a.verbose else logging.WARNING, format="%(levelname)s %(name)s: %(message)s")

    st = Settings.from_env()
    svc = DengueMLService.from_env()
    try:
        if a.cmd == "init-db":
            _print({"applied_migrations": svc.init_db(), "database": st.database_url.split("@")[-1]})
        elif a.cmd == "import-monthly":
            svc.init_db(); _print(svc.import_monthly_file(a.data).__dict__)
        elif a.cmd == "import-clinical":
            svc.init_db(); _print(svc.import_clinical_file(a.data).__dict__)
        elif a.cmd == "train-forecast":
            if a.from_db:
                with svc.db.transaction() as s:
                    history = repo.history_frame(s)
            else:
                history = load_monthly_dataset(a.data)
            res = train_forecast_model(history, st.seed)
            d = artifacts.save_artifact(st.model_dir, "forecast", res.version, res.payload, res.metadata)
            md = reporting.forecast_markdown(res.report, {**res.metadata, "version": res.version})
            j, m = reporting.write_reports(st.report_dir, "forecast_evaluation", res.report, md)
            if not a.no_register:
                svc.init_db()
                with svc.db.transaction() as s:
                    repo.register_model(s, version=res.version, task=res.metadata["task"], algorithm=res.metadata["algorithm"],
                                        trained_at=res.metadata["trained_at"], params=res.metadata["params"],
                                        metrics=res.metadata["metrics_test_2024"], artifact_path=str(d),
                                        thresholds=res.payload["thresholds"], activate=True)
            t = res.report["test_2024"]
            _print({"version": res.version, "algorithm": res.metadata["algorithm"], "artifact_dir": str(d),
                    "report": [str(j), str(m)], "test_2024_overall": t["overall"],
                    "high_risk_recall": t["risk_class"][res.metadata["algorithm"]]["high_risk_recall"],
                    "beats_baselines": t["beats_baselines"]})
        elif a.cmd == "train-clinical":
            if a.from_db:
                with svc.db.transaction() as s:
                    df = clin.clean_clinical(_db_clinical_to_raw(repo.clinical_frame(s)))
            else:
                df = clin.load_clinical_dataset(a.data)
            res = clin.train_clinical_model(df, st.seed)
            d = artifacts.save_artifact(st.model_dir, "clinical", res.version, res.payload, res.metadata)
            md = reporting.clinical_markdown(res.report, {**res.metadata, "version": res.version})
            j, m = reporting.write_reports(st.report_dir, "clinical_evaluation", res.report, md)
            _print({"version": res.version, "chosen": res.report["chosen"], "test_metrics": res.report["test_metrics"],
                    "artifact_dir": str(d), "report": [str(j), str(m)]})
        elif a.cmd == "forecast":
            r = svc.run_forecast(trigger="manual", triggered_by=a.by)
            _print(r.__dict__)
            return 0 if r.status != "failed" else 2
        elif a.cmd == "latest":
            _print(svc.latest_forecast())
        elif a.cmd == "ingest-live":
            svc.init_db(); _print(svc.pull_live().__dict__)
        elif a.cmd == "status":
            with svc.db.transaction() as s:
                _print({"monthly_rows_by_origin": repo.count_monthly(s), "latest_period": repo.latest_period(s),
                        "clinical_rows": s.query_one("SELECT COUNT(*) AS n FROM ml_clinical_cases")["n"],
                        "active_forecast_model": (repo.get_active_model(s, "division_case_forecast_1_month") or {}).get("version"),
                        "recent_batches": repo.list_batches(s, 5)})
        return 0
    except Exception as e:  # noqa: BLE001
        print(f"ERROR: {type(e).__name__}: {e}", file=sys.stderr)
        return 1


def _db_clinical_to_raw(df):
    inv = {v: k for k, v in clin.RENAME.items()}
    return df.rename(columns=inv)


if __name__ == "__main__":
    raise SystemExit(main())
