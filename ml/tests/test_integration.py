"""ML <-> database integration through DengueMLService."""
import json
import shutil
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

import pandas as pd
import pytest

from dengueguard_ml import clinical as clin
from dengueguard_ml.constants import DIVISIONS
from dengueguard_ml.db import repositories as repo
from dengueguard_ml.ingestion import HttpJsonSource, LiveSourceError, LiveSourceNotConfigured, normalize_records
from dengueguard_ml.config import Settings

from conftest import CLINICAL_FILE, MONTHLY_FILE


@pytest.fixture()
def loaded(service):
    r = service.import_monthly_file(MONTHLY_FILE)
    assert (r.received, r.inserted) == (576, 576)
    return service


def test_import_then_reimport_is_idempotent(loaded):
    r = loaded.import_monthly_file(MONTHLY_FILE)
    assert (r.inserted, r.updated) == (0, 576)


def test_database_to_ml_history_matches_file(loaded, history):
    with loaded.db.transaction() as s:
        h = repo.history_frame(s)
    a = h.sort_values(["division", "period"]).reset_index(drop=True)
    b = history.sort_values(["division", "period"]).reset_index(drop=True)
    for c in ("infected", "temperature_c", "humidity", "pressure_mbar"):
        assert (a[c].to_numpy() == b[c].to_numpy()).all()


def test_forecast_run_stores_and_retrieves(loaded):
    assert loaded.latest_forecast() is None
    r = loaded.run_forecast(trigger="manual", triggered_by="tester")
    assert r.status == "succeeded" and r.n_ok == 8 and r.risk_changes == []
    latest = loaded.latest_forecast()
    assert latest["id"] == r.run_id and latest["model_version"] == r.model_version
    assert latest["triggered_by"] == "tester" and latest["data_through"] == "2025-12-01"
    assert [f["division_id"] for f in latest["forecasts"]] == sorted(DIVISIONS)
    assert all(f["model_version"] == r.model_version and f["generated_at"] for f in latest["forecasts"])
    assert isinstance(latest["forecasts"][0]["drivers"], list)
    hist = loaded.forecast_history("dhaka")
    assert len(hist) == 1 and hist[0]["run_id"] == r.run_id
    with loaded.db.transaction() as s:   # model registered with its thresholds
        assert repo.get_active_model(s, "division_case_forecast_1_month")["version"] == r.model_version
        assert len(s.query("SELECT * FROM ml_risk_thresholds WHERE model_version = ?", (r.model_version,))) == 8


def test_new_records_change_forecast_and_trigger_risk_alerts(loaded):
    first = loaded.run_forecast()
    before = {f["division_id"]: f["risk_level"] for f in loaded.latest_forecast()["forecasts"]}
    res = loaded.ingest_records(
        [{"division": d, "period": "2026-01", "infected": 0, "deaths": 0} for d in DIVISIONS], source="unit-test")
    assert (res.inserted, res.rejected) == (8, 0)
    second = loaded.run_forecast()
    assert second.status == "succeeded" and second.run_id > first.run_id
    after = {f["division_id"]: f for f in loaded.latest_forecast()["forecasts"]}
    assert all(f["origin_month"] == "2026-01-01" and f["target_month"] == "2026-02-01" for f in after.values())
    expected = {d for d in DIVISIONS if before[d] != after[d]["risk_level"]}
    assert expected, "zero-case month should lower risk somewhere"
    assert {c["division"] for c in second.risk_changes} == expected
    pending = loaded.pending_risk_changes()
    assert {p["division_id"] for p in pending} == expected and all(p["previous_level"] != p["new_level"] for p in pending)
    loaded.mark_alerts_dispatched([p["id"] for p in pending])
    assert loaded.pending_risk_changes() == []
    with loaded.db.transaction() as s:    # origins stay distinguishable
        assert repo.count_monthly(s) == {"csv_import": 576, "live_ingest": 8}


def test_failed_run_keeps_previous_forecast(loaded, tmp_path):
    ok = loaded.run_forecast()
    empty = Settings(**{**loaded.settings.__dict__, "model_dir": tmp_path / "no_models"})
    from dengueguard_ml.services import DengueMLService
    broken = DengueMLService(loaded.db, empty)
    r = broken.run_forecast()
    assert r.status == "failed" and "showing last forecast" in r.message
    assert loaded.latest_forecast()["id"] == ok.run_id          # previous forecast still served
    with loaded.db.transaction() as s:
        assert s.query_one("SELECT status FROM ml_forecast_runs WHERE id = ?", (r.run_id,))["status"] == "failed"


def test_partial_run_when_one_division_has_no_data(service):
    df = pd.read_excel(MONTHLY_FILE)
    service.import_monthly_file(MONTHLY_FILE)
    with service.db.transaction() as s:
        s.execute("DELETE FROM ml_dengue_monthly WHERE division_id = 'sylhet'")
    r = service.run_forecast()
    assert r.status == "partial" and (r.n_ok, r.n_unavailable) == (7, 1)
    f = {x["division_id"]: x for x in service.latest_forecast()["forecasts"]}
    assert f["sylhet"]["status"] == "unavailable" and f["sylhet"]["reason"] and f["dhaka"]["status"] == "ok"
    fe = service.latest_forecast_frontend()
    assert fe["unavailableDivisions"] == ["sylhet"]


def test_frontend_shape(loaded):
    loaded.run_forecast()
    fe = loaded.latest_forecast_frontend()
    assert len(fe["days"]) == 7 and fe["days"][0] == "2026-01-01" and fe["granularity"] == "monthly"
    assert len(fe["forecasts"]) == 7 * 8
    required = {"forecastId", "divisionId", "targetDate", "predictedCases", "riskLevel", "generatedAt"}  # Forecast in types.ts
    for f in fe["forecasts"]:
        assert required <= set(f) and f["riskLevel"] in {"low", "medium", "high"} and f["derivedFromMonthly"] is True
    json.dumps(fe)


def test_frontend_types_still_match_if_repo_present():
    from conftest import ML_ROOT
    ts = ML_ROOT.parent / "src" / "api" / "types.ts"
    if not ts.is_file():
        pytest.skip("frontend src/api/types.ts not present")
    text = ts.read_text(encoding="utf-8")
    block = text[text.index("export interface Forecast {"):].split("}")[0]
    for key in ("forecastId", "divisionId", "targetDate", "predictedCases", "riskLevel", "generatedAt"):
        assert key in block


# ----------------------------------------------------------------------------- ingestion
def test_normalize_records_accepts_and_rejects():
    good, bad = normalize_records([
        {"division": "Dhaka", "period": "2026-02", "infected": 5, "humidity": 0.8},
        {"division": "dhaka", "year": 2026, "month": "March", "infected": 7},
        {"division": "narnia", "period": "2026-02", "infected": 1},
        {"division": "khulna", "period": "2026-02", "infected": -3},
        {"division": "khulna", "period": "2026-02", "infected": 3, "humidity": 4},
        {"division": "khulna", "period": "2999-01", "infected": 3},
        {"division": "sylhet", "period": "2026-02", "infected": 5, "deaths": 9},
        "not a dict",
    ])
    assert len(good) == 2 and len(bad) == 6
    assert list(good.period.dt.strftime("%Y-%m")) == ["2026-02", "2026-03"]


def test_ingest_rejects_are_logged_not_fatal(loaded):
    r = loaded.ingest_records([{"division": "dhaka", "period": "2026-01", "infected": 3}, {"division": "x"}])
    assert (r.inserted, r.rejected) == (1, 1) and r.errors
    with loaded.db.transaction() as s:
        b = repo.list_batches(s, 1)[0]
    assert b["rejected"] == 1 and b["record_origin"] == "live_ingest"


class _Handler(BaseHTTPRequestHandler):
    def do_GET(self):  # noqa: N802
        if self.headers.get("Authorization") != "Bearer secret":
            self.send_response(401); self.end_headers(); return
        body = json.dumps({"records": [{"division": "rangpur", "period": "2026-01", "infected": 11}]}).encode()
        self.send_response(200); self.send_header("Content-Type", "application/json"); self.end_headers()
        self.wfile.write(body)

    def log_message(self, *a):
        pass


def test_live_source_pull_against_local_server(loaded):
    srv = HTTPServer(("127.0.0.1", 0), _Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        url = f"http://127.0.0.1:{srv.server_port}/monthly"
        r = loaded.pull_live(HttpJsonSource(url, token="secret"))
        assert (r.inserted, r.rejected) == (1, 0)
        with pytest.raises(LiveSourceError):
            HttpJsonSource(url, token="wrong").fetch()
    finally:
        srv.shutdown()


def test_live_source_not_configured(loaded):
    with pytest.raises(LiveSourceNotConfigured):
        loaded.pull_live()


# ----------------------------------------------------------------------------- clinical
@pytest.fixture(scope="module")
def clinical_model(tmp_path_factory):
    if not CLINICAL_FILE.is_file():
        pytest.skip("repo data/dataset.csv not found")
    df = clin.load_clinical_dataset(CLINICAL_FILE)
    return clin.train_clinical_model(df, seed=42)


def test_clinical_model_honest_protocol(clinical_model):
    r = clinical_model.report
    assert r["n_train"] + r["n_test"] == 1000
    assert not set(clin.SEROLOGY) & set(r["features_used"])          # no label leakage
    assert r["test_metrics"]["roc_auc"] <= r["leakage_ablation_with_serology"]["test_metrics"]["roc_auc"] + 1e-9
    assert r["test_metrics"]["accuracy"] > r["majority_baseline_accuracy"]


def test_clinical_predict_and_invalid_input(clinical_model):
    p = clin.ClinicalScreeningPredictor(clinical_model.payload, {"version": clinical_model.version})
    rec = dict(gender="female", age=30, area="mirpur", area_type="developed", house_type="building",
               fever_duration_days=5, body_temperature_c=39.2, platelet_count=70000, wbc_count=3000,
               joint_pain="severe", headache=1, retro_orbital_pain=1, myalgia=1, rash=1)
    out = p.predict(rec)
    assert out["ok"] and 0 <= out["probability_positive"] <= 1 and out["not_a_diagnosis"] is True
    assert not p.predict({**rec, "age": 400})["ok"]
    assert not p.predict({**rec, "gender": "robot"})["ok"]
    assert not p.predict({k: v for k, v in rec.items() if k != "age"})["ok"]
    assert not p.predict({**rec, "platelet_count": "abc"})["ok"]


def test_clinical_validation_rejects_bad_rows():
    from dengueguard_ml.loading import DataValidationError
    from conftest import CLINICAL_FILE
    if not CLINICAL_FILE.is_file():
        pytest.skip("repo data/dataset.csv not found")
    raw = pd.read_csv(CLINICAL_FILE)
    raw.loc[0, "Age"] = 999
    with pytest.raises(DataValidationError):
        clin.clean_clinical(raw)
    raw = pd.read_csv(CLINICAL_FILE); raw.loc[0, "Gender"] = "Alien"
    with pytest.raises(DataValidationError):
        clin.clean_clinical(raw)


def test_clinical_service_import(service):
    if not CLINICAL_FILE.is_file():
        pytest.skip("repo data/dataset.csv not found")
    r = service.import_clinical_file(CLINICAL_FILE)
    assert r.inserted == 1000
