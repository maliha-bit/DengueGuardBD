"""Inference for the division forecast. Importable by the existing backend (no server here).

    from dengueguard_ml.predict import ForecastPredictor
    predictor = ForecastPredictor.load()                 # reads models/forecast/CURRENT
    results = predictor.predict(history_df)              # list[DivisionForecast], one per division

``history_df`` needs columns: division, period (month start), infected and, optionally, deaths,
temperature_c, humidity, pressure_mbar, pollution, density. ``db.repositories.HistoricalRepository
.history_frame()`` returns exactly this.
"""
from __future__ import annotations

import logging
from dataclasses import asdict, dataclass, field
from pathlib import Path

import numpy as np
import pandas as pd

from . import features as F
from . import risk
from .artifacts import load_artifact
from .config import Settings
from .constants import DIVISIONS
from .training import DRIVER_MAIN_FEATURE

log = logging.getLogger(__name__)

REQUIRED_COLUMNS = ("division", "period", "infected")
OPTIONAL_COLUMNS = ("deaths", "temperature_c", "humidity", "pressure_mbar", "pollution", "density")

DRIVER_UNITS = {
    "recent_cases": "cases", "seasonality": "cases", "temperature": "celsius",
    "humidity": "fraction", "pressure": "mbar",
}


class InvalidInputError(ValueError):
    """The history passed to the predictor is structurally unusable."""


@dataclass
class DivisionForecast:
    division: str
    status: str                       # 'ok' | 'unavailable'
    reason: str | None = None
    origin_month: str | None = None   # last observed month (yyyy-mm-01)
    target_month: str | None = None   # month being forecast (yyyy-mm-01)
    predicted_cases: float | None = None
    risk_level: str | None = None     # low | medium | high
    trend: str | None = None          # up | down | stable
    last_observed_cases: float | None = None
    drivers: list[dict] = field(default_factory=list)
    model_version: str | None = None

    def to_dict(self) -> dict:
        return asdict(self)


def _prepare(history: pd.DataFrame) -> pd.DataFrame:
    if not isinstance(history, pd.DataFrame):
        raise InvalidInputError("history must be a pandas DataFrame")
    missing = [c for c in REQUIRED_COLUMNS if c not in history.columns]
    if missing:
        raise InvalidInputError(f"history is missing required columns: {missing}")
    h = history.copy()
    for c in OPTIONAL_COLUMNS:
        if c not in h.columns:
            h[c] = np.nan
    h["division"] = h["division"].astype(str).str.strip().str.lower()
    try:
        h["period"] = pd.to_datetime(h["period"]).dt.to_period("M").dt.to_timestamp()
    except Exception as e:  # noqa: BLE001
        raise InvalidInputError(f"period column is not parseable as dates: {e}") from e
    for c in ("infected", "deaths", "temperature_c", "humidity", "pressure_mbar", "pollution", "density"):
        h[c] = pd.to_numeric(h[c], errors="coerce")
    if h["infected"].isna().any():
        raise InvalidInputError("infected contains non-numeric or missing values")
    if (h["infected"] < 0).any():
        raise InvalidInputError("infected contains negative values")
    if h.duplicated(["division", "period"]).any():
        raise InvalidInputError("history has duplicate division/month rows")
    return h


class ForecastPredictor:
    def __init__(self, payload: dict, metadata: dict):
        self.pipeline = payload["pipeline"]
        self.thresholds: dict = payload["thresholds"]
        self.importance: dict = payload["driver_importance"]
        self.driver_stats: dict = payload["driver_stats"]
        self.feature_columns: list[str] = payload["feature_columns"]
        self.metadata = metadata
        self.version: str = metadata["version"]

    @classmethod
    def load(cls, model_dir: str | Path | None = None, version: str | None = None) -> "ForecastPredictor":
        root = Path(model_dir) if model_dir else Settings.from_env().model_dir
        payload, meta = load_artifact(root, "forecast", version)
        return cls(payload, meta)

    # ------------------------------------------------------------------ driver explanation
    def _drivers(self, row: pd.Series, division: str, top_n: int = 3) -> list[dict]:
        out = []
        for grp, col in DRIVER_MAIN_FEATURE.items():
            share = float(self.importance.get(grp, 0.0))
            value = row.get(col)
            if value is None or pd.isna(value):
                continue
            mean = self.driver_stats["division_mean"][col].get(division)
            std = self.driver_stats["division_std"][col].get(division) or 1.0
            z = 0.0 if mean is None else (float(value) - float(mean)) / float(std if std > 0 else 1.0)
            raises = z * self.driver_stats["corr_sign"][grp] >= 0
            raw_value = float(np.expm1(value)) if col.startswith("cases_") else float(value)
            out.append({
                "factor": grp, "value": round(raw_value, 2), "unit": DRIVER_UNITS[grp],
                "direction": "raises" if raises else "lowers",
                "weight": "strong" if share >= 0.25 else "moderate" if share >= 0.10 else "weak",
                "importance": round(share, 4),
            })
        out.sort(key=lambda d: d["importance"], reverse=True)
        return out[:top_n]

    # ------------------------------------------------------------------ prediction
    def predict(self, history: pd.DataFrame, divisions: tuple[str, ...] = DIVISIONS) -> list[DivisionForecast]:
        """Forecast the month after each division's latest observed month.

        A division with too little data gets ``status='unavailable'`` and a reason; the others are
        still forecast (SRS use case 05, alternative flow 3.a).
        """
        h = _prepare(history)
        results: list[DivisionForecast] = []
        feats = F.inference_frame(h) if len(h) else pd.DataFrame()
        by_div = {r["division"]: r for _, r in feats.iterrows()} if len(feats) else {}
        for d in divisions:
            ok, why = F.history_ok(h, d) if len(h) else (False, "no data")
            if not ok or d not in by_div:
                results.append(DivisionForecast(division=d, status="unavailable",
                                                reason=why or "insufficient history", model_version=self.version))
                continue
            row = by_div[d]
            X = pd.DataFrame([row[self.feature_columns]])
            pred = float(np.clip(np.expm1(self.pipeline.predict(X)[0]), 0, None))
            last = float(row["infected_t"])
            th = self.thresholds.get(d)
            if th is None:
                results.append(DivisionForecast(division=d, status="unavailable",
                                                reason="no risk thresholds for division in this model",
                                                model_version=self.version))
                continue
            results.append(DivisionForecast(
                division=d, status="ok",
                origin_month=row["origin"].strftime("%Y-%m-01"),
                target_month=row["target_period"].strftime("%Y-%m-01"),
                predicted_cases=round(pred, 1),
                risk_level=risk.classify(pred, th),
                trend=risk.trend(pred, last),
                last_observed_cases=last,
                drivers=self._drivers(row, d),
                model_version=self.version,
            ))
        return results

    def predict_division(self, history: pd.DataFrame, division: str) -> DivisionForecast:
        d = str(division).strip().lower()
        if d not in DIVISIONS:
            raise InvalidInputError(f"unknown division '{division}'")
        return self.predict(history, divisions=(d,))[0]
