"""Risk classes, per-division thresholds and trend arrows.

SRS: "Forecast counts are converted to low, medium or high risk using documented per-division
thresholds". The supplied dataset has its own ``Class`` column (Very Low/Low/Medium/High) but its
cut-offs are not consistent with the case counts, so it is *not* used as a label. Thresholds are
instead percentiles of each division's own monthly cases, computed on training data only:

    low    : cases <  P_MEDIUM of the division's training months
    medium : P_MEDIUM <= cases < P_HIGH
    high   : cases >= P_HIGH
"""
from __future__ import annotations

import numpy as np
import pandas as pd

P_MEDIUM = 0.50
P_HIGH = 0.80
TREND_RATIO = 0.15      # +-15 % vs last observed month
TREND_MIN_ABS = 3.0     # ignore changes smaller than 3 cases


def fit_thresholds(history: pd.DataFrame, p_medium: float = P_MEDIUM, p_high: float = P_HIGH) -> dict[str, dict[str, float]]:
    out: dict[str, dict[str, float]] = {}
    for division, g in history.groupby("division"):
        vals = g["infected"].astype(float).to_numpy()
        med = float(np.quantile(vals, p_medium))
        high = float(np.quantile(vals, p_high))
        if high <= med:  # degenerate series (e.g. many zeros): keep classes ordered
            high = med + 1.0
        out[str(division)] = {"medium_min": med, "high_min": high}
    return out


def classify(cases: float, th: dict[str, float]) -> str:
    if cases >= th["high_min"]:
        return "high"
    if cases >= th["medium_min"]:
        return "medium"
    return "low"


def classify_many(divisions, cases, thresholds: dict[str, dict[str, float]]) -> list[str]:
    return [classify(float(c), thresholds[d]) for d, c in zip(divisions, cases)]


def trend(predicted: float, last_observed: float) -> str:
    """'up' | 'down' | 'stable' versus the last observed month."""
    diff = predicted - last_observed
    if abs(diff) < TREND_MIN_ABS:
        return "stable"
    base = max(last_observed, 1.0)
    if diff / base > TREND_RATIO:
        return "up"
    if diff / base < -TREND_RATIO:
        return "down"
    return "stable"
