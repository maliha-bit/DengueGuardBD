from datetime import date

from app.models.enums import RangeStatus, ReportValueType
from app.models.lab_reports import LabReport, LabReportValue
from app.services.report_trends import build_trends


def _value(test_type, value, low, high):
    return LabReportValue(
        test_type=test_type, value=value, unit="x", normal_range_low=low, normal_range_high=high,
    )


def test_status_within_above_below():
    report = LabReport(test_date=date(2026, 11, 1), lab_name="L")
    report.values = [_value(ReportValueType.alt, 30, 7, 56)]
    groups = build_trends([report])
    liver = next(g for g in groups if g.category.value == "liver")
    point = liver.series[0].points[0]
    assert point.status == RangeStatus.within

    report2 = LabReport(test_date=date(2026, 11, 1), lab_name="L")
    report2.values = [_value(ReportValueType.alt, 90, 7, 56)]
    point2 = build_trends([report2])[0].series[0].points[0]
    assert point2.status == RangeStatus.above


def test_change_from_previous_skips_reports_missing_that_test_type():
    r1 = LabReport(test_date=date(2026, 10, 1), lab_name="L")
    r1.values = [_value(ReportValueType.alt, 20, 7, 56)]
    r2 = LabReport(test_date=date(2026, 10, 15), lab_name="L")  # only kidney, no ALT
    r2.values = [_value(ReportValueType.creatinine, 1.0, 0.6, 1.3)]
    r3 = LabReport(test_date=date(2026, 11, 1), lab_name="L")
    r3.values = [_value(ReportValueType.alt, 35, 7, 56)]

    groups = build_trends([r1, r2, r3])
    liver = next(g for g in groups if g.category.value == "liver")
    alt_points = next(s for s in liver.series if s.test_type.value == "alt").points
    assert alt_points[0].change_from_previous is None
    assert alt_points[1].change_from_previous == 15  # 35 - 20, skipping r2 entirely
