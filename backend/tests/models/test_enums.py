from app.models.enums import REPORT_VALUE_CATEGORY, Disease, ReportValueCategory, ReportValueType


def test_disease_members():
    assert [d.value for d in Disease] == ["dengue", "chikungunya", "malaria"]


def test_report_value_category_covers_all_nine_types():
    assert set(REPORT_VALUE_CATEGORY) == set(ReportValueType)
    assert REPORT_VALUE_CATEGORY[ReportValueType.platelet_count] == ReportValueCategory.blood
    assert REPORT_VALUE_CATEGORY[ReportValueType.alt] == ReportValueCategory.liver
    assert REPORT_VALUE_CATEGORY[ReportValueType.creatinine] == ReportValueCategory.kidney
