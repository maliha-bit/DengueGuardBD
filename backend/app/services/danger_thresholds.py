"""Danger-threshold rules for lab report values (FR45). These five numbers are a first-pass
safety net, not clinical guidance, and must be reviewed and confirmed by a licensed doctor
before being relied on for real patient-safety decisions.
"""
from app.models.enums import ReportValueType
from app.models.lab_reports import LabReport

PLATELET_CRITICAL_LOW = 20_000.0
PLATELET_DROP_RATIO = 0.5
HAEMATOCRIT_RISE_RATIO = 0.2
LIVER_ENZYME_CRITICAL = 1000.0
CREATININE_CRITICAL = 2.0

PLATELET_LOW = "platelet_low"
PLATELET_DROP = "platelet_drop"
HAEMATOCRIT_RISE = "haematocrit_rise"
LIVER_ENZYME_HIGH = "liver_enzyme_high"
CREATININE_HIGH = "creatinine_high"


def previous_values(reports: list[LabReport], before: LabReport) -> dict[ReportValueType, float]:
    """Most recent value per test type from reports earlier than `before` (sparse lookup — a
    report that doesn't measure a type is skipped for that type, same rule as report_trends.py).
    """
    earlier = sorted(
        (
            r
            for r in reports
            if r is not before
            and (r.test_date, r.created_at) < (before.test_date, before.created_at)
        ),
        key=lambda r: (r.test_date, r.created_at),
    )
    result: dict[ReportValueType, float] = {}
    for report in earlier:
        for value in report.values:
            result[value.test_type] = value.value
    return result


def check_danger(report: LabReport, previous: dict[ReportValueType, float]) -> list[str]:
    flags: list[str] = []
    by_type = {value.test_type: value.value for value in report.values}

    platelet = by_type.get(ReportValueType.platelet_count)
    if platelet is not None:
        if platelet < PLATELET_CRITICAL_LOW:
            flags.append(PLATELET_LOW)
        previous_platelet = previous.get(ReportValueType.platelet_count)
        if previous_platelet and platelet <= previous_platelet * (1 - PLATELET_DROP_RATIO):
            flags.append(PLATELET_DROP)

    haematocrit = by_type.get(ReportValueType.haematocrit)
    if haematocrit is not None:
        previous_haematocrit = previous.get(ReportValueType.haematocrit)
        rise_threshold = (
            previous_haematocrit and previous_haematocrit * (1 + HAEMATOCRIT_RISE_RATIO)
        )
        if rise_threshold and haematocrit >= rise_threshold:
            flags.append(HAEMATOCRIT_RISE)

    if by_type.get(ReportValueType.alt, 0) >= LIVER_ENZYME_CRITICAL or (
        by_type.get(ReportValueType.ast, 0) >= LIVER_ENZYME_CRITICAL
    ):
        flags.append(LIVER_ENZYME_HIGH)

    if by_type.get(ReportValueType.creatinine, 0) > CREATININE_CRITICAL:
        flags.append(CREATININE_HIGH)

    return flags
