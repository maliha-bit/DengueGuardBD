import pytest

from app.schemas.lab_reports import LabReportValueWrite


def test_value_write_rejects_inverted_range():
    with pytest.raises(ValueError):
        LabReportValueWrite(
            test_type="alt", value=20, unit="U/L", normal_range_low=56, normal_range_high=7,
        )
