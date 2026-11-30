"""Save / load model artifacts (joblib) together with human-readable metadata."""
from __future__ import annotations

import json
import platform
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
import sklearn


class ArtifactError(RuntimeError):
    """Model artifacts are missing or unreadable."""


def runtime_versions() -> dict[str, str]:
    return {
        "python": platform.python_version(),
        "scikit-learn": sklearn.__version__,
        "pandas": pd.__version__,
        "numpy": np.__version__,
        "joblib": joblib.__version__,
    }


def save_artifact(root: Path, kind: str, version: str, payload: dict[str, Any], metadata: dict[str, Any],
                  *, make_current: bool = True) -> Path:
    """Write ``<root>/<kind>/<version>/{model.joblib,metadata.json}`` and (optionally) point CURRENT at it."""
    d = Path(root) / kind / version
    d.mkdir(parents=True, exist_ok=True)
    joblib.dump(payload, d / "model.joblib", compress=3)
    meta = {**metadata, "version": version, "runtime_versions": runtime_versions()}
    (d / "metadata.json").write_text(json.dumps(meta, indent=2, default=str), encoding="utf-8")
    if make_current:
        (Path(root) / kind / "CURRENT").write_text(version, encoding="utf-8")
    return d


def resolve_version(root: Path, kind: str, version: str | None = None) -> str:
    if version:
        return version
    cur = Path(root) / kind / "CURRENT"
    if not cur.is_file():
        raise ArtifactError(
            f"No trained '{kind}' model found under {Path(root) / kind}. "
            f"Train one first (python -m dengueguard_ml.cli train-forecast)."
        )
    return cur.read_text(encoding="utf-8").strip()


def load_artifact(root: Path, kind: str, version: str | None = None) -> tuple[dict[str, Any], dict[str, Any]]:
    v = resolve_version(root, kind, version)
    d = Path(root) / kind / v
    try:
        payload = joblib.load(d / "model.joblib")
        meta = json.loads((d / "metadata.json").read_text(encoding="utf-8"))
    except FileNotFoundError as e:
        raise ArtifactError(f"Artifact files missing in {d}: {e}") from e
    except Exception as e:  # corrupt pickle, sklearn version mismatch...
        raise ArtifactError(f"Could not load artifact {d}: {e}. Retrain with the installed scikit-learn.") from e
    saved = meta.get("runtime_versions", {}).get("scikit-learn")
    if saved and saved != sklearn.__version__:
        import warnings
        warnings.warn(f"Model trained with scikit-learn {saved}, running {sklearn.__version__}; retrain if results look wrong.")
    return payload, meta
