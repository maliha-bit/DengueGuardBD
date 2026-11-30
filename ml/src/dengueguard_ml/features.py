"""Feature engineering for the one-month-ahead division forecast.

Each row is an *origin month t* (last observed month) for one division. The target is the case
count of month t+1. Every feature uses information available at the end of month t only, so
there is no look-ahead. Fitted statistics (imputation medians, scaling, encodings) live in the
sklearn pipeline built in ``training.py`` and are fitted on training rows only.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from .constants import MIN_HISTORY_MONTHS

SEASONAL_LAG = 11  # origin t -> value at t-11 is the same calendar month as the target t+1

NUMERIC_FEATURES = [
    "cases_lag0", "cases_lag1", "cases_lag2", "cases_roll3", "cases_growth",
    "cases_seasonal", "deaths_lag0",
    "temperature_c", "temperature_delta", "humidity", "pressure_mbar",
    "target_month_sin", "target_month_cos", "pollution", "density",
]
CATEGORICAL_FEATURES = ["division"]
FEATURE_COLUMNS = NUMERIC_FEATURES + CATEGORICAL_FEATURES

# Groups used to explain forecasts ("top drivers") by permutation importance.
FEATURE_GROUPS: dict[str, list[str]] = {
    "recent_cases": ["cases_lag0", "cases_lag1", "cases_lag2", "cases_roll3", "cases_growth", "deaths_lag0"],
    "seasonality": ["cases_seasonal", "target_month_sin", "target_month_cos"],
    "temperature": ["temperature_c", "temperature_delta"],
    "humidity": ["humidity"],
    "pressure": ["pressure_mbar"],
    "pollution_density": ["pollution", "density"],
    "division": ["division"],
}


def _division_frame(g: pd.DataFrame) -> pd.DataFrame:
    g = g.sort_values("period").set_index("period")
    full = pd.date_range(g.index.min(), g.index.max(), freq="MS")
    g = g.reindex(full)  # gaps become NaN rather than being silently skipped
    g.index.name = "origin"
    c = np.log1p(g["infected"].astype(float))
    out = pd.DataFrame(index=g.index)
    out["cases_lag0"] = c
    out["cases_lag1"] = c.shift(1)
    out["cases_lag2"] = c.shift(2)
    out["cases_roll3"] = out[["cases_lag0", "cases_lag1", "cases_lag2"]].mean(axis=1, skipna=False)
    out["cases_growth"] = out["cases_lag0"] - out["cases_lag1"]
    out["cases_seasonal"] = c.shift(SEASONAL_LAG)
    out["deaths_lag0"] = np.log1p(g["deaths"].astype(float))
    t = g["temperature_c"].astype(float)
    out["temperature_c"] = t
    out["temperature_delta"] = t - t.shift(1)
    out["humidity"] = g["humidity"].astype(float)
    out["pressure_mbar"] = g["pressure_mbar"].astype(float)
    target_month = (out.index.month % 12) + 1
    out["target_month_sin"] = np.sin(2 * np.pi * target_month / 12)
    out["target_month_cos"] = np.cos(2 * np.pi * target_month / 12)
    out["pollution"] = g["pollution"].astype(float).ffill().bfill()
    out["density"] = g["density"].astype(float).ffill().bfill()
    out["division"] = g["division"].ffill().bfill() if "division" in g else None
    # raw (count-scale) helpers for baselines and for the target
    out["infected_t"] = g["infected"].astype(float)
    out["infected_seasonal"] = g["infected"].astype(float).shift(SEASONAL_LAG)
    out["target"] = g["infected"].astype(float).shift(-1)
    out["target_period"] = out.index + pd.offsets.MonthBegin(1)
    return out.reset_index()


def build_frame(history: pd.DataFrame) -> pd.DataFrame:
    """Origin-month feature rows for every division. Rows without a complete lag window are dropped.

    ``target`` is NaN for the newest origin month of each division (the one we forecast from).
    """
    parts = []
    for division, g in history.groupby("division"):
        g = g.copy()
        f = _division_frame(g)
        f["division"] = division
        parts.append(f)
    if not parts:
        return pd.DataFrame(columns=["origin", *FEATURE_COLUMNS])
    frame = pd.concat(parts, ignore_index=True)
    needed = ["cases_lag0", "cases_lag1", "cases_lag2", "cases_seasonal"]
    return frame.dropna(subset=needed).reset_index(drop=True)


def training_frame(history: pd.DataFrame) -> pd.DataFrame:
    """Rows with a known target (origin month whose next month is observed)."""
    f = build_frame(history)
    return f.dropna(subset=["target"]).reset_index(drop=True)


def inference_frame(history: pd.DataFrame) -> pd.DataFrame:
    """The latest origin month per division, ready for prediction."""
    f = build_frame(history)
    latest = history.groupby("division")["period"].max()
    keep = f["division"].map(latest) == f["origin"]
    return f[keep].reset_index(drop=True)


def history_ok(history: pd.DataFrame, division: str) -> tuple[bool, str]:
    """Is there enough *contiguous recent* data to forecast this division?"""
    g = history[history["division"] == division].sort_values("period")
    if len(g) < MIN_HISTORY_MONTHS:
        return False, f"only {len(g)} monthly records (need {MIN_HISTORY_MONTHS})"
    last = g["period"].max()
    have = set(g["period"])
    # cases are needed for t, t-1, t-2 and t-11
    needed = [last, last - pd.offsets.MonthBegin(1), last - pd.offsets.MonthBegin(2),
              last - pd.offsets.MonthBegin(SEASONAL_LAG)]
    gone = [d.strftime("%Y-%m") for d in needed if d not in have]
    if gone:
        return False, f"missing monthly case records for {', '.join(gone)}"
    return True, ""
