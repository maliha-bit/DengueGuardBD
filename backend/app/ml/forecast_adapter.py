"""Adapter between the teammate's `dengueguard_ml` package and our own forecast tables.

Calls `ForecastPredictor` for inference only: no psycopg, no `ml_*` tables. History comes
straight from the raw monthly xlsx that ships in `ml/data/raw/`, loaded with the package's own
`load_monthly_dataset`. Her predictor forecasts one calendar month ahead per division (SRS
monthly data limitation, documented in `ml/README.md`); we spread that single prediction across
the 7 `target_date` rows our `forecasts` table expects, one run producing up to 56 rows (8
divisions x 7 days). A division with insufficient history comes back `status="unavailable"` and
is skipped rather than failing the whole run (SRS UC05 alt flow 3.a).
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta

from dengueguard_ml.config import ML_ROOT
from dengueguard_ml.loading import load_monthly_dataset
from dengueguard_ml.predict import DivisionForecast, ForecastPredictor
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.enums import ForecastJobStatus, RiskLevel, TrendDirection
from app.models.forecast import Forecast, ForecastRun
from app.models.user import User

HISTORY_PATH = ML_ROOT / "data" / "raw" / "dengue_monthly_division.xlsx"
FORECAST_SPAN_DAYS = 7

# Our drivers vocabulary only has temperature/humidity; her predictor also surfaces
# recent_cases/seasonality/pressure, which we drop for now rather than invent a new field.
_DRIVER_FACTORS = {"temperature", "humidity"}
_TREND_MAP = {"up": TrendDirection.up, "down": TrendDirection.down, "stable": TrendDirection.flat}


class ForecastAdapterError(RuntimeError):
    """History could not be loaded or the model could not be run."""


def load_history():
    """Load the historical monthly dataset her predictor expects (division/period/infected/...)."""
    try:
        return load_monthly_dataset(HISTORY_PATH)
    except Exception as e:  # noqa: BLE001 - surfaced as one adapter error, see run_forecast
        raise ForecastAdapterError(f"could not load forecast history: {e}") from e


def get_predictor() -> ForecastPredictor:
    try:
        return ForecastPredictor.load()
    except Exception as e:  # noqa: BLE001
        raise ForecastAdapterError(f"could not load forecast model: {e}") from e


def map_trend(trend: str | None) -> TrendDirection:
    if trend not in _TREND_MAP:
        raise ForecastAdapterError(f"unknown trend value from model: {trend!r}")
    return _TREND_MAP[trend]


def map_drivers(drivers: list[dict]) -> dict:
    """Keep only the factors in our vocabulary (temperature, humidity); drop the rest."""
    out: dict[str, dict] = {}
    for d in drivers:
        factor = d.get("factor")
        if factor not in _DRIVER_FACTORS:
            continue
        out[factor] = {
            "value": d.get("value"),
            "unit": d.get("unit"),
            "direction": d.get("direction"),
            "weight": d.get("weight"),
        }
    return out


def build_forecast_rows(
    result: DivisionForecast,
    forecast_run_id: str,
    start_date: date,
    generated_at: datetime,
) -> list[Forecast]:
    """Spread one division's monthly prediction over `FORECAST_SPAN_DAYS` target_date rows."""
    predicted_cases = round(result.predicted_cases)
    risk_level = RiskLevel(result.risk_level)
    trend = map_trend(result.trend)
    drivers = map_drivers(result.drivers)
    return [
        Forecast(
            forecast_run_id=forecast_run_id,
            division_id=result.division,
            target_date=start_date + timedelta(days=offset),
            predicted_cases=predicted_cases,
            risk_level=risk_level,
            trend=trend,
            drivers=drivers,
            model_version=result.model_version,
            generated_at=generated_at,
        )
        for offset in range(FORECAST_SPAN_DAYS)
    ]


@dataclass
class ForecastRunOutcome:
    run: ForecastRun
    forecasts: list[Forecast]
    ok_divisions: list[str]
    unavailable: list[tuple[str, str]]  # (division, reason)


def build_forecast_run(
    results: list[DivisionForecast],
    forecast_run_id: str,
    start_date: date,
    generated_at: datetime,
) -> tuple[list[Forecast], list[str], list[tuple[str, str]]]:
    """Pure mapping step (no DB, no model call) so it is easy to unit test on its own."""
    forecasts: list[Forecast] = []
    ok_divisions: list[str] = []
    unavailable: list[tuple[str, str]] = []
    for result in results:
        if result.status != "ok":
            unavailable.append((result.division, result.reason or "unavailable"))
            continue
        forecasts.extend(build_forecast_rows(result, forecast_run_id, start_date, generated_at))
        ok_divisions.append(result.division)
    return forecasts, ok_divisions, unavailable


async def run_forecast(db: AsyncSession, triggered_by: User) -> ForecastRunOutcome:
    """Run one forecast cycle and persist it. Never raises: a failure is recorded as a
    `failed` ForecastRun row (so the last good forecast stays visible) and reported back
    to the caller via the returned outcome, not via an exception."""
    started_at = datetime.now(UTC)
    run = ForecastRun(
        status=ForecastJobStatus.running, progress=0.0, triggered_by=triggered_by.id,
        started_at=started_at,
    )
    db.add(run)
    await db.flush()

    try:
        history = load_history()
        predictor = get_predictor()
        results = predictor.predict(history)
        # Release the model and its history as soon as inference is done -- on the 512 MB
        # Render free tier, nothing past this point needs either in memory.
        del predictor
        del history
        generated_at = datetime.now(UTC)
        forecasts, ok_divisions, unavailable = build_forecast_run(
            results, run.id, generated_at.date(), generated_at
        )
        db.add_all(forecasts)
        run.status = ForecastJobStatus.succeeded
        run.progress = 1.0
    except Exception:
        run.status = ForecastJobStatus.failed
        forecasts, ok_divisions, unavailable = [], [], []
    run.finished_at = datetime.now(UTC)
    await db.flush()
    return ForecastRunOutcome(run, forecasts, ok_divisions, unavailable)
