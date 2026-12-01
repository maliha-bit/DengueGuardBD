import pytest

from app.models.enums import (
    DISEASE_WARNING_SIGNS,
    AgeGroup,
    Disease,
    FeverDays,
    RiskFactor,
    Symptom,
    TriageOutcome,
    WarningSign,
)
from app.services.triage import TriageAnswers, evaluate_triage


def test_disease_warning_signs_cover_three_diseases():
    assert set(DISEASE_WARNING_SIGNS) == {Disease.dengue, Disease.chikungunya, Disease.malaria}
    assert DISEASE_WARNING_SIGNS[Disease.chikungunya] == [
        WarningSign.severe_joint_pain,
        WarningSign.high_fever,
        WarningSign.rash,
        WarningSign.confusion,
    ]
    assert DISEASE_WARNING_SIGNS[Disease.malaria] == [
        WarningSign.chills_and_high_fever,
        WarningSign.confusion,
        WarningSign.low_urine,
        WarningSign.recent_travel_chattogram_hills,
    ]


def _answers(**overrides) -> TriageAnswers:
    base = {
        "disease": Disease.dengue,
        "age_group": AgeGroup.adult,
        "fever_days": FeverDays.oneToTwo,
        "symptoms": [],
        "warning_signs": [],
        "risk_factors": [],
    }
    base.update(overrides)
    return TriageAnswers(**base)


@pytest.mark.parametrize("sign", list(WarningSign))
def test_warning_sign_gives_emergency_outcome(sign):
    result = evaluate_triage(_answers(warning_signs=[sign]))
    assert result.outcome == TriageOutcome.emergency
    assert result.rule_id == "warningSign"


def test_warning_sign_wins_even_without_fever_or_other_symptoms():
    result = evaluate_triage(
        _answers(fever_days=FeverDays.none, warning_signs=[WarningSign.low_urine])
    )
    assert result.outcome == TriageOutcome.emergency


def test_warning_sign_wins_over_every_doctor_reason():
    result = evaluate_triage(
        _answers(
            age_group=AgeGroup.senior,
            fever_days=FeverDays.sixPlus,
            symptoms=[Symptom.rash, Symptom.headache],
            risk_factors=[RiskFactor.pregnancy],
            warning_signs=[WarningSign.bleeding, WarningSign.vomiting],
        )
    )
    assert result.outcome == TriageOutcome.emergency


def test_early_fever_with_no_or_one_symptom_is_monitor():
    assert evaluate_triage(_answers()).outcome == TriageOutcome.monitor
    assert (
        evaluate_triage(_answers(symptoms=[Symptom.headache])).outcome == TriageOutcome.monitor
    )


def test_no_fever_and_no_warning_signs_is_monitor():
    result = evaluate_triage(
        _answers(fever_days=FeverDays.none, symptoms=[Symptom.headache, Symptom.body_ache])
    )
    assert result.outcome == TriageOutcome.monitor


def test_fever_for_three_days_or_more_is_doctor():
    result = evaluate_triage(_answers(fever_days=FeverDays.threeToFive))
    assert result.outcome == TriageOutcome.doctor
    assert result.rule_id == "longFever"
    assert evaluate_triage(_answers(fever_days=FeverDays.sixPlus)).outcome == TriageOutcome.doctor


def test_risk_factor_with_fever_is_doctor():
    result = evaluate_triage(_answers(risk_factors=[RiskFactor.pregnancy]))
    assert result.rule_id == "riskFactorWithFever"
    result = evaluate_triage(_answers(risk_factors=[RiskFactor.chronic_illness]))
    assert result.outcome == TriageOutcome.doctor


def test_risk_factor_without_fever_is_not_by_itself_a_reason_to_book():
    result = evaluate_triage(
        _answers(fever_days=FeverDays.none, risk_factors=[RiskFactor.pregnancy])
    )
    assert result.outcome == TriageOutcome.monitor


def test_high_risk_age_with_fever_is_doctor():
    assert evaluate_triage(_answers(age_group=AgeGroup.under5)).rule_id == "highRiskAgeWithFever"
    assert evaluate_triage(_answers(age_group=AgeGroup.senior)).outcome == TriageOutcome.doctor
    assert evaluate_triage(_answers(age_group=AgeGroup.child)).outcome == TriageOutcome.monitor


def test_rash_with_fever_is_doctor():
    result = evaluate_triage(_answers(symptoms=[Symptom.rash]))
    assert result.rule_id == "keySymptomWithFever"


def test_two_or_more_dengue_symptoms_with_fever_is_doctor():
    result = evaluate_triage(_answers(symptoms=[Symptom.headache, Symptom.eye_pain]))
    assert result.outcome == TriageOutcome.doctor
    assert result.rule_id == "manySymptomsWithFever"


def test_monitor_outcome_has_no_reasons():
    result = evaluate_triage(_answers())
    assert result.reasons == []
    assert result.rule_id is None


def test_next_steps_are_attached_per_outcome():
    assert evaluate_triage(_answers()).next_steps == [
        "fluids",
        "paracetamol",
        "logDaily",
        "recheck",
    ]
    doctor = evaluate_triage(_answers(fever_days=FeverDays.threeToFive))
    assert doctor.next_steps == ["within24h", "test", "fluids", "noNsaids"]
    emergency = evaluate_triage(_answers(warning_signs=[WarningSign.bleeding]))
    assert emergency.next_steps == ["call999", "goNow", "noNsaids", "fluids"]
