"""Loading, cleaning and validation of the monthly division dataset (dataset.xlsx).

Quirks found in the supplied file (all handled here, nothing is invented):
  * Division and Year are only filled on the first row of each 12-month block -> forward-fill.
  * Column ``Pressure `` has a trailing space; division names have trailing spaces ("Dhaka ").
  * temperature is text ("28 °C", "28°C", "29 °C ") and Pressure is text ("1017 mbar").
  * Humidity is a 0-1 fraction.
"""
from __future__ import annotations

import logging
import re
from dataclasses import dataclass, field
from pathlib import Path

import pandas as pd

from .constants import DIVISIONS, LEVEL_ORDINAL, MONTHS

log = logging.getLogger(__name__)

_NUM = re.compile(r"-?\d+(?:\.\d+)?")

MONTHLY_COLUMNS = [
    "division", "year", "month", "period", "infected", "deaths", "temperature_c", "humidity",
    "pressure_mbar", "pollution", "density", "class_label",
]


class DataValidationError(ValueError):
    """Raised when records cannot be used (bad division, negative counts, duplicates...)."""


@dataclass
class ValidationReport:
    n_rows: int = 0
    issues: list[str] = field(default_factory=list)
    info: dict = field(default_factory=dict)

    @property
    def ok(self) -> bool:
        return not self.issues


def _num(value) -> float | None:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    m = _NUM.search(str(value))
    return float(m.group()) if m else None


def _norm_division(value) -> str | None:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return None
    return str(value).strip().lower() or None


def clean_monthly(raw: pd.DataFrame) -> pd.DataFrame:
    """Normalise a raw monthly frame (xlsx/csv layout) into ``MONTHLY_COLUMNS``."""
    df = raw.copy()
    df.columns = [str(c).strip().lower() for c in df.columns]
    rename = {"infected": "infected", "death": "deaths", "temperature": "temperature_c",
              "pressure": "pressure_mbar", "class": "class_label"}
    df = df.rename(columns=rename)
    missing = {"division", "year", "month", "infected"} - set(df.columns)
    if missing:
        raise DataValidationError(f"Missing required columns: {sorted(missing)}")
    df["division"] = df["division"].map(_norm_division).ffill()
    df["year"] = pd.to_numeric(df["year"], errors="coerce").ffill()
    df["month"] = df["month"].map(lambda m: MONTHS.get(str(m).strip().lower()) if not isinstance(m, (int, float)) else int(m))
    for col in ("infected", "deaths", "temperature_c", "pressure_mbar"):
        if col in df.columns:
            df[col] = df[col].map(_num)
    df["humidity"] = pd.to_numeric(df.get("humidity"), errors="coerce")
    for col in ("pollution", "density"):
        df[col] = df[col].map(lambda v: LEVEL_ORDINAL.get(str(v).strip().lower()) if pd.notna(v) else None) if col in df.columns else None
    df["class_label"] = df["class_label"].map(lambda v: str(v).strip() if pd.notna(v) else None) if "class_label" in df.columns else None
    if "deaths" not in df.columns:
        df["deaths"] = 0.0
    df = df.dropna(subset=["division", "year", "month", "infected"]).copy()
    df["year"] = df["year"].astype(int)
    df["month"] = df["month"].astype(int)
    df["period"] = pd.to_datetime(dict(year=df["year"], month=df["month"], day=1))
    for col in MONTHLY_COLUMNS:
        if col not in df.columns:
            df[col] = None
    return df[MONTHLY_COLUMNS].sort_values(["division", "period"]).reset_index(drop=True)


def validate_monthly(df: pd.DataFrame, *, require_complete_grid: bool = False) -> ValidationReport:
    """Check a cleaned monthly frame. Returns a report; use ``raise_if_invalid`` to enforce."""
    rep = ValidationReport(n_rows=len(df))
    unknown = sorted(set(df["division"]) - set(DIVISIONS))
    if unknown:
        rep.issues.append(f"unknown divisions: {unknown}")
    if df.duplicated(["division", "period"]).any():
        rep.issues.append(f"{int(df.duplicated(['division', 'period']).sum())} duplicate division/month rows")
    if (df["infected"] < 0).any():
        rep.issues.append("negative infected counts")
    if (df["infected"] % 1 != 0).any():
        rep.issues.append("non-integer infected counts")
    if df["deaths"].notna().any():
        if (df["deaths"] < 0).any():
            rep.issues.append("negative deaths")
        if (df["deaths"] > df["infected"]).any():
            rep.issues.append("deaths greater than infected")
    h = df["humidity"].dropna()
    if ((h < 0) | (h > 1)).any():
        rep.issues.append("humidity outside 0-1")
    t = df["temperature_c"].dropna()
    if ((t < -5) | (t > 50)).any():
        rep.issues.append("temperature outside -5..50 C")
    if require_complete_grid:
        for d, g in df.groupby("division"):
            full = pd.date_range(g["period"].min(), g["period"].max(), freq="MS")
            if len(full) != g["period"].nunique():
                rep.issues.append(f"{d}: gaps in monthly series")
    rep.info = {
        "rows": len(df),
        "divisions": sorted(df["division"].unique().tolist()),
        "period_min": str(df["period"].min().date()) if len(df) else None,
        "period_max": str(df["period"].max().date()) if len(df) else None,
        "missing_cells": {c: int(v) for c, v in df.isna().sum().items() if v},
        "zero_case_months": int((df["infected"] == 0).sum()),
    }
    return rep


def raise_if_invalid(rep: ValidationReport) -> None:
    if not rep.ok:
        raise DataValidationError("; ".join(rep.issues))


def load_monthly_dataset(path: str | Path, *, validate: bool = True) -> pd.DataFrame:
    """Load dataset.xlsx / .csv, clean it, validate it, return ``MONTHLY_COLUMNS``."""
    p = Path(path)
    if not p.is_file():
        raise FileNotFoundError(
            f"Monthly dataset not found: {p}. Pass --data or put the file at ml/data/raw/."
        )
    raw = pd.read_excel(p) if p.suffix.lower() in {".xlsx", ".xls"} else pd.read_csv(p)
    df = clean_monthly(raw)
    if validate:
        raise_if_invalid(validate_monthly(df, require_complete_grid=True))
    log.info("Loaded %d monthly rows from %s", len(df), p)
    return df
