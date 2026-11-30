"""Forecast model training and honest, time-aware evaluation.

Protocol (SRS: time-based split, never random; compared against simple baselines):
  * rows are indexed by TARGET month (the month being forecast)
  * train      : targets up to 2023-12
  * test       : targets in 2024  (SRS test season) - used once, after model selection
  * holdout    : targets in 2025  - extra out-of-time check, also never used for tuning
  * selection  : expanding-window CV inside the training period (validate on 2022, then 2023)
                 scored by RMSE on log1p(cases). The 2024 test set is never used to tune anything.
  * production : after evaluation the chosen configuration is refitted on ALL months (2020-2025)
                 so the deployed model has seen the latest data. Reported metrics are always those of
                 the train-only model; the production refit has no honest test score of its own.
"""
from __future__ import annotations

import hashlib
import itertools
import logging
from dataclasses import dataclass
from datetime import datetime, timezone

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Ridge
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from . import evaluate as ev
from . import features as F
from . import risk

log = logging.getLogger(__name__)

TRAIN_END = pd.Timestamp("2023-12-01")        # last TARGET month in the training period
TEST_YEAR = 2024
HOLDOUT_YEAR = 2025
CV_VALIDATION_YEARS = (2022, 2023)


# --------------------------------------------------------------------------- model zoo
def make_pipeline(name: str, params: dict, seed: int) -> Pipeline:
    scale = name == "ridge"
    num_steps: list = [("impute", SimpleImputer(strategy="median"))]
    if scale:
        num_steps.append(("scale", StandardScaler()))
    pre = ColumnTransformer(
        [
            ("num", Pipeline(num_steps), F.NUMERIC_FEATURES),
            ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), F.CATEGORICAL_FEATURES),
        ]
    )
    if name == "ridge":
        est = Ridge(**params)
    elif name == "random_forest":
        est = RandomForestRegressor(n_estimators=300, random_state=seed, n_jobs=1, **params)
    elif name == "gradient_boosting":
        est = GradientBoostingRegressor(random_state=seed, **params)
    else:
        raise ValueError(f"unknown model {name}")
    return Pipeline([("pre", pre), ("model", est)])


GRIDS: dict[str, dict[str, list]] = {
    "ridge": {"alpha": [0.1, 1.0, 10.0, 100.0]},
    "random_forest": {"max_depth": [3, 5, None], "min_samples_leaf": [1, 3, 5], "max_features": [0.5, 1.0]},
    "gradient_boosting": {"n_estimators": [100, 200], "learning_rate": [0.03, 0.1], "max_depth": [2, 3],
                          "subsample": [0.8]},
}


def _combos(grid: dict[str, list]):
    keys = list(grid)
    for vals in itertools.product(*(grid[k] for k in keys)):
        yield dict(zip(keys, vals))


def fit_model(name: str, params: dict, frame: pd.DataFrame, seed: int) -> Pipeline:
    pipe = make_pipeline(name, params, seed)
    pipe.fit(frame[F.FEATURE_COLUMNS], np.log1p(frame["target"].to_numpy()))
    return pipe


def predict_counts(pipe: Pipeline, frame: pd.DataFrame) -> np.ndarray:
    return np.clip(np.expm1(pipe.predict(frame[F.FEATURE_COLUMNS])), 0, None)


# --------------------------------------------------------------------------- selection
def _cv_score(name: str, params: dict, train: pd.DataFrame, seed: int) -> tuple[float, list[float]]:
    scores = []
    for year in CV_VALIDATION_YEARS:
        tr = train[train["target_period"] < pd.Timestamp(year=year, month=1, day=1)]
        va = train[train["target_period"].dt.year == year]
        pipe = fit_model(name, params, tr, seed)
        pred = predict_counts(pipe, va)
        scores.append(ev.regression_metrics(va["target"], pred)["rmse_log1p"])
    return float(np.mean(scores)), scores


def select_models(train: pd.DataFrame, seed: int) -> dict[str, dict]:
    """Grid-search every candidate with time-aware CV; returns best params per algorithm."""
    results: dict[str, dict] = {}
    for name, grid in GRIDS.items():
        best = None
        n = 0
        for params in _combos(grid):
            score, folds = _cv_score(name, params, train, seed)
            n += 1
            if best is None or score < best["cv_rmse_log1p"]:
                best = {"params": params, "cv_rmse_log1p": score, "cv_folds": folds}
        best["n_candidates"] = n
        results[name] = best
        log.info("%s best CV rmse_log1p=%.4f %s", name, best["cv_rmse_log1p"], best["params"])
    return results


# --------------------------------------------------------------------------- drivers
def grouped_permutation_importance(pipe: Pipeline, val: pd.DataFrame, seed: int, n_repeats: int = 30) -> dict[str, float]:
    """Increase in log-scale MSE when a feature group is shuffled across rows (validation data only)."""
    rng = np.random.default_rng(seed)
    X = val[F.FEATURE_COLUMNS].reset_index(drop=True)
    y = np.log1p(val["target"].to_numpy())
    base = float(np.mean((pipe.predict(X) - y) ** 2))
    raw: dict[str, float] = {}
    for group, cols in F.FEATURE_GROUPS.items():
        deltas = []
        for _ in range(n_repeats):
            Xp = X.copy()
            idx = rng.permutation(len(Xp))
            Xp[cols] = Xp[cols].iloc[idx].to_numpy()
            deltas.append(float(np.mean((pipe.predict(Xp) - y) ** 2)) - base)
        raw[group] = max(float(np.mean(deltas)), 0.0)
    total = sum(raw.values())
    return {g: (v / total if total > 0 else 0.0) for g, v in raw.items()}


DRIVER_MAIN_FEATURE = {
    "recent_cases": "cases_lag0", "seasonality": "cases_seasonal", "temperature": "temperature_c",
    "humidity": "humidity", "pressure": "pressure_mbar",
}


def driver_statistics(train: pd.DataFrame) -> dict:
    """Per-division mean/std of each driver feature and the sign of its within-division correlation
    with next-month cases (training rows only). Used to say whether a driver 'raises' or 'lowers' risk."""
    y = np.log1p(train["target"])
    out: dict = {"division_mean": {}, "division_std": {}, "corr_sign": {}}
    for grp, col in DRIVER_MAIN_FEATURE.items():
        x = train[col].astype(float)
        xd = x - x.groupby(train["division"]).transform("mean")
        yd = y - y.groupby(train["division"]).transform("mean")
        c = np.corrcoef(xd.fillna(0), yd)[0, 1] if xd.std() > 0 else 0.0
        out["corr_sign"][grp] = 1 if (c if np.isfinite(c) else 0) >= 0 else -1
        out["division_mean"][col] = x.groupby(train["division"]).mean().to_dict()
        out["division_std"][col] = x.groupby(train["division"]).std().fillna(1.0).to_dict()
    return out


# --------------------------------------------------------------------------- main entry point
@dataclass
class TrainResult:
    version: str
    payload: dict
    metadata: dict
    report: dict


def _baseline_preds(frame: pd.DataFrame) -> dict[str, np.ndarray]:
    return {
        "persistence": frame["infected_t"].to_numpy(float),
        "seasonal_naive": frame["infected_seasonal"].to_numpy(float),
    }


def _evaluate_split(label: str, frame: pd.DataFrame, pipe: Pipeline, name: str, thresholds: dict) -> dict:
    preds = {name: predict_counts(pipe, frame), **_baseline_preds(frame)}
    true_cls = risk.classify_many(frame["division"], frame["target"], thresholds)
    pred_cls = {k: risk.classify_many(frame["division"], v, thresholds) for k, v in preds.items()}
    overall = {k: ev.regression_metrics(frame["target"], v) for k, v in preds.items()}
    classes = {k: ev.class_metrics(true_cls, v) for k, v in pred_cls.items()}
    per_div = ev.per_division_report(frame, preds, true_cls, pred_cls)
    errors = frame[["division", "target_period", "target"]].copy()
    errors["predicted"] = preds[name]
    errors["abs_error"] = (errors["predicted"] - errors["target"]).abs()
    worst = errors.sort_values("abs_error", ascending=False).head(8)
    return {
        "split": label,
        "n_rows": int(len(frame)),
        "target_range": [str(frame["target_period"].min().date()), str(frame["target_period"].max().date())],
        "overall": overall,
        "risk_class": classes,
        "per_division": per_div,
        "beats_baselines": ev.beats_baselines(per_div, name, ["persistence", "seasonal_naive"]),
        "overall_beats_baselines": {
            "mae": all(overall[name]["mae"] < overall[b]["mae"] for b in ("persistence", "seasonal_naive")),
            "rmse": all(overall[name]["rmse"] < overall[b]["rmse"] for b in ("persistence", "seasonal_naive")),
        },
        "largest_errors": [
            {"division": r.division, "month": str(r.target_period.date()), "actual": float(r.target),
             "predicted": round(float(r.predicted), 1)} for r in worst.itertuples()
        ],
    }


def train_forecast_model(history: pd.DataFrame, seed: int = 42) -> TrainResult:
    """Train, select, evaluate honestly and produce the production artifact payload."""
    frame = F.training_frame(history)
    train = frame[frame["target_period"] <= TRAIN_END].reset_index(drop=True)
    test = frame[frame["target_period"].dt.year == TEST_YEAR].reset_index(drop=True)
    holdout = frame[frame["target_period"].dt.year == HOLDOUT_YEAR].reset_index(drop=True)
    if len(train) < 50 or test.empty:
        raise ValueError("Not enough history for the 2022-2023 train / 2024 test protocol")

    # 1. model selection (CV inside training period only)
    selection = select_models(train, seed)
    chosen = min(selection, key=lambda k: selection[k]["cv_rmse_log1p"])
    params = selection[chosen]["params"]

    # 2. train-only fit -> evaluation on untouched test + holdout
    hist_train = history[history["period"] <= TRAIN_END]
    thresholds_eval = risk.fit_thresholds(hist_train)
    pipe_eval = fit_model(chosen, params, train, seed)
    report = {
        "protocol": {
            "train_targets": [str(train["target_period"].min().date()), str(train["target_period"].max().date())],
            "test_year": TEST_YEAR, "holdout_year": HOLDOUT_YEAR, "cv_validation_years": list(CV_VALIDATION_YEARS),
            "target": "cases in month t+1 (one month ahead), modelled on log1p scale",
            "risk_thresholds": f"per-division P{int(risk.P_MEDIUM*100)}/P{int(risk.P_HIGH*100)} of training-period monthly cases",
        },
        "selection": {"chosen": chosen, "candidates": selection},
        "thresholds_train_only": thresholds_eval,
        "test_2024": _evaluate_split("test_2024", test, pipe_eval, chosen, thresholds_eval),
        "holdout_2025": _evaluate_split("holdout_2025", holdout, pipe_eval, chosen, thresholds_eval) if len(holdout) else None,
    }
    # every candidate algorithm on the 2024 test, for transparency (not used for selection)
    alt = {}
    for name, sel in selection.items():
        p = fit_model(name, sel["params"], train, seed)
        alt[name] = ev.regression_metrics(test["target"], predict_counts(p, test))
    report["test_2024_all_candidates"] = alt

    # 3. explanation statistics (validation fold only, never the test set)
    pre23 = train[train["target_period"] < pd.Timestamp("2023-01-01")]
    val23 = train[train["target_period"].dt.year == 2023]
    imp_model = fit_model(chosen, params, pre23, seed)
    importance = grouped_permutation_importance(imp_model, val23, seed)
    report["driver_importance"] = importance

    # 4. production refit on all months
    full_thresholds = risk.fit_thresholds(history)
    pipe_prod = fit_model(chosen, params, frame, seed)
    data_hash = hashlib.sha256(
        pd.util.hash_pandas_object(history[["division", "period", "infected"]], index=False).to_numpy().tobytes()
    ).hexdigest()[:8]
    version = f"fc-{datetime.now(timezone.utc):%Y%m%d}-{data_hash}"
    payload = {
        "pipeline": pipe_prod,
        "algorithm": chosen,
        "params": params,
        "feature_columns": F.FEATURE_COLUMNS,
        "numeric_features": F.NUMERIC_FEATURES,
        "thresholds": full_thresholds,
        "driver_importance": importance,
        "driver_stats": driver_statistics(frame),
        "history_end": str(history["period"].max().date()),
    }
    t = report["test_2024"]
    metadata = {
        "task": "division_case_forecast_1_month",
        "algorithm": chosen,
        "params": params,
        "seed": seed,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "training_rows_production": int(len(frame)),
        "training_rows_evaluation": int(len(train)),
        "data_range": [str(history["period"].min().date()), str(history["period"].max().date())],
        "feature_columns": F.FEATURE_COLUMNS,
        "thresholds": full_thresholds,
        "metrics_test_2024": {
            "model": t["overall"][chosen], "persistence": t["overall"]["persistence"],
            "seasonal_naive": t["overall"]["seasonal_naive"],
            "high_risk_recall": t["risk_class"][chosen]["high_risk_recall"],
            "divisions_beating_both_baselines": t["beats_baselines"]["divisions_won"],
        },
        "limitations": [
            "monthly data only: one-month-ahead forecast, not the SRS 7-day daily forecast",
            "no rainfall or sunshine in the supplied dataset",
            "only three pre-test seasons and 2023 was an extreme outbreak year",
        ],
    }
    return TrainResult(version=version, payload=payload, metadata=metadata, report=report)
