import numpy as np
import pandas as pd
import pytest

from dengueguard_ml import features as F
from dengueguard_ml import risk
from dengueguard_ml.constants import DIVISIONS
from dengueguard_ml.loading import (DataValidationError, clean_monthly, load_monthly_dataset, raise_if_invalid,
                                    validate_monthly)

from conftest import MONTHLY_FILE


def test_dataset_loads_cleanly(history):
    assert history.shape == (576, 12)
    assert set(history.division) == set(DIVISIONS)          # 'Dhaka ' trailing space fixed, 8 divisions
    assert history.year.min() == 2020 and history.year.max() == 2025
    assert history[["infected", "temperature_c", "humidity", "pressure_mbar"]].notna().all().all()
    assert history.humidity.between(0, 1).all()
    assert validate_monthly(history, require_complete_grid=True).ok


def test_missing_file_gives_clear_error(tmp_path):
    with pytest.raises(FileNotFoundError, match="Monthly dataset not found"):
        load_monthly_dataset(tmp_path / "nope.xlsx")


@pytest.mark.parametrize("mutate,msg", [
    (lambda d: d.assign(infected=d.infected.where(d.index != 0, -5)), "negative"),
    (lambda d: pd.concat([d, d.iloc[[0]]]), "duplicate"),
    (lambda d: d.assign(division=d.division.where(d.index != 0, "atlantis")), "unknown divisions"),
    (lambda d: d.assign(humidity=d.humidity.where(d.index != 0, 3.0)), "humidity"),
])
def test_validation_catches_bad_data(history, mutate, msg):
    rep = validate_monthly(mutate(history.copy()))
    assert not rep.ok and any(msg in i for i in rep.issues)
    with pytest.raises(DataValidationError):
        raise_if_invalid(rep)


def test_clean_requires_columns():
    with pytest.raises(DataValidationError):
        clean_monthly(pd.DataFrame({"foo": [1]}))


def test_features_have_no_lookahead(history):
    """Changing FUTURE months must not change the features of an earlier origin month."""
    base = F.build_frame(history)
    h2 = history.copy()
    cutoff = pd.Timestamp("2024-06-01")
    h2.loc[h2.period > cutoff, ["infected", "deaths", "temperature_c", "humidity"]] *= 7
    alt = F.build_frame(h2)
    a = base[base.origin <= cutoff].set_index(["division", "origin"])[F.NUMERIC_FEATURES]
    b = alt[alt.origin <= cutoff].set_index(["division", "origin"])[F.NUMERIC_FEATURES]
    pd.testing.assert_frame_equal(a, b)


def test_target_is_next_month(history):
    tf = F.training_frame(history)
    row = tf.iloc[100]
    actual = history[(history.division == row.division) & (history.period == row.target_period)].infected.iloc[0]
    assert actual == row.target
    assert (tf.target_period == tf.origin + pd.offsets.MonthBegin(1)).all()


def test_time_split_is_chronological(history):
    from dengueguard_ml.training import TRAIN_END, TEST_YEAR
    tf = F.training_frame(history)
    train = tf[tf.target_period <= TRAIN_END]
    test = tf[tf.target_period.dt.year == TEST_YEAR]
    assert train.target_period.max() < test.target_period.min()
    assert len(test) == 96


def test_risk_thresholds_and_classes(history):
    th = risk.fit_thresholds(history[history.period <= "2023-12-01"])
    assert set(th) == set(DIVISIONS)
    for d in th.values():
        assert d["high_min"] > d["medium_min"]
    t = {"medium_min": 10.0, "high_min": 100.0}
    assert [risk.classify(x, t) for x in (0, 9.9, 10, 99, 100, 5000)] == ["low", "low", "medium", "medium", "high", "high"]


def test_trend():
    assert risk.trend(100, 50) == "up"
    assert risk.trend(20, 50) == "down"
    assert risk.trend(52, 50) == "stable"
    assert risk.trend(2, 0) == "stable"     # tiny absolute change ignored
