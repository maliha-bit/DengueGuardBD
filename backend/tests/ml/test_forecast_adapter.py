from datetime import UTC, date, datetime

import pytest
from dengueguard_ml.predict import DivisionForecast, ForecastPredictor

from app.ml import forecast_adapter
from app.ml.forecast_adapter import (
    ForecastAdapterError,
    build_forecast_run,
    map_drivers,
    map_trend,
)
from app.models.enums import RiskLevel, TrendDirection

GENERATED_AT = datetime(2026, 11, 30, 10, 0, tzinfo=UTC)
START_DATE = date(2026, 12, 1)


def _ok(division: str, **overrides) -> DivisionForecast:
    defaults = dict(
        division=division, status="ok", predicted_cases=123.4, risk_level="medium",
        trend="up", drivers=[], model_version="fc-test",
    )
    defaults.update(overrides)
    return DivisionForecast(**defaults)


def _unavailable(division: str, reason: str) -> DivisionForecast:
    return DivisionForecast(division=division, status="unavailable", reason=reason)


@pytest.mark.parametrize(
    ("ml_trend", "expected"),
    [("up", TrendDirection.up), ("down", TrendDirection.down), ("stable", TrendDirection.flat)],
)
def test_map_trend_enum_mapping(ml_trend, expected):
    assert map_trend(ml_trend) is expected


def test_map_trend_rejects_unknown_value():
    with pytest.raises(ForecastAdapterError):
        map_trend("sideways")


def test_get_predictor_is_not_cached_across_calls(monkeypatch):
    calls = []
    monkeypatch.setattr(
        ForecastPredictor, "load", classmethod(lambda cls: calls.append(1) or object())
    )
    forecast_adapter.get_predictor()
    forecast_adapter.get_predictor()
    assert len(calls) == 2


def test_map_drivers_keeps_only_our_vocabulary():
    raw = [
        {"factor": "temperature", "value": 28.0, "unit": "celsius",
         "direction": "raises", "weight": "strong"},
        {"factor": "recent_cases", "value": 10.0, "unit": "cases",
         "direction": "raises", "weight": "strong"},
        {"factor": "humidity", "value": 0.8, "unit": "fraction",
         "direction": "lowers", "weight": "weak"},
        {"factor": "pressure", "value": 1010.0, "unit": "mbar",
         "direction": "lowers", "weight": "weak"},
    ]
    out = map_drivers(raw)
    assert set(out) == {"temperature", "humidity"}
    assert out["temperature"]["value"] == 28.0
    assert out["humidity"]["direction"] == "lowers"


def test_build_forecast_run_spreads_one_division_over_seven_days():
    forecasts, ok_divisions, unavailable = build_forecast_run(
        [_ok("dhaka", predicted_cases=100.6, risk_level="high", trend="down")],
        "run-1", START_DATE, GENERATED_AT,
    )
    assert ok_divisions == ["dhaka"]
    assert unavailable == []
    assert len(forecasts) == 7
    assert [f.target_date for f in forecasts] == [date(2026, 12, 1 + i) for i in range(7)]
    assert all(f.division_id == "dhaka" for f in forecasts)
    assert all(f.forecast_run_id == "run-1" for f in forecasts)
    assert all(f.predicted_cases == 101 for f in forecasts)
    assert all(f.risk_level is RiskLevel.high for f in forecasts)
    assert all(f.trend is TrendDirection.down for f in forecasts)
    assert all(f.generated_at == GENERATED_AT for f in forecasts)


def test_build_forecast_run_skips_unavailable_division_without_raising():
    forecasts, ok_divisions, unavailable = build_forecast_run(
        [
            _ok("dhaka"),
            _unavailable("sylhet", "insufficient history"),
        ],
        "run-1", START_DATE, GENERATED_AT,
    )
    assert ok_divisions == ["dhaka"]
    assert unavailable == [("sylhet", "insufficient history")]
    assert len(forecasts) == 7
    assert {f.division_id for f in forecasts} == {"dhaka"}
