from datetime import date

import pytest

from app.models.enums import Disease, ReportValueType
from app.models.lab_reports import LabReport, LabReportValue
from app.services.report_explanations import DISCLAIMER, build_explanation

_FORBIDDEN = [
    "paracetamol", "ibuprofen", "aspirin", "nsaid", "diclofenac", "naproxen",
    "antibiotic", "antimalarial",
]


def _report(**values):
    r = LabReport(test_date=date(2026, 11, 1), lab_name="L")
    r.values = [
        LabReportValue(test_type=t, value=v, unit="x", normal_range_low=0, normal_range_high=100)
        for t, v in values.items()
    ]
    return r


@pytest.mark.parametrize("disease", [Disease.dengue, Disease.chikungunya, Disease.malaria, None])
def test_normal_explanation_has_disclaimer_and_no_medicine_names(disease):
    result = build_explanation(_report(alt=30), {}, disease)
    assert result.urgent is False
    assert result.disclaimer.en == DISCLAIMER["en"]
    blob = result.model_dump_json().lower()
    for word in _FORBIDDEN:
        assert word not in blob


def test_danger_threshold_returns_urgent_instead_of_sections():
    result = build_explanation(_report(platelet_count=10000), {}, None)
    assert result.urgent is True
    assert result.sections == []
    assert result.guidance is None
    assert "hospital" in result.urgent_message.en.lower()


def test_first_report_has_no_change_from_previous():
    result = build_explanation(_report(alt=30), {}, None)
    assert result.sections[0].change_from_previous is None


def test_change_from_previous_is_reported():
    result = build_explanation(_report(alt=45), {ReportValueType.alt: 30}, None)
    assert result.sections[0].change_from_previous == 15
