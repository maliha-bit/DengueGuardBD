from app.models.health_records import FeverLog, TriageResult


def test_triage_result_has_disease_column():
    assert "disease" in TriageResult.__table__.columns


def test_fever_log_unique_constraint_includes_disease():
    assert "disease" in FeverLog.__table__.columns
    constraint = next(
        c for c in FeverLog.__table__.constraints if c.name == "uq_fever_log_user_date_disease"
    )
    assert {col.name for col in constraint.columns} == {"user_id", "date", "disease"}
