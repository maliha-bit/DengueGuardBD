from app.models.lab_reports import LabReport, LabReportValue


def test_lab_report_user_fk():
    fk_targets = {fk.target_fullname for fk in LabReport.__table__.foreign_keys}
    assert "users.id" in fk_targets


def test_lab_report_value_fk_to_report():
    fk_targets = {fk.target_fullname for fk in LabReportValue.__table__.foreign_keys}
    assert "lab_reports.id" in fk_targets
