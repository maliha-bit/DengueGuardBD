import pandas as pd
import pytest

from dengueguard_ml.db import repositories as repo
from dengueguard_ml.db.connection import Database, DatabaseError, normalize_url
from dengueguard_ml.db.migrate import migrate
from dengueguard_ml.loading import MONTHLY_COLUMNS


@pytest.fixture()
def db(tmp_path):
    d = Database(f"sqlite:///{(tmp_path / 'x.sqlite3').as_posix()}")
    migrate(d)
    return d


def _row(division="dhaka", period="2025-01-01", infected=10, **kw):
    base = dict(division=division, year=2025, month=1, period=pd.Timestamp(period), infected=infected, deaths=0,
                temperature_c=25.0, humidity=0.7, pressure_mbar=1010.0, pollution=None, density=None, class_label=None)
    base.update(kw)
    return pd.DataFrame([base], columns=MONTHLY_COLUMNS)


def test_init_creates_tables_and_is_idempotent(db):
    with db.transaction() as s:
        names = {r["name"] for r in s.query("SELECT name FROM sqlite_master WHERE type='table'")}
    assert {"ml_dengue_monthly", "ml_clinical_cases", "ml_model_versions", "ml_forecast_runs", "ml_forecasts",
            "ml_risk_changes", "ml_risk_thresholds", "ml_ingest_batches"} <= names
    assert migrate(db) == []          # second call applies nothing
    assert db.ping()


def test_insert_retrieve_update(db):
    with db.transaction() as s:
        assert repo.upsert_monthly(s, _row(), origin="manual") == (1, 0)
    with db.transaction() as s:
        assert repo.upsert_monthly(s, _row(infected=99), origin="live_ingest", provisional=True) == (0, 1)
        assert repo.update_monthly_cases(s, "dhaka", "2025-01-01", infected=123, deaths=2)
        assert not repo.update_monthly_cases(s, "dhaka", "1999-01-01", infected=1)
    with db.transaction() as s:
        rows = repo.get_monthly(s, "dhaka")
        assert len(rows) == 1 and rows[0]["infected"] == 123 and rows[0]["deaths"] == 2
        assert rows[0]["record_origin"] == "live_ingest" and rows[0]["is_provisional"] == 1
        h = repo.history_frame(s, divisions=["dhaka"])
        assert list(h.columns)[:3] == ["division", "period", "infected"] and h.period.iloc[0] == pd.Timestamp("2025-01-01")


def test_rollback_on_error_leaves_nothing(db):
    with pytest.raises(RuntimeError):
        with db.transaction() as s:
            repo.upsert_monthly(s, _row(), origin="manual")
            raise RuntimeError("boom")
    with db.transaction() as s:
        assert repo.count_monthly(s) == {}


def test_constraint_violation_rolls_back_whole_batch(db):
    bad = pd.concat([_row(), _row(division="atlantis", period="2025-02-01")])
    with pytest.raises(DatabaseError):
        with db.transaction() as s:
            repo.upsert_monthly(s, bad, origin="manual")
    with db.transaction() as s:
        assert repo.count_monthly(s) == {}          # first (valid) row was rolled back too


def test_negative_cases_rejected_by_db(db):
    with pytest.raises(DatabaseError):
        with db.transaction() as s:
            s.execute("INSERT INTO ml_dengue_monthly (division_id, period, infected, record_origin, ingested_at, updated_at) "
                      "VALUES ('dhaka','2025-01-01',-1,'manual','x','x')")


def test_data_persists_across_connections(tmp_path):
    url = f"sqlite:///{(tmp_path / 'p.sqlite3').as_posix()}"
    d1 = Database(url); migrate(d1)
    with d1.transaction() as s:
        repo.upsert_monthly(s, _row(), origin="csv_import")
    d2 = Database(url)                              # brand-new object, same file
    with d2.transaction() as s:
        assert repo.count_monthly(s) == {"csv_import": 1}


def test_origins_are_kept_apart(db):
    with db.transaction() as s:
        repo.upsert_monthly(s, _row(period="2025-01-01"), origin="csv_import")
        repo.upsert_monthly(s, _row(period="2025-02-01"), origin="live_ingest", provisional=True)
        assert repo.count_monthly(s) == {"csv_import": 1, "live_ingest": 1}
        with pytest.raises(ValueError):
            repo.upsert_monthly(s, _row(), origin="bogus")


def test_clinical_import_is_idempotent(db):
    from dengueguard_ml import clinical as clin
    from conftest import CLINICAL_FILE
    if not CLINICAL_FILE.is_file():
        pytest.skip("repo data/dataset.csv not found")
    df = clin.load_clinical_dataset(CLINICAL_FILE)
    with db.transaction() as s:
        assert repo.insert_clinical(s, df) == (1000, 0)
    with db.transaction() as s:
        assert repo.insert_clinical(s, df) == (0, 1000)
        assert len(repo.clinical_frame(s)) == 1000
        assert sum(r["n_cases"] for r in repo.clinical_area_summary(s)) == 1000


def test_model_registry_single_active(db):
    with db.transaction() as s:
        for v in ("v1", "v2"):
            repo.register_model(s, version=v, task="t", algorithm="ridge", trained_at=repo.utcnow(), params={},
                                metrics={"a": 1}, artifact_path="/x", thresholds={"dhaka": {"medium_min": 1, "high_min": 2}})
        assert repo.get_active_model(s, "t")["version"] == "v2"
        assert [m["is_active"] for m in repo.list_models(s, "t")].count(1) == 1


@pytest.mark.parametrize("url,dialect,expect", [
    ("sqlite:///a.db", "sqlite", None),
    ("postgresql://u:p@h/db?sslmode=require", "postgres", "sslmode=require"),
    ("postgresql+asyncpg://u:p@h/db?ssl=require", "postgres", "sslmode=require"),
    ("postgres://u:p@h/db", "postgres", None),
])
def test_url_normalisation(url, dialect, expect):
    d, u = normalize_url(url)
    assert d == dialect and u.startswith(("sqlite", "postgresql://"))
    if expect:
        assert expect in u and "asyncpg" not in u


def test_bad_urls():
    with pytest.raises(DatabaseError):
        normalize_url("")
    with pytest.raises(DatabaseError):
        normalize_url("mysql://x")


def test_postgres_without_driver_gives_clear_error():
    try:
        import psycopg  # noqa: F401
        pytest.skip("psycopg installed")
    except ImportError:
        pass
    with pytest.raises(DatabaseError, match="psycopg"):
        Database("postgresql://u:p@localhost/db").ping() or Database("postgresql://u:p@localhost/db")._connect()
