"""Ingestion of NEW monthly records (as opposed to the one-off historical CSV/XLSX import).

No live data endpoint was supplied with the project, so this module defines the interface and one
generic implementation:

    LiveDataSource.fetch(since)  -> list[dict]          # implement this for your real feed
    HttpJsonSource(url, token)   -> GET <url>?since=YYYY-MM-01, JSON list or {"records": [...]}

Record contract (one dict per division-month):
    division       'dhaka' | 'chattogram' | ... (case-insensitive)
    period         'YYYY-MM' or 'YYYY-MM-DD'   (or give year + month instead)
    infected       int >= 0
    deaths         int >= 0, <= infected          (optional)
    temperature_c  float                           (optional)
    humidity       0..1 fraction                   (optional)
    pressure_mbar  float                           (optional)

Configure with DENGUEGUARD_LIVE_URL / DENGUEGUARD_LIVE_TOKEN. Until they are set,
``HttpJsonSource.from_settings`` raises a clear ``LiveSourceNotConfigured``.
"""
from __future__ import annotations

import json
import logging
import urllib.error
import urllib.request
from datetime import date
from typing import Protocol

import pandas as pd

from .config import Settings
from .constants import DIVISIONS, MONTHS
from .loading import MONTHLY_COLUMNS

log = logging.getLogger(__name__)


class LiveSourceNotConfigured(RuntimeError):
    """DENGUEGUARD_LIVE_URL is not set."""


class LiveSourceError(RuntimeError):
    """The live endpoint could not be reached or returned something unusable."""


class LiveDataSource(Protocol):
    name: str

    def fetch(self, since: str | None = None) -> list[dict]: ...


def _to_float(v, field: str, errors: list[str]) -> float | None:
    if v is None or v == "":
        return None
    try:
        return float(v)
    except (TypeError, ValueError):
        errors.append(f"{field} is not numeric: {v!r}")
        return None


def normalize_records(records: list[dict]) -> tuple[pd.DataFrame, list[dict]]:
    """Validate records one by one. Returns (valid rows as MONTHLY_COLUMNS frame, rejected list)."""
    good: list[dict] = []
    rejected: list[dict] = []
    seen: set[tuple[str, str]] = set()
    today = date.today()
    for i, rec in enumerate(records):
        errs: list[str] = []
        if not isinstance(rec, dict):
            rejected.append({"index": i, "errors": ["record is not an object"]})
            continue
        division = str(rec.get("division", "")).strip().lower()
        if division not in DIVISIONS:
            errs.append(f"unknown division {rec.get('division')!r}")
        period = None
        try:
            if rec.get("period"):
                p = pd.Timestamp(str(rec["period"]))
            else:
                m = rec.get("month")
                m = MONTHS.get(str(m).strip().lower()) if isinstance(m, str) and not str(m).isdigit() else int(m)
                p = pd.Timestamp(year=int(rec["year"]), month=int(m), day=1)
            period = p.to_period("M").to_timestamp()
            if period.date() > date(today.year, today.month, 1):
                errs.append("period is in the future")
        except Exception:  # noqa: BLE001
            errs.append("period/year+month missing or invalid")
        infected = rec.get("infected")
        try:
            infected_i = int(infected)
            if float(infected) != infected_i or infected_i < 0:
                raise ValueError
        except (TypeError, ValueError):
            infected_i = None
            errs.append(f"infected must be a non-negative integer, got {infected!r}")
        deaths = _to_float(rec.get("deaths"), "deaths", errs)
        if deaths is not None and (deaths < 0 or deaths != int(deaths) or (infected_i is not None and deaths > infected_i)):
            errs.append("deaths must be an integer between 0 and infected")
        temp = _to_float(rec.get("temperature_c"), "temperature_c", errs)
        if temp is not None and not -5 <= temp <= 50:
            errs.append("temperature_c outside -5..50")
        hum = _to_float(rec.get("humidity"), "humidity", errs)
        if hum is not None and not 0 <= hum <= 1:
            errs.append("humidity must be a 0-1 fraction")
        pres = _to_float(rec.get("pressure_mbar"), "pressure_mbar", errs)
        if pres is not None and not 800 <= pres <= 1100:
            errs.append("pressure_mbar outside 800..1100")
        key = (division, str(period.date()) if period is not None else "")
        if not errs and key in seen:
            errs.append("duplicate division/month in this batch")
        if errs:
            rejected.append({"index": i, "errors": errs})
            continue
        seen.add(key)
        good.append({"division": division, "year": period.year, "month": period.month, "period": period,
                     "infected": infected_i, "deaths": deaths, "temperature_c": temp, "humidity": hum,
                     "pressure_mbar": pres, "pollution": None, "density": None, "class_label": None})
    df = pd.DataFrame(good, columns=MONTHLY_COLUMNS)
    if len(df):
        df["period"] = pd.to_datetime(df["period"])
    return df, rejected


class HttpJsonSource:
    """Generic JSON-over-HTTP live source (see module docstring for the contract)."""

    name = "http_json"

    def __init__(self, url: str, token: str | None = None, timeout: float = 15.0):
        self.url, self.token, self.timeout = url, token, timeout

    @classmethod
    def from_settings(cls, settings: Settings | None = None) -> "HttpJsonSource":
        st = settings or Settings.from_env()
        if not st.live_url:
            raise LiveSourceNotConfigured(
                "No live data endpoint configured. Set DENGUEGUARD_LIVE_URL (and DENGUEGUARD_LIVE_TOKEN if "
                "it needs one) in ml/.env, or implement LiveDataSource for your feed."
            )
        return cls(st.live_url, st.live_token)

    def fetch(self, since: str | None = None) -> list[dict]:
        url = self.url + (("&" if "?" in self.url else "?") + f"since={since}" if since else "")
        req = urllib.request.Request(url, headers={"Accept": "application/json"})
        if self.token:
            req.add_header("Authorization", f"Bearer {self.token}")
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:  # noqa: S310 - URL is operator-configured
                data = json.loads(resp.read().decode("utf-8"))
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as e:
            raise LiveSourceError(f"Live source request failed: {e}") from e
        records = data.get("records") if isinstance(data, dict) else data
        if not isinstance(records, list):
            raise LiveSourceError("Live source must return a JSON list or {'records': [...]}")
        return records
