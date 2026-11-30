"""Patient-level dataset (dataset2.csv): loading, validation, research model and inference.

IMPORTANT - scope and honesty notes
  * The SRS makes triage rule-based and states the system "does not diagnose". This model is
    therefore a RESEARCH / OFFLINE analysis. It is not wired into triage or the chatbot, and
    every prediction it returns carries ``not_a_diagnosis: True``.
  * ``Outcome`` is undocumented in the source. It behaves like a lab-confirmation flag: it is 1 in
    every row where NS1 = 1, and the NS1/IgG/IgM columns almost determine it. Using those
    serology columns would leak the label, so the model uses symptoms, vitals, haematology and
    demographics only. A leakage ablation is run and reported so the effect is visible.
  * All 1000 rows are from Dhaka, so nothing here generalises to other divisions.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.inspection import permutation_importance
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (accuracy_score, confusion_matrix, f1_score, precision_score, recall_score,
                             roc_auc_score)
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from .artifacts import load_artifact
from .config import Settings
from .loading import DataValidationError

log = logging.getLogger(__name__)

RENAME = {
    "Gender": "gender", "Age": "age", "NS1": "ns1", "IgG": "igg", "IgM": "igm", "Area": "area",
    "AreaType": "area_type", "HouseType": "house_type", "District": "district",
    "Fever_Duration": "fever_duration_days", "Body_Temperature": "body_temperature_c",
    "Platelet_Count": "platelet_count", "WBC_Count": "wbc_count", "Joint_Pain": "joint_pain",
    "Headache": "headache", "Retro_Orbital_Pain": "retro_orbital_pain", "Myalgia": "myalgia",
    "Rash": "rash", "Outcome": "outcome",
}
SEROLOGY = ["ns1", "igg", "igm"]
NUMERIC = ["age", "fever_duration_days", "body_temperature_c", "platelet_count", "wbc_count"]
BINARY = ["headache", "retro_orbital_pain", "myalgia", "rash"]
CATEGORICAL = ["gender", "area", "area_type", "house_type", "joint_pain"]
FEATURES = NUMERIC + BINARY + CATEGORICAL
TARGET = "outcome"
ALLOWED = {"gender": {"male", "female"}, "joint_pain": {"absent", "moderate", "severe"},
           "area_type": {"developed", "undeveloped"}, "house_type": {"building", "tinshed", "other"}}


def clean_clinical(raw: pd.DataFrame) -> pd.DataFrame:
    """Rename, strip, type and validate. Raises DataValidationError on impossible values."""
    df = raw.rename(columns={c: RENAME.get(c.strip(), c.strip().lower()) for c in raw.columns}).copy()
    missing = set(RENAME.values()) - set(df.columns)
    if missing:
        raise DataValidationError(f"Missing columns in patient dataset: {sorted(missing)}")
    for c in ("gender", "area", "area_type", "house_type", "district", "joint_pain"):
        df[c] = df[c].astype(str).str.strip().str.lower()
    for c, allowed in ALLOWED.items():
        bad = ~df[c].isin(allowed)
        if bad.any():
            raise DataValidationError(f"{c}: unexpected values {sorted(df.loc[bad, c].unique())[:5]}")
    for c in NUMERIC + BINARY + SEROLOGY + [TARGET]:
        df[c] = pd.to_numeric(df[c], errors="coerce")
    if df[["age", TARGET, *SEROLOGY]].isna().any().any():
        raise DataValidationError("age, outcome and serology columns must be numeric and complete")
    for c in BINARY + SEROLOGY + [TARGET]:
        if not df[c].dropna().isin([0, 1]).all():
            raise DataValidationError(f"{c} must be 0/1")
    if not df["age"].between(0, 120).all():
        raise DataValidationError("age outside 0..120")
    if not df["body_temperature_c"].dropna().between(30, 45).all():
        raise DataValidationError("body_temperature_c outside 30..45")
    if (df["platelet_count"].dropna() <= 0).any() or (df["wbc_count"].dropna() <= 0).any():
        raise DataValidationError("blood counts must be positive")
    df["joint_pain"] = df["joint_pain"].astype(str)
    for c in ["age", *BINARY, *SEROLOGY, TARGET]:
        df[c] = df[c].astype(int)
    return df


def load_clinical_dataset(path: str | Path) -> pd.DataFrame:
    p = Path(path)
    if not p.is_file():
        raise FileNotFoundError(f"Patient dataset not found: {p}. Pass --data (repo copy: data/dataset.csv).")
    return clean_clinical(pd.read_csv(p))


def _pipeline(name: str, seed: int, features: list[str], params: dict | None = None) -> Pipeline:
    params = params or {}
    num = [c for c in features if c in NUMERIC + BINARY + SEROLOGY]
    cat = [c for c in features if c in CATEGORICAL]
    steps = [("impute", SimpleImputer(strategy="median"))]
    if name == "logistic_regression":
        steps.append(("scale", StandardScaler()))
    pre = ColumnTransformer([
        ("num", Pipeline(steps), num),
        ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), cat),
    ])
    if name == "logistic_regression":
        est = LogisticRegression(max_iter=2000, class_weight="balanced", random_state=seed, **params)
    elif name == "random_forest":
        est = RandomForestClassifier(n_estimators=300, class_weight="balanced", random_state=seed, n_jobs=1, **params)
    elif name == "gradient_boosting":
        est = GradientBoostingClassifier(random_state=seed, **params)
    else:
        raise ValueError(name)
    return Pipeline([("pre", pre), ("model", est)])


CLIN_GRIDS = {
    "logistic_regression": [{"C": c} for c in (0.1, 1.0, 10.0)],
    "random_forest": [{"max_depth": d, "min_samples_leaf": l} for d in (4, 8, None) for l in (1, 5)],
    "gradient_boosting": [{"n_estimators": n, "learning_rate": lr, "max_depth": 2}
                          for n in (100, 200) for lr in (0.05, 0.1)],
}


def _metrics(y, pred, proba) -> dict:
    cm = confusion_matrix(y, pred, labels=[0, 1])
    return {
        "accuracy": float(accuracy_score(y, pred)),
        "precision": float(precision_score(y, pred, zero_division=0)),
        "recall": float(recall_score(y, pred, zero_division=0)),
        "f1": float(f1_score(y, pred, zero_division=0)),
        "roc_auc": float(roc_auc_score(y, proba)),
        "confusion_matrix": {"labels": [0, 1], "matrix": cm.tolist()},
        "n": int(len(y)),
    }


@dataclass
class ClinicalTrainResult:
    version: str
    payload: dict
    metadata: dict
    report: dict


def train_clinical_model(df: pd.DataFrame, seed: int = 42) -> ClinicalTrainResult:
    df = df.drop_duplicates().reset_index(drop=True)
    train, test = train_test_split(df, test_size=0.2, stratify=df[TARGET], random_state=seed)
    cv = StratifiedKFold(5, shuffle=True, random_state=seed)

    def select(features: list[str]) -> dict:
        out = {}
        for name, grid in CLIN_GRIDS.items():
            best = None
            for params in grid:
                sc = cross_val_score(_pipeline(name, seed, features, params), train[features], train[TARGET],
                                     cv=cv, scoring="roc_auc", n_jobs=1)
                if best is None or sc.mean() > best["cv_roc_auc"]:
                    best = {"params": params, "cv_roc_auc": float(sc.mean()), "cv_std": float(sc.std())}
            out[name] = best
        return out

    sel = select(FEATURES)
    chosen = max(sel, key=lambda k: sel[k]["cv_roc_auc"])
    model = _pipeline(chosen, seed, FEATURES, sel[chosen]["params"]).fit(train[FEATURES], train[TARGET])
    proba = model.predict_proba(test[FEATURES])[:, 1]
    test_metrics = _metrics(test[TARGET], (proba >= 0.5).astype(int), proba)

    # leakage ablation: same procedure but WITH the serology columns (NOT used for the saved model)
    leak_feats = FEATURES + SEROLOGY
    leak_sel = select(leak_feats)
    leak_name = max(leak_sel, key=lambda k: leak_sel[k]["cv_roc_auc"])
    leak_model = _pipeline(leak_name, seed, leak_feats, leak_sel[leak_name]["params"]).fit(train[leak_feats], train[TARGET])
    leak_proba = leak_model.predict_proba(test[leak_feats])[:, 1]
    leak_metrics = _metrics(test[TARGET], (leak_proba >= 0.5).astype(int), leak_proba)

    # majority-class baseline for context
    majority = int(train[TARGET].mode()[0])
    base_acc = float((test[TARGET] == majority).mean())

    imp = permutation_importance(model, test[FEATURES], test[TARGET], scoring="roc_auc", n_repeats=20,
                                 random_state=seed, n_jobs=1)
    importance = sorted(({"feature": f, "importance": float(m)} for f, m in zip(FEATURES, imp.importances_mean)),
                        key=lambda d: d["importance"], reverse=True)

    # errors
    pred = (proba >= 0.5).astype(int)
    fp = int(((pred == 1) & (test[TARGET] == 0)).sum())
    fn = int(((pred == 0) & (test[TARGET] == 1)).sum())

    report = {
        "protocol": "stratified 80/20 split (seed %d); 5-fold stratified CV on the 80%% for model/param selection; "
                    "20%% test used once" % seed,
        "n_train": int(len(train)), "n_test": int(len(test)),
        "class_balance": {"positive": int(df[TARGET].sum()), "negative": int((1 - df[TARGET]).sum())},
        "features_used": FEATURES, "features_excluded": {"serology": SEROLOGY, "district": "constant (Dhaka)"},
        "selection": sel, "chosen": chosen,
        "test_metrics": test_metrics, "majority_baseline_accuracy": base_acc,
        "errors": {"false_positives": fp, "false_negatives": fn},
        "permutation_importance_test": importance,
        "leakage_ablation_with_serology": {"chosen": leak_name, "test_metrics": leak_metrics,
                                            "note": "NOT used. Shows how much serology inflates the score."},
        "caveats": [
            "Outcome is undocumented; interpreted as a lab-confirmation flag.",
            "Single district (Dhaka); classes near-balanced (53/47).",
            "Near-perfect scores WITHOUT serology suggest Outcome was produced from the other columns by a "
            "rule (e.g. a synthetic or curated sample). Do not expect this accuracy on real patients.",
            "Research only - the SRS forbids diagnosis; not exposed to triage or chatbot.",
        ],
    }
    final = _pipeline(chosen, seed, FEATURES, sel[chosen]["params"]).fit(df[FEATURES], df[TARGET])
    version = f"cl-{datetime.now(timezone.utc):%Y%m%d}-{len(df)}"
    payload = {"pipeline": final, "features": FEATURES, "algorithm": chosen, "params": sel[chosen]["params"]}
    metadata = {
        "task": "clinical_screening_research", "algorithm": chosen, "params": sel[chosen]["params"], "seed": seed,
        "trained_at": datetime.now(timezone.utc).isoformat(), "n_rows": int(len(df)),
        "features": FEATURES, "metrics_test": test_metrics, "research_only": True,
    }
    return ClinicalTrainResult(version, payload, metadata, report)


class ClinicalScreeningPredictor:
    """Research-only inference. Returns structured results; never raises on a bad single record."""

    def __init__(self, payload: dict, metadata: dict):
        self.pipeline = payload["pipeline"]
        self.features: list[str] = payload["features"]
        self.version = metadata["version"]

    @classmethod
    def load(cls, model_dir: str | Path | None = None, version: str | None = None) -> "ClinicalScreeningPredictor":
        root = Path(model_dir) if model_dir else Settings.from_env().model_dir
        payload, meta = load_artifact(root, "clinical", version)
        return cls(payload, meta)

    def predict(self, record: dict) -> dict:
        """``record`` uses the snake_case column names (see FEATURES). Serology fields are ignored."""
        errors: list[str] = []
        row = {k: record.get(k) for k in self.features}
        absent = [k for k in self.features if row[k] is None]
        if absent:
            errors.append(f"missing fields: {absent}")
        try:
            frame = pd.DataFrame([row])
            for c in NUMERIC + BINARY:
                frame[c] = pd.to_numeric(frame[c], errors="coerce")
            for c in CATEGORICAL:
                frame[c] = frame[c].astype(str).str.strip().str.lower()
            if frame[NUMERIC + BINARY].isna().any().any():
                errors.append("numeric fields must be numbers")
            elif not (0 <= frame.at[0, "age"] <= 120):
                errors.append("age outside 0..120")
            elif not (30 <= frame.at[0, "body_temperature_c"] <= 45):
                errors.append("body_temperature_c outside 30..45")
            for c, allowed in ALLOWED.items():
                if frame.at[0, c] not in allowed:
                    errors.append(f"{c} must be one of {sorted(allowed)}")
        except Exception as e:  # noqa: BLE001
            errors.append(f"could not parse record: {e}")
        if errors:
            return {"ok": False, "errors": errors, "model_version": self.version, "not_a_diagnosis": True}
        p = float(self.pipeline.predict_proba(frame[self.features])[0, 1])
        return {"ok": True, "probability_positive": round(p, 4), "label": int(p >= 0.5),
                "model_version": self.version, "not_a_diagnosis": True,
                "notice": "Research output only. Not a diagnosis; follow DGHS/WHO guidance and see a doctor."}
