from datetime import date, datetime
from typing import Any

from pydantic import model_validator

from app.models.enums import RangeStatus, ReportValueCategory, ReportValueType
from app.schemas.common import CamelModel, LocalizedText


class LabReportValueWrite(CamelModel):
    test_type: ReportValueType
    value: float
    unit: str
    normal_range_low: float
    normal_range_high: float

    @model_validator(mode="after")
    def _range_is_ordered(self) -> "LabReportValueWrite":
        if self.normal_range_low > self.normal_range_high:
            raise ValueError("normal_range_low must be <= normal_range_high")
        return self


class LabReportValueRead(CamelModel):
    value_id: str
    test_type: ReportValueType
    value: float
    unit: str
    normal_range_low: float
    normal_range_high: float

    @model_validator(mode="before")
    @classmethod
    def _assemble(cls, obj: Any) -> Any:
        if hasattr(obj, "test_type") and not isinstance(obj, dict):
            return {
                "value_id": obj.id,
                "test_type": obj.test_type,
                "value": obj.value,
                "unit": obj.unit,
                "normal_range_low": obj.normal_range_low,
                "normal_range_high": obj.normal_range_high,
            }
        return obj


class LabReportRead(CamelModel):
    report_id: str
    test_date: date | str
    lab_name: str
    original_filename: str
    content_type: str
    size_bytes: int
    created_at: datetime | str
    values: list[LabReportValueRead]

    @model_validator(mode="before")
    @classmethod
    def _assemble(cls, obj: Any) -> Any:
        if hasattr(obj, "storage_key") and not isinstance(obj, dict):
            return {
                "report_id": obj.id,
                "test_date": obj.test_date,
                "lab_name": obj.lab_name,
                "original_filename": obj.original_filename,
                "content_type": obj.content_type,
                "size_bytes": obj.size_bytes,
                "created_at": obj.created_at,
                "values": obj.values,
            }
        return obj


class DownloadLinkRead(CamelModel):
    download_url: str
    expires_at: datetime


class TrendPoint(CamelModel):
    report_id: str
    test_date: date | str
    value: float
    status: RangeStatus
    change_from_previous: float | None


class TrendSeries(CamelModel):
    test_type: ReportValueType
    unit: str
    normal_range_low: float
    normal_range_high: float
    points: list[TrendPoint]


class TrendGroup(CamelModel):
    category: ReportValueCategory
    series: list[TrendSeries]


class ReportExplanationSection(CamelModel):
    test_type: ReportValueType
    category: ReportValueCategory
    status: RangeStatus
    change_from_previous: float | None
    text: LocalizedText


class ReportExplanationRead(CamelModel):
    report_id: str
    urgent: bool
    urgent_message: LocalizedText | None
    sections: list[ReportExplanationSection]
    guidance: LocalizedText | None
    disclaimer: LocalizedText
