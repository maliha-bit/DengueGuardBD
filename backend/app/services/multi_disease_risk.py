from app.models.enums import Disease, ForecastBasis, RiskLevel
from app.models.forecast import Forecast
from app.schemas.forecast import DiseaseRiskRow, DivisionDiseaseSummary

MALARIA_HIGH_RISK_DIVISIONS = {"chattogram"}


def build_division_disease_summary(forecasts: list[Forecast]) -> list[DivisionDiseaseSummary]:
    return [
        DivisionDiseaseSummary(
            division_id=f.division_id,
            diseases=[
                DiseaseRiskRow(
                    disease=Disease.dengue,
                    risk_level=f.risk_level,
                    basis=ForecastBasis.model_forecast,
                ),
                DiseaseRiskRow(
                    disease=Disease.chikungunya,
                    risk_level=f.risk_level,
                    basis=ForecastBasis.aedes_risk,
                ),
                DiseaseRiskRow(
                    disease=Disease.malaria,
                    risk_level=(
                        RiskLevel.high
                        if f.division_id in MALARIA_HIGH_RISK_DIVISIONS
                        else RiskLevel.low
                    ),
                    basis=ForecastBasis.high_risk_area,
                ),
            ],
        )
        for f in forecasts
    ]
