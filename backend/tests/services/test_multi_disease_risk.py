from datetime import UTC, date, datetime

from app.models.enums import Disease, ForecastBasis, RiskLevel, TrendDirection
from app.models.forecast import Forecast
from app.services.multi_disease_risk import build_division_disease_summary


def _forecast(division_id: str, risk_level: RiskLevel) -> Forecast:
    return Forecast(
        forecast_run_id="run-1", division_id=division_id, target_date=date(2026, 12, 1),
        predicted_cases=10, risk_level=risk_level, trend=TrendDirection.flat,
        drivers={}, model_version="test", generated_at=datetime.now(UTC),
    )


def test_chikungunya_mirrors_dengue_per_division():
    rows = build_division_disease_summary([
        _forecast("dhaka", RiskLevel.high),
        _forecast("khulna", RiskLevel.low),
    ])
    by_division = {r.division_id: r for r in rows}
    dhaka_chik = next(
        d for d in by_division["dhaka"].diseases if d.disease == Disease.chikungunya
    )
    khulna_chik = next(
        d for d in by_division["khulna"].diseases if d.disease == Disease.chikungunya
    )
    assert dhaka_chik.risk_level == RiskLevel.high
    assert khulna_chik.risk_level == RiskLevel.low
    assert dhaka_chik.basis == ForecastBasis.aedes_risk


def test_malaria_high_only_for_chattogram():
    rows = build_division_disease_summary([
        _forecast("chattogram", RiskLevel.low),  # dengue risk is irrelevant to malaria's row
        _forecast("dhaka", RiskLevel.high),
    ])
    by_division = {r.division_id: r for r in rows}
    chattogram_malaria = next(
        d for d in by_division["chattogram"].diseases if d.disease == Disease.malaria
    )
    dhaka_malaria = next(d for d in by_division["dhaka"].diseases if d.disease == Disease.malaria)
    assert chattogram_malaria.risk_level == RiskLevel.high
    assert dhaka_malaria.risk_level == RiskLevel.low
    assert chattogram_malaria.basis == ForecastBasis.high_risk_area
