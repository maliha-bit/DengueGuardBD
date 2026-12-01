from app.models.enums import (
    REPORT_VALUE_CATEGORY,
    RangeStatus,
    ReportValueCategory,
    ReportValueType,
)
from app.models.lab_reports import LabReport
from app.schemas.lab_reports import TrendGroup, TrendPoint, TrendSeries

_CATEGORY_ORDER = [
    ReportValueCategory.blood, ReportValueCategory.liver, ReportValueCategory.kidney,
]


def _status(value: float, low: float, high: float) -> RangeStatus:
    if value > high:
        return RangeStatus.above
    if value < low:
        return RangeStatus.below
    return RangeStatus.within


def build_trends(reports: list[LabReport]) -> list[TrendGroup]:
    by_type: dict[ReportValueType, list[tuple[LabReport, object]]] = {}
    for report in sorted(reports, key=lambda r: r.test_date):
        for value in report.values:
            by_type.setdefault(value.test_type, []).append((report, value))

    groups: list[TrendGroup] = []
    for category in _CATEGORY_ORDER:
        series_list: list[TrendSeries] = []
        for test_type in ReportValueType:
            if REPORT_VALUE_CATEGORY[test_type] != category:
                continue
            entries = by_type.get(test_type)
            if not entries:
                continue
            points: list[TrendPoint] = []
            previous_value: float | None = None
            for report, value in entries:
                change = None if previous_value is None else value.value - previous_value
                status = _status(value.value, value.normal_range_low, value.normal_range_high)
                points.append(
                    TrendPoint(
                        report_id=report.id or "",
                        test_date=report.test_date,
                        value=value.value,
                        status=status,
                        change_from_previous=change,
                    )
                )
                previous_value = value.value
            latest_value = entries[-1][1]
            series_list.append(
                TrendSeries(
                    test_type=test_type,
                    unit=latest_value.unit,
                    normal_range_low=latest_value.normal_range_low,
                    normal_range_high=latest_value.normal_range_high,
                    points=points,
                )
            )
        if series_list:
            groups.append(TrendGroup(category=category, series=series_list))
    return groups
