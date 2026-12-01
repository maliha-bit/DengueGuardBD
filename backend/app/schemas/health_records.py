from datetime import date, datetime
from typing import Any

from pydantic import Field, model_validator

from app.models.enums import (
    DISEASE_WARNING_SIGNS,
    AgeGroup,
    BloodGroup,
    Disease,
    FeverDays,
    RiskFactor,
    Symptom,
    TriageOutcome,
    UrineOutput,
    WarningSign,
)
from app.schemas.common import CamelModel, LocalizedText


class TriageResultRead(CamelModel):
    result_id: str
    user_id: str
    disease: Disease | str
    outcome: TriageOutcome | str
    age_group: AgeGroup | str
    fever_days: FeverDays | str
    symptoms: list[str]
    warning_signs: list[str]
    risk_factors: list[str]
    created_at: datetime | str

    @model_validator(mode="before")
    @classmethod
    def _assemble(cls, obj: Any) -> Any:
        if hasattr(obj, "outcome") and not isinstance(obj, dict):
            return {
                "result_id": obj.id,
                "user_id": obj.user_id,
                "disease": obj.disease,
                "outcome": obj.outcome,
                "age_group": obj.age_group,
                "fever_days": obj.fever_days,
                "symptoms": obj.symptoms,
                "warning_signs": obj.warning_signs,
                "risk_factors": obj.risk_factors,
                "created_at": obj.created_at,
            }
        return obj


class TriageAssessRequest(CamelModel):
    disease: Disease = Disease.dengue
    age_group: AgeGroup
    fever_days: FeverDays
    symptoms: list[Symptom] = Field(default_factory=list)
    warning_signs: list[WarningSign] = Field(default_factory=list)
    risk_factors: list[RiskFactor] = Field(default_factory=list)

    @model_validator(mode="after")
    def _warning_signs_match_disease(self) -> "TriageAssessRequest":
        allowed = DISEASE_WARNING_SIGNS[self.disease]
        if any(sign not in allowed for sign in self.warning_signs):
            raise ValueError("warning sign not valid for the selected disease")
        return self


class TriageAssessResponse(CamelModel):
    disease: Disease
    outcome: TriageOutcome
    rule_id: str | None
    reasons: list[str]
    next_steps: list[str]
    disclaimer: LocalizedText
    saved: bool


class FeverLogEntryRead(CamelModel):
    entry_id: str
    user_id: str
    disease: Disease | str
    date: date | str
    temperature_c: float
    fluid_glasses: int
    urine: UrineOutput | str
    warning_signs: list[str]
    warning_flag: bool

    @model_validator(mode="before")
    @classmethod
    def _assemble(cls, obj: Any) -> Any:
        if hasattr(obj, "temperature_c") and not isinstance(obj, dict):
            return {
                "entry_id": obj.id,
                "user_id": obj.user_id,
                "disease": obj.disease,
                "date": obj.date,
                "temperature_c": obj.temperature_c,
                "fluid_glasses": obj.fluid_glasses,
                "urine": obj.urine,
                "warning_signs": obj.warning_signs,
                "warning_flag": len(obj.warning_signs) > 0,
            }
        return obj


class FeverLogEntryWrite(CamelModel):
    disease: Disease = Disease.dengue
    date: date
    temperature_c: float = Field(ge=30.0, le=45.0)
    fluid_glasses: int = Field(ge=0, le=30)
    urine: UrineOutput
    warning_signs: list[WarningSign] = Field(default_factory=list)


class ChecklistProgressRead(CamelModel):
    checked: list[str]
    updated_at: datetime | str | None = None


class ChecklistUpdate(CamelModel):
    checked: list[str]


class HealthProfileRead(CamelModel):
    blood_group: BloodGroup | str | None
    disease_being_treated: Disease | str | None
    updated_at: datetime | str | None

    @model_validator(mode="before")
    @classmethod
    def _assemble(cls, obj: Any) -> Any:
        if hasattr(obj, "blood_group") and not isinstance(obj, dict):
            return {
                "blood_group": obj.blood_group,
                "disease_being_treated": obj.disease_being_treated,
                "updated_at": obj.updated_at,
            }
        return obj


class HealthProfileWrite(CamelModel):
    blood_group: BloodGroup | None = None
    disease_being_treated: Disease | None = None
