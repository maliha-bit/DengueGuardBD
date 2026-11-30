"""Configuration through environment variables (never hard-code credentials).

Variables (see ml/.env.example):
  DENGUEGUARD_DATABASE_URL  sqlite:///path.db  or  postgresql://user:pass@host/db?sslmode=require
                            (falls back to DATABASE_URL, which the FastAPI backend already uses)
  DENGUEGUARD_MODEL_DIR     where model artifacts are written / read  (default: <ml>/models)
  DENGUEGUARD_REPORT_DIR    where evaluation reports are written       (default: <ml>/reports)
  DENGUEGUARD_SEED          random seed                                (default: 42)
  DENGUEGUARD_LIVE_URL / DENGUEGUARD_LIVE_TOKEN   optional live data endpoint (see ingestion.py)
"""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from .constants import RANDOM_SEED

ML_ROOT = Path(__file__).resolve().parents[2]  # .../ml


def load_env_file(path: str | os.PathLike[str] | None = None) -> None:
    """Tiny .env loader (KEY=VALUE lines). Existing environment variables win."""
    p = Path(path) if path else ML_ROOT / ".env"
    if not p.is_file():
        return
    for line in p.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


@dataclass(frozen=True)
class Settings:
    database_url: str
    model_dir: Path
    report_dir: Path
    seed: int
    live_url: str | None
    live_token: str | None

    @classmethod
    def from_env(cls) -> "Settings":
        load_env_file()
        url = os.environ.get("DENGUEGUARD_DATABASE_URL") or os.environ.get("DATABASE_URL")
        if not url:
            url = f"sqlite:///{(ML_ROOT / 'dengueguard_ml.sqlite3').as_posix()}"
        return cls(
            database_url=url,
            model_dir=Path(os.environ.get("DENGUEGUARD_MODEL_DIR", ML_ROOT / "models")),
            report_dir=Path(os.environ.get("DENGUEGUARD_REPORT_DIR", ML_ROOT / "reports")),
            seed=int(os.environ.get("DENGUEGUARD_SEED", RANDOM_SEED)),
            live_url=os.environ.get("DENGUEGUARD_LIVE_URL") or None,
            live_token=os.environ.get("DENGUEGUARD_LIVE_TOKEN") or None,
        )
