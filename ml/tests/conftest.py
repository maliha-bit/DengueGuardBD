import sys
from pathlib import Path

import pandas as pd
import pytest

ML_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ML_ROOT / "src"))

from dengueguard_ml import artifacts  # noqa: E402
from dengueguard_ml.config import Settings  # noqa: E402
from dengueguard_ml.db.connection import Database  # noqa: E402
from dengueguard_ml.loading import load_monthly_dataset  # noqa: E402
from dengueguard_ml.services import DengueMLService  # noqa: E402
from dengueguard_ml.training import train_forecast_model  # noqa: E402

MONTHLY_FILE = ML_ROOT / "data" / "raw" / "dengue_monthly_division.xlsx"
CLINICAL_FILE = ML_ROOT.parent / "data" / "dataset.csv"  # repo copy; tests skip if absent


@pytest.fixture(scope="session")
def history() -> pd.DataFrame:
    return load_monthly_dataset(MONTHLY_FILE)


@pytest.fixture(scope="session")
def trained(history, tmp_path_factory):
    """Train ONCE (about 15 s) and save into a temp model dir."""
    res = train_forecast_model(history, seed=42)
    root = tmp_path_factory.mktemp("models")
    artifacts.save_artifact(root, "forecast", res.version, res.payload, res.metadata)
    return res, root


@pytest.fixture()
def service(tmp_path, trained):
    _, model_root = trained
    st = Settings(database_url=f"sqlite:///{(tmp_path / 't.sqlite3').as_posix()}", model_dir=model_root,
                  report_dir=tmp_path / "reports", seed=42, live_url=None, live_token=None)
    svc = DengueMLService(Database(st.database_url), st)
    svc.init_db()
    return svc
