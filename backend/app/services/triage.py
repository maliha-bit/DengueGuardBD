"""Symptom-checker rules (UC14), ported 1:1 from src/features/triage/rules.ts so the
frontend and backend reach the same outcome for the same answers. Rules are checked in
order and the first match wins; anything that matches no rule is "monitor at home".
"""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field

from app.models.enums import (
    AgeGroup,
    Disease,
    FeverDays,
    RiskFactor,
    Symptom,
    TriageOutcome,
    WarningSign,
)

DOCTOR_FEVER_DAYS = {FeverDays.threeToFive, FeverDays.sixPlus}
HIGH_RISK_AGES = {AgeGroup.under5, AgeGroup.senior}
DOCTOR_MIN_SYMPTOMS = 2
DOCTOR_SYMPTOMS = {Symptom.rash}

NEXT_STEPS: dict[TriageOutcome, list[str]] = {
    TriageOutcome.monitor: ["fluids", "paracetamol", "logDaily", "recheck"],
    TriageOutcome.doctor: ["within24h", "test", "fluids", "noNsaids"],
    TriageOutcome.emergency: ["call999", "goNow", "noNsaids", "fluids"],
}

DISCLAIMER: dict[str, str] = {
    "en": "Follows DGHS/WHO guidance. Not a diagnosis.",
    "bn": "DGHS/WHO নির্দেশনা অনুসরণ করে। এটি রোগ নির্ণয় নয়।",
}


@dataclass(frozen=True)
class TriageAnswers:
    disease: Disease
    age_group: AgeGroup
    fever_days: FeverDays
    symptoms: list[Symptom] = field(default_factory=list)
    warning_signs: list[WarningSign] = field(default_factory=list)
    risk_factors: list[RiskFactor] = field(default_factory=list)


def _has_fever(a: TriageAnswers) -> bool:
    return a.fever_days != FeverDays.none


@dataclass(frozen=True)
class TriageRule:
    id: str
    outcome: TriageOutcome
    when: Callable[[TriageAnswers], bool]
    reasons: Callable[[TriageAnswers], list[str]]


TRIAGE_RULES: list[TriageRule] = [
    TriageRule(
        id="warningSign",
        outcome=TriageOutcome.emergency,
        when=lambda a: len(a.warning_signs) > 0,
        reasons=lambda a: [f"warningSign:{s.value}" for s in a.warning_signs],
    ),
    TriageRule(
        id="riskFactorWithFever",
        outcome=TriageOutcome.doctor,
        when=lambda a: _has_fever(a) and len(a.risk_factors) > 0,
        reasons=lambda a: [f"riskFactor:{r.value}" for r in a.risk_factors],
    ),
    TriageRule(
        id="highRiskAgeWithFever",
        outcome=TriageOutcome.doctor,
        when=lambda a: _has_fever(a) and a.age_group in HIGH_RISK_AGES,
        reasons=lambda a: [f"ageGroup:{a.age_group.value}"],
    ),
    TriageRule(
        id="longFever",
        outcome=TriageOutcome.doctor,
        when=lambda a: a.fever_days in DOCTOR_FEVER_DAYS,
        reasons=lambda a: [f"feverDays:{a.fever_days.value}"],
    ),
    TriageRule(
        id="keySymptomWithFever",
        outcome=TriageOutcome.doctor,
        when=lambda a: _has_fever(a) and any(s in DOCTOR_SYMPTOMS for s in a.symptoms),
        reasons=lambda a: [f"symptom:{s.value}" for s in a.symptoms if s in DOCTOR_SYMPTOMS],
    ),
    TriageRule(
        id="manySymptomsWithFever",
        outcome=TriageOutcome.doctor,
        when=lambda a: _has_fever(a) and len(a.symptoms) >= DOCTOR_MIN_SYMPTOMS,
        reasons=lambda a: [f"symptom:{s.value}" for s in a.symptoms],
    ),
]


@dataclass(frozen=True)
class TriageEvaluation:
    outcome: TriageOutcome
    rule_id: str | None
    reasons: list[str]
    next_steps: list[str]


def evaluate_triage(answers: TriageAnswers) -> TriageEvaluation:
    for rule in TRIAGE_RULES:
        if rule.when(answers):
            return TriageEvaluation(
                outcome=rule.outcome,
                rule_id=rule.id,
                reasons=rule.reasons(answers),
                next_steps=NEXT_STEPS[rule.outcome],
            )
    return TriageEvaluation(
        outcome=TriageOutcome.monitor,
        rule_id=None,
        reasons=[],
        next_steps=NEXT_STEPS[TriageOutcome.monitor],
    )
