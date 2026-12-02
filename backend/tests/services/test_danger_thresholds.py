from datetime import date, datetime

from app.models.enums import ReportValueType
from app.models.lab_reports import LabReport, LabReportValue
from app.services.danger_thresholds import (
    CREATININE_HIGH,
    HAEMATOCRIT_RISE,
    LIVER_ENZYME_HIGH,
    PLATELET_DROP,
    PLATELET_LOW,
    check_danger,
    previous_values,
)


def _report(test_date, **values):
    r = LabReport(test_date=test_date, lab_name="L", created_at=datetime(2026, 1, 1))
    r.values = [
        LabReportValue(test_type=t, value=v, unit="x", normal_range_low=0, normal_range_high=0)
        for t, v in values.items()
    ]
    return r


def test_platelet_below_20000_triggers():
    r = _report(date(2026, 11, 1), platelet_count=15000)
    assert PLATELET_LOW in check_danger(r, {})


def test_platelet_drop_50_percent_since_previous_triggers():
    r = _report(date(2026, 11, 1), platelet_count=90000)
    assert PLATELET_DROP in check_danger(r, {ReportValueType.platelet_count: 200000})


def test_haematocrit_rise_20_percent_triggers():
    r = _report(date(2026, 11, 1), haematocrit=49)
    assert HAEMATOCRIT_RISE in check_danger(r, {ReportValueType.haematocrit: 40})


def test_alt_or_ast_above_1000_triggers():
    assert LIVER_ENZYME_HIGH in check_danger(_report(date(2026, 11, 1), alt=1200), {})
    assert LIVER_ENZYME_HIGH in check_danger(_report(date(2026, 11, 1), ast=1500), {})


def test_creatinine_above_2_triggers():
    assert CREATININE_HIGH in check_danger(_report(date(2026, 11, 1), creatinine=2.4), {})


def test_normal_values_trigger_nothing():
    r = _report(date(2026, 11, 1), platelet_count=250000, alt=30, creatinine=0.9)
    assert check_danger(r, {ReportValueType.platelet_count: 260000}) == []


def test_previous_values_skips_a_report_missing_the_type():
    r1 = _report(date(2026, 10, 1), alt=20)
    r2 = _report(date(2026, 10, 15), creatinine=1.0)  # no ALT
    r3 = _report(date(2026, 11, 1), alt=35)
    assert previous_values([r1, r2, r3], r3)[ReportValueType.alt] == 20
