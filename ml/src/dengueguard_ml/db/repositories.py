"""Data-access functions. Each takes a ``Session`` so the caller decides the transaction boundary.

Four kinds of data are kept apart (SRS / task requirement):
  * historical records imported from CSV/XLSX   -> ml_dengue_monthly.record_origin = 'csv_import'
  * newly received records (live feed / manual) -> record_origin = 'live_ingest' | 'manual'
  * processed data                              -> never stored; features are rebuilt from the raw rows
  * ML predictions                              -> ml_forecast_runs / ml_forecasts / ml_risk_changes
"""
from __future__ import annotations

import hashlib
import json
from datetime import date, datetime, timezone
from typing import Any, Iterable

import pandas as pd

from .connection import Session

ORIGINS = ("csv_import", "live_ingest", "manual")


def utcnow() -> str:
    return datetime.now(timezone.utc).isoformat()


def _iso_date(v: Any) -> str | None:
    if v is None or (isinstance(v, float) and pd.isna(v)):
        return None
    if isinstance(v, (datetime, date, pd.Timestamp)):
        return pd.Timestamp(v).strftime("%Y-%m-%d")
    return str(v)[:10]


def _iso_ts(v: Any) -> str | None:
    if v is None:
        return None
    if isinstance(v, datetime):
        if v.tzinfo is None:
            v = v.replace(tzinfo=timezone.utc)
        return v.astimezone(timezone.utc).isoformat()
    return str(v)


def _none(v: Any) -> Any:
    if v is None:
        return None
    try:
        if pd.isna(v):
            return None
    except (TypeError, ValueError):
        pass
    return v.item() if hasattr(v, "item") else v


# =============================================================================== batches
def start_batch(s: Session, kind: str, source: str, origin: str) -> int:
    return s.insert_returning_id(
        "INSERT INTO ml_ingest_batches (kind, source, record_origin, started_at) VALUES (?, ?, ?, ?)",
        (kind, source, origin, utcnow()),
    )


def finish_batch(s: Session, batch_id: int, *, received: int, inserted: int, updated: int,
                 rejected: int, errors: list[str] | None = None) -> None:
    s.execute(
        "UPDATE ml_ingest_batches SET received=?, inserted=?, updated=?, rejected=?, errors_json=?, finished_at=? WHERE id=?",
        (received, inserted, updated, rejected, json.dumps((errors or [])[:200]), utcnow(), batch_id),
    )


def list_batches(s: Session, limit: int = 20) -> list[dict]:
    return s.query("SELECT * FROM ml_ingest_batches ORDER BY id DESC LIMIT ?", (limit,))


# =============================================================================== monthly history
def upsert_monthly(s: Session, df: pd.DataFrame, *, origin: str, source_ref: str | None = None,
                   provisional: bool = False) -> tuple[int, int]:
    """Insert or update validated monthly rows. Returns (inserted, updated)."""
    if origin not in ORIGINS:
        raise ValueError(f"origin must be one of {ORIGINS}")
    if df.empty:
        return 0, 0
    keys = [(r.division, _iso_date(r.period)) for r in df.itertuples()]
    existing: set[tuple[str, str]] = set()
    for division in {k[0] for k in keys}:
        for r in s.query("SELECT period FROM ml_dengue_monthly WHERE division_id = ?", (division,)):
            existing.add((division, _iso_date(r["period"])))
    now = utcnow()
    ins = upd = 0
    sql = (
        "INSERT INTO ml_dengue_monthly (division_id, period, infected, deaths, temperature_c, humidity, pressure_mbar, "
        "pollution, density, class_label, record_origin, source_ref, is_provisional, ingested_at, updated_at) "
        "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) "
        "ON CONFLICT (division_id, period) DO UPDATE SET infected=excluded.infected, deaths=excluded.deaths, "
        "temperature_c=excluded.temperature_c, humidity=excluded.humidity, pressure_mbar=excluded.pressure_mbar, "
        "pollution=COALESCE(excluded.pollution, ml_dengue_monthly.pollution), "
        "density=COALESCE(excluded.density, ml_dengue_monthly.density), "
        "class_label=excluded.class_label, record_origin=excluded.record_origin, source_ref=excluded.source_ref, "
        "is_provisional=excluded.is_provisional, updated_at=excluded.updated_at"
    )
    rows = []
    for r in df.itertuples():
        k = (r.division, _iso_date(r.period))
        if k in existing:
            upd += 1
        else:
            ins += 1
        deaths = _none(r.deaths)
        rows.append((
            r.division, k[1], int(r.infected), None if deaths is None else int(deaths),
            _none(r.temperature_c), _none(r.humidity), _none(r.pressure_mbar),
            None if _none(r.pollution) is None else int(r.pollution),
            None if _none(r.density) is None else int(r.density),
            _none(r.class_label), origin, source_ref, 1 if provisional else 0, now, now,
        ))
    s.executemany(sql, rows)
    return ins, upd


def history_frame(s: Session, divisions: Iterable[str] | None = None, up_to: str | date | None = None) -> pd.DataFrame:
    """All stored monthly rows as a DataFrame in the layout ``ForecastPredictor.predict`` expects."""
    sql = ("SELECT division_id AS division, period, infected, deaths, temperature_c, humidity, pressure_mbar, "
           "pollution, density, record_origin, is_provisional FROM ml_dengue_monthly")
    where, params = [], []
    if divisions:
        divisions = list(divisions)
        where.append(f"division_id IN ({','.join('?' * len(divisions))})")
        params += divisions
    if up_to:
        where.append("period <= ?")
        params.append(_iso_date(up_to))
    if where:
        sql += " WHERE " + " AND ".join(where)
    sql += " ORDER BY division_id, period"
    rows = s.query(sql, params)
    cols = ["division", "period", "infected", "deaths", "temperature_c", "humidity", "pressure_mbar",
            "pollution", "density", "record_origin", "is_provisional"]
    df = pd.DataFrame(rows, columns=cols)
    if len(df):
        df["period"] = pd.to_datetime(df["period"].map(_iso_date))
        for c in ("infected", "deaths", "temperature_c", "humidity", "pressure_mbar", "pollution", "density"):
            df[c] = pd.to_numeric(df[c], errors="coerce")
    else:
        df["period"] = pd.to_datetime(df["period"])
    return df


def get_monthly(s: Session, division: str, since: str | None = None, limit: int = 500) -> list[dict]:
    sql = "SELECT * FROM ml_dengue_monthly WHERE division_id = ?"
    params: list[Any] = [division]
    if since:
        sql += " AND period >= ?"
        params.append(_iso_date(since))
    sql += " ORDER BY period DESC LIMIT ?"
    params.append(limit)
    out = s.query(sql, params)
    for r in out:
        r["period"] = _iso_date(r["period"])
    return out


def update_monthly_cases(s: Session, division: str, period: str, *, infected: int, deaths: int | None = None) -> bool:
    """Correct the case/death count of one stored month. Returns False if the month does not exist."""
    n = s.execute(
        "UPDATE ml_dengue_monthly SET infected=?, deaths=COALESCE(?, deaths), updated_at=? "
        "WHERE division_id=? AND period=?",
        (int(infected), deaths, utcnow(), division, _iso_date(period)),
    )
    return n > 0


def latest_period(s: Session, division: str | None = None) -> str | None:
    if division:
        r = s.query_one("SELECT MAX(period) AS p FROM ml_dengue_monthly WHERE division_id = ?", (division,))
    else:
        r = s.query_one("SELECT MAX(period) AS p FROM ml_dengue_monthly")
    return _iso_date(r["p"]) if r and r["p"] is not None else None


def count_monthly(s: Session) -> dict[str, int]:
    rows = s.query("SELECT record_origin, COUNT(*) AS n FROM ml_dengue_monthly GROUP BY record_origin")
    return {r["record_origin"]: int(r["n"]) for r in rows}


# =============================================================================== clinical cases
_CLIN_COLS = ["gender", "age", "ns1", "igg", "igm", "area", "area_type", "house_type", "district",
              "fever_duration_days", "body_temperature_c", "platelet_count", "wbc_count", "joint_pain",
              "headache", "retro_orbital_pain", "myalgia", "rash", "outcome"]


def _row_hash(values: list[Any], occurrence: int) -> str:
    return hashlib.sha1((json.dumps(values, default=str) + f"#{occurrence}").encode()).hexdigest()


def insert_clinical(s: Session, df: pd.DataFrame, *, origin: str = "csv_import") -> tuple[int, int]:
    """Insert cleaned patient rows (``_CLIN_COLS``). Rows already present (same content) are skipped.

    Returns (inserted, skipped_existing). Identical rows inside one file get distinct hashes
    (an occurrence counter), so genuine duplicates in the source are preserved, but re-importing the
    same file is idempotent.
    """
    now = utcnow()
    seen: dict[str, int] = {}
    rows = []
    for rec in df[_CLIN_COLS].itertuples(index=False):
        vals = [_none(v) for v in rec]
        base = json.dumps(vals, default=str)
        seen[base] = seen.get(base, 0) + 1
        rows.append((_row_hash(vals, seen[base]), *vals, origin, now))
    before = s.query_one("SELECT COUNT(*) AS n FROM ml_clinical_cases")["n"]
    sql = (f"INSERT INTO ml_clinical_cases (row_hash, {', '.join(_CLIN_COLS)}, record_origin, imported_at) "
           f"VALUES ({','.join('?' * (len(_CLIN_COLS) + 3))}) ON CONFLICT (row_hash) DO NOTHING")
    s.executemany(sql, rows)
    after = s.query_one("SELECT COUNT(*) AS n FROM ml_clinical_cases")["n"]
    inserted = int(after) - int(before)
    return inserted, len(rows) - inserted


def clinical_frame(s: Session) -> pd.DataFrame:
    rows = s.query(f"SELECT {', '.join(_CLIN_COLS)} FROM ml_clinical_cases ORDER BY id")
    return pd.DataFrame(rows, columns=_CLIN_COLS)


def clinical_area_summary(s: Session) -> list[dict]:
    return s.query(
        "SELECT area, COUNT(*) AS n_cases, SUM(outcome) AS n_positive FROM ml_clinical_cases "
        "GROUP BY area ORDER BY n_positive DESC, area"
    )


# =============================================================================== models
def register_model(s: Session, *, version: str, task: str, algorithm: str, trained_at: str,
                   params: dict, metrics: dict, artifact_path: str, activate: bool = True,
                   thresholds: dict | None = None) -> None:
    now = utcnow()
    if activate:
        s.execute("UPDATE ml_model_versions SET is_active = 0 WHERE task = ?", (task,))
    s.execute(
        "INSERT INTO ml_model_versions (version, task, algorithm, trained_at, params_json, metrics_json, "
        "artifact_path, is_active, created_at) VALUES (?,?,?,?,?,?,?,?,?) "
        "ON CONFLICT (version) DO UPDATE SET algorithm=excluded.algorithm, params_json=excluded.params_json, "
        "metrics_json=excluded.metrics_json, artifact_path=excluded.artifact_path, is_active=excluded.is_active",
        (version, task, algorithm, trained_at, json.dumps(params, default=str), json.dumps(metrics, default=str),
         artifact_path, 1 if activate else 0, now),
    )
    for division, th in (thresholds or {}).items():
        s.execute(
            "INSERT INTO ml_risk_thresholds (model_version, division_id, medium_min, high_min) VALUES (?,?,?,?) "
            "ON CONFLICT (model_version, division_id) DO UPDATE SET medium_min=excluded.medium_min, high_min=excluded.high_min",
            (version, division, th["medium_min"], th["high_min"]),
        )


def get_active_model(s: Session, task: str) -> dict | None:
    r = s.query_one("SELECT * FROM ml_model_versions WHERE task = ? AND is_active = 1", (task,))
    if r:
        r["trained_at"] = _iso_ts(r["trained_at"])
        r["params"] = json.loads(r["params_json"] or "{}")
        r["metrics"] = json.loads(r["metrics_json"] or "{}")
    return r


def list_models(s: Session, task: str | None = None) -> list[dict]:
    if task:
        return s.query("SELECT version, task, algorithm, trained_at, is_active FROM ml_model_versions WHERE task=? ORDER BY trained_at DESC", (task,))
    return s.query("SELECT version, task, algorithm, trained_at, is_active FROM ml_model_versions ORDER BY trained_at DESC")


# =============================================================================== forecasts
def create_run(s: Session, *, model_version: str | None, trigger: str, triggered_by: str | None) -> int:
    return s.insert_returning_id(
        "INSERT INTO ml_forecast_runs (model_version, trigger, triggered_by, status, started_at) VALUES (?,?,?,?,?)",
        (model_version, trigger, triggered_by, "running", utcnow()),
    )


def finish_run(s: Session, run_id: int, *, status: str, n_ok: int, n_unavailable: int,
               data_through: str | None, message: str | None) -> None:
    s.execute(
        "UPDATE ml_forecast_runs SET status=?, finished_at=?, n_ok=?, n_unavailable=?, data_through=?, message=? WHERE id=?",
        (status, utcnow(), n_ok, n_unavailable, data_through, message, run_id),
    )


def store_forecasts(s: Session, run_id: int, forecasts: list[dict]) -> None:
    now = utcnow()
    s.executemany(
        "INSERT INTO ml_forecasts (run_id, division_id, status, reason, origin_month, target_month, predicted_cases, "
        "risk_level, trend, last_observed_cases, drivers_json, model_version, generated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
        [(run_id, f["division"], f["status"], f.get("reason"), f.get("origin_month"), f.get("target_month"),
          f.get("predicted_cases"), f.get("risk_level"), f.get("trend"), f.get("last_observed_cases"),
          json.dumps(f.get("drivers") or []), f.get("model_version"), now) for f in forecasts],
    )


def _hydrate_forecast(r: dict) -> dict:
    r["drivers"] = json.loads(r.pop("drivers_json") or "[]")
    for k in ("origin_month", "target_month"):
        r[k] = _iso_date(r[k])
    r["generated_at"] = _iso_ts(r["generated_at"])
    return r


def get_run(s: Session, run_id: int) -> dict | None:
    run = s.query_one("SELECT * FROM ml_forecast_runs WHERE id = ?", (run_id,))
    if not run:
        return None
    for k in ("started_at", "finished_at"):
        run[k] = _iso_ts(run[k])
    run["data_through"] = _iso_date(run["data_through"])
    rows = s.query("SELECT * FROM ml_forecasts WHERE run_id = ? ORDER BY division_id", (run_id,))
    run["forecasts"] = [_hydrate_forecast(r) for r in rows]
    return run


def latest_run_id(s: Session, statuses: tuple[str, ...] = ("succeeded", "partial")) -> int | None:
    r = s.query_one(
        f"SELECT id FROM ml_forecast_runs WHERE status IN ({','.join('?' * len(statuses))}) ORDER BY id DESC LIMIT 1",
        statuses)
    return int(r["id"]) if r else None


def forecast_history(s: Session, division: str, limit: int = 30) -> list[dict]:
    rows = s.query(
        "SELECT * FROM ml_forecasts WHERE division_id = ? AND status = 'ok' ORDER BY run_id DESC LIMIT ?",
        (division, limit))
    return [_hydrate_forecast(r) for r in rows]


def previous_levels(s: Session, before_run_id: int) -> tuple[int | None, dict[str, str]]:
    """Risk level per division from the most recent successful run before ``before_run_id``."""
    prev = s.query_one(
        "SELECT id FROM ml_forecast_runs WHERE id < ? AND status IN ('succeeded','partial') ORDER BY id DESC LIMIT 1",
        (before_run_id,))
    if not prev:
        return None, {}
    rows = s.query("SELECT division_id, risk_level FROM ml_forecasts WHERE run_id = ? AND status='ok'", (prev["id"],))
    return int(prev["id"]), {r["division_id"]: r["risk_level"] for r in rows}


def store_risk_changes(s: Session, run_id: int, previous_run_id: int | None, changes: list[dict]) -> None:
    now = utcnow()
    s.executemany(
        "INSERT INTO ml_risk_changes (run_id, previous_run_id, division_id, previous_level, new_level, detected_at) VALUES (?,?,?,?,?,?)",
        [(run_id, previous_run_id, c["division"], c["previous_level"], c["new_level"], now) for c in changes])


def pending_risk_changes(s: Session) -> list[dict]:
    rows = s.query("SELECT * FROM ml_risk_changes WHERE alert_dispatched = 0 ORDER BY id")
    for r in rows:
        r["detected_at"] = _iso_ts(r["detected_at"])
    return rows


def mark_risk_changes_dispatched(s: Session, ids: list[int]) -> None:
    if ids:
        s.execute(f"UPDATE ml_risk_changes SET alert_dispatched = 1 WHERE id IN ({','.join('?' * len(ids))})", ids)
