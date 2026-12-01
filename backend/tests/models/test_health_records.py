from app.models.health_records import ChecklistProgress, FeverLog, HealthProfile, TriageResult


def test_triage_result_user_fk():
    fk_targets = {fk.target_fullname for fk in TriageResult.__table__.foreign_keys}
    assert "users.id" in fk_targets


def test_triage_result_has_disease_column():
    assert "disease" in TriageResult.__table__.columns


def test_checklist_progress_user_unique():
    assert ChecklistProgress.__table__.c.user_id.unique is True


def test_fever_log_user_fk():
    fk_targets = {fk.target_fullname for fk in FeverLog.__table__.foreign_keys}
    assert "users.id" in fk_targets


def test_fever_log_unique_constraint_includes_disease():
    assert "disease" in FeverLog.__table__.columns
    constraint = next(
        c for c in FeverLog.__table__.constraints if c.name == "uq_fever_log_user_date_disease"
    )
    assert {col.name for col in constraint.columns} == {"user_id", "date", "disease"}


def test_health_profile_user_fk_and_unique():
    fk_targets = {fk.target_fullname for fk in HealthProfile.__table__.foreign_keys}
    assert "users.id" in fk_targets
    assert HealthProfile.__table__.c.user_id.unique is True
