import json
import warnings

import numpy as np
import pandas as pd
import pytest

from dengueguard_ml import artifacts
from dengueguard_ml.artifacts import ArtifactError
from dengueguard_ml.constants import DIVISIONS
from dengueguard_ml.predict import ForecastPredictor, InvalidInputError


def test_training_report_is_real_and_complete(trained):
    res, _ = trained
    r = res.report
    assert r["selection"]["chosen"] in {"ridge", "random_forest", "gradient_boosting"}
    assert r["test_2024"]["n_rows"] == 96
    for key in ("mae", "rmse", "r2"):
        assert np.isfinite(r["test_2024"]["overall"][r["selection"]["chosen"]][key])
    assert {"persistence", "seasonal_naive"} <= set(r["test_2024"]["overall"])
    # the test period was never in the training rows
    assert r["protocol"]["train_targets"][1] <= "2023-12-01"


def test_artifact_round_trip_and_metadata(trained):
    res, root = trained
    payload, meta = artifacts.load_artifact(root, "forecast")
    assert meta["version"] == res.version
    assert meta["runtime_versions"]["scikit-learn"]
    assert (root / "forecast" / res.version / "metadata.json").is_file()
    assert set(payload["thresholds"]) == set(DIVISIONS)
    json.dumps(meta, default=str)


def test_predictions_are_consistent_after_reload(trained, history):
    res, root = trained
    p1 = ForecastPredictor(res.payload, {**res.metadata, "version": res.version})
    p2 = ForecastPredictor.load(root)
    a = [f.predicted_cases for f in p1.predict(history)]
    b = [f.predicted_cases for f in p2.predict(history)]
    assert a == b and all(x is not None and x >= 0 for x in a)


def test_forecast_structure(trained, history):
    _, root = trained
    out = ForecastPredictor.load(root).predict(history)
    assert [f.division for f in out] == list(DIVISIONS)
    for f in out:
        assert f.status == "ok"
        assert f.risk_level in {"low", "medium", "high"} and f.trend in {"up", "down", "stable"}
        assert f.target_month == "2026-01-01" and f.origin_month == "2025-12-01"
        assert 1 <= len(f.drivers) <= 3 and f.drivers[0]["importance"] >= f.drivers[-1]["importance"]
        assert f.model_version


def test_missing_division_data_marks_only_that_division_unavailable(trained, history):
    _, root = trained
    h = history[history.division != "sylhet"]
    out = {f.division: f for f in ForecastPredictor.load(root).predict(h)}
    assert out["sylhet"].status == "unavailable" and out["sylhet"].reason
    assert all(out[d].status == "ok" for d in DIVISIONS if d != "sylhet")


def test_short_or_gappy_history_unavailable(trained, history):
    _, root = trained
    pred = ForecastPredictor.load(root)
    short = history[(history.division == "dhaka") & (history.period >= "2025-06-01")]
    assert pred.predict_division(short, "dhaka").status == "unavailable"
    gappy = history[~((history.division == "dhaka") & (history.period == "2025-11-01"))]
    r = pred.predict_division(gappy, "dhaka")
    assert r.status == "unavailable" and "2025-11" in r.reason


@pytest.mark.parametrize("bad,msg", [
    ("notadf", "DataFrame"),
    (pd.DataFrame({"division": ["dhaka"]}), "missing required"),
    (pd.DataFrame({"division": ["dhaka"], "period": ["2025-01-01"], "infected": [-4]}), "negative"),
    (pd.DataFrame({"division": ["dhaka"], "period": ["2025-01-01"], "infected": ["x"]}), "non-numeric"),
    (pd.DataFrame({"division": ["dhaka"] * 2, "period": ["2025-01-01"] * 2, "infected": [1, 2]}), "duplicate"),
])
def test_invalid_inputs_raise_clean_errors(trained, bad, msg):
    _, root = trained
    with pytest.raises(InvalidInputError, match=msg):
        ForecastPredictor.load(root).predict(bad)


def test_unknown_division_rejected(trained, history):
    _, root = trained
    with pytest.raises(InvalidInputError):
        ForecastPredictor.load(root).predict_division(history, "narnia")


def test_missing_weather_is_imputed_not_crashing(trained, history):
    _, root = trained
    h = history.copy()
    h.loc[h.period >= "2025-12-01", ["temperature_c", "humidity", "pressure_mbar"]] = np.nan
    out = ForecastPredictor.load(root).predict(h)
    assert all(f.status == "ok" for f in out)


def test_missing_artifacts_message(tmp_path):
    with pytest.raises(ArtifactError, match="Train one first"):
        ForecastPredictor.load(tmp_path)


def test_corrupt_artifact_message(trained, tmp_path):
    res, _ = trained
    d = tmp_path / "forecast" / "v1"
    d.mkdir(parents=True)
    (d / "model.joblib").write_bytes(b"garbage")
    (d / "metadata.json").write_text("{}")
    (tmp_path / "forecast" / "CURRENT").write_text("v1")
    with pytest.raises(ArtifactError, match="Could not load"):
        ForecastPredictor.load(tmp_path)


def test_deterministic_training(history):
    from dengueguard_ml.training import fit_model, predict_counts
    from dengueguard_ml import features as F
    tf = F.training_frame(history)
    a = predict_counts(fit_model("random_forest", {"max_depth": 3}, tf, 7), tf.head(20))
    b = predict_counts(fit_model("random_forest", {"max_depth": 3}, tf, 7), tf.head(20))
    assert np.allclose(a, b)
