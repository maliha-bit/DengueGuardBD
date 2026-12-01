from datetime import date

from sqlalchemy import Date, Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base
from app.models.enums import ReportValueType
from app.models.mixins import TimestampMixin, UUIDPkMixin, enum_column


class LabReport(Base, UUIDPkMixin, TimestampMixin):
    __tablename__ = "lab_reports"

    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), index=True)
    storage_key: Mapped[str] = mapped_column(String(255))
    original_filename: Mapped[str] = mapped_column(String(255))
    content_type: Mapped[str] = mapped_column(String(50))
    size_bytes: Mapped[int] = mapped_column(Integer)
    test_date: Mapped[date] = mapped_column(Date)
    lab_name: Mapped[str] = mapped_column(String(150))
    values: Mapped[list["LabReportValue"]] = relationship(
        cascade="all, delete-orphan", lazy="selectin"
    )


class LabReportValue(Base, UUIDPkMixin):
    __tablename__ = "lab_report_values"

    report_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("lab_reports.id", ondelete="CASCADE"), index=True
    )
    test_type: Mapped[ReportValueType] = mapped_column(enum_column(ReportValueType))
    value: Mapped[float] = mapped_column(Float)
    unit: Mapped[str] = mapped_column(String(20))
    normal_range_low: Mapped[float] = mapped_column(Float)
    normal_range_high: Mapped[float] = mapped_column(Float)
