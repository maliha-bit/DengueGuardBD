"""Metrics for forecasts (counts) and risk classes. Everything is computed from real predictions."""
from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.metrics import confusion_matrix, precision_recall_fscore_support

from .constants import RISK_LEVELS


def regression_metrics(y_true, y_pred) -> dict[str, float]:
    y = np.asarray(y_true, float)
    p = np.asarray(y_pred, float)
    err = p - y
    mae = float(np.mean(np.abs(err)))
    rmse = float(np.sqrt(np.mean(err**2)))
    ss_res = float(np.sum(err**2))
    ss_tot = float(np.sum((y - y.mean()) ** 2))
    nz = y > 0
    out = {
        "mae": mae,
        "rmse": rmse,
        "r2": float(1 - ss_res / ss_tot) if ss_tot > 0 else float("nan"),
        # MAPE is undefined for zero-case months, so it is computed on non-zero months only
        "mape_nonzero_pct": float(np.mean(np.abs(err[nz]) / y[nz]) * 100) if nz.any() else float("nan"),
        # weighted APE is stable when counts are small
        "wape_pct": float(np.sum(np.abs(err)) / np.sum(y) * 100) if y.sum() > 0 else float("nan"),
        "rmse_log1p": float(np.sqrt(np.mean((np.log1p(np.clip(p, 0, None)) - np.log1p(y)) ** 2))),
        "n": int(len(y)),
    }
    return out


def class_metrics(true_cls, pred_cls) -> dict:
    labels = list(RISK_LEVELS)
    p, r, f, s = precision_recall_fscore_support(true_cls, pred_cls, labels=labels, zero_division=0)
    cm = confusion_matrix(true_cls, pred_cls, labels=labels)
    per_class = {
        lab: {"precision": float(p[i]), "recall": float(r[i]), "f1": float(f[i]), "support": int(s[i])}
        for i, lab in enumerate(labels)
    }
    acc = float(np.mean(np.asarray(true_cls) == np.asarray(pred_cls)))
    return {
        "accuracy": acc,
        "macro_f1": float(np.mean(f)),
        "per_class": per_class,
        "high_risk_recall": per_class["high"]["recall"] if per_class["high"]["support"] else None,
        "confusion_matrix": {"labels": labels, "matrix": cm.tolist()},
    }


def per_division_report(frame: pd.DataFrame, preds: dict[str, np.ndarray], true_cls: list[str],
                        pred_cls: dict[str, list[str]]) -> dict[str, dict]:
    """``preds``: name -> count predictions aligned with ``frame`` rows (must include the model + baselines)."""
    out: dict[str, dict] = {}
    for d in sorted(frame["division"].unique()):
        m = (frame["division"] == d).to_numpy()
        y = frame.loc[m, "target"].to_numpy()
        row = {name: regression_metrics(y, p[m]) for name, p in preds.items()}
        tc = np.asarray(true_cls)[m]
        row["risk_class"] = {name: class_metrics(tc, np.asarray(pc)[m]) for name, pc in pred_cls.items()}
        out[d] = row
    return out


def beats_baselines(per_div: dict[str, dict], model: str, baselines: list[str]) -> dict:
    """SRS NFR20: lower MAE *and* RMSE than every baseline in at least 6 of the 8 divisions."""
    wins = []
    for d, row in per_div.items():
        ok = all(row[model]["mae"] < row[b]["mae"] and row[model]["rmse"] < row[b]["rmse"] for b in baselines)
        if ok:
            wins.append(d)
    return {"divisions_won": len(wins), "divisions_total": len(per_div), "won": wins,
            "meets_6_of_8": len(wins) >= 6 and len(per_div) == 8}
