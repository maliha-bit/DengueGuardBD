from datetime import date, datetime
from typing import Any

from pydantic import model_validator

from app.models.enums import Disease, ForecastBasis, ForecastJobStatus, RiskLevel, TrendDirection
from app.schemas.common import CamelModel


class ForecastRead(CamelModel):
    forecast_id: str
    division_id: str
    target_date: date | str
    predicted_cases: int
    risk_level: RiskLevel | str
    generated_at: datetime | str

    @model_validator(mode="before")
    @classmethod
    def _assemble(cls, obj: Any) -> Any:
        if hasattr(obj, "predicted_cases") and not isinstance(obj, dict):
            return {
                "forecast_id": obj.id,
                "division_id": obj.division_id,
                "target_date": obj.target_date,
                "predicted_cases": obj.predicted_cases,
                "risk_level": obj.risk_level,
                "generated_at": obj.generated_at,
            }
        return obj


class ForecastRunDetail(CamelModel):
    """The latest run: all divisions, or one — GET /forecasts/latest, /forecasts/{division}."""

    generated_at: datetime | str
    days: list[date | str]
    forecasts: list[ForecastRead]


class ForecastSummaryItem(CamelModel):
    """One row per division — GET /forecasts/summary."""

    division_id: str
    target_date: date | str
    predicted_cases: int
    risk_level: RiskLevel | str
    trend: TrendDirection | str
    generated_at: datetime | str

    @model_validator(mode="before")
    @classmethod
    def _assemble(cls, obj: Any) -> Any:
        if hasattr(obj, "predicted_cases") and not isinstance(obj, dict):
            return {
                "division_id": obj.division_id,
                "target_date": obj.target_date,
                "predicted_cases": obj.predicted_cases,
                "risk_level": obj.risk_level,
                "trend": obj.trend,
                "generated_at": obj.generated_at,
            }
        return obj


class ForecastRunRead(CamelModel):
    job_id: str
    status: ForecastJobStatus | str
    progress: float
    started_at: datetime | str
    finished_at: datetime | str | None
    triggered_by: str | None

    @model_validator(mode="before")
    @classmethod
    def _assemble(cls, obj: Any) -> Any:
        if hasattr(obj, "progress") and not isinstance(obj, dict):
            return {
                "job_id": obj.id,
                "status": obj.status,
                "progress": obj.progress,
                "started_at": obj.started_at,
                "finished_at": obj.finished_at,
                "triggered_by": obj.triggered_by,
            }
        return obj


class DiseaseRiskRow(CamelModel):
    disease: Disease
    risk_level: RiskLevel | str
    basis: ForecastBasis


class DivisionDiseaseSummary(CamelModel):
    division_id: str
    diseases: list[DiseaseRiskRow]
