from datetime import UTC, datetime

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.deps import optional_user
from app.models.health_records import TriageResult
from app.models.user import User
from app.schemas.health_records import TriageAssessRequest, TriageAssessResponse
from app.services.triage import DISCLAIMER, TriageAnswers, evaluate_triage

router = APIRouter(prefix="/triage", tags=["triage"])


@router.post("/assess", response_model=TriageAssessResponse)
async def assess(
    payload: TriageAssessRequest,
    current_user: User | None = Depends(optional_user),
    db: AsyncSession = Depends(get_db),
) -> TriageAssessResponse:
    answers = TriageAnswers(
        disease=payload.disease,
        age_group=payload.age_group,
        fever_days=payload.fever_days,
        symptoms=payload.symptoms,
        warning_signs=payload.warning_signs,
        risk_factors=payload.risk_factors,
    )
    evaluation = evaluate_triage(answers)

    saved = False
    if current_user is not None:
        db.add(
            TriageResult(
                user_id=current_user.id,
                disease=payload.disease,
                outcome=evaluation.outcome,
                age_group=payload.age_group,
                fever_days=payload.fever_days,
                symptoms=[s.value for s in payload.symptoms],
                warning_signs=[s.value for s in payload.warning_signs],
                risk_factors=[r.value for r in payload.risk_factors],
                created_at=datetime.now(UTC),
            )
        )
        await db.commit()
        saved = True

    return TriageAssessResponse(
        disease=payload.disease,
        outcome=evaluation.outcome,
        rule_id=evaluation.rule_id,
        reasons=evaluation.reasons,
        next_steps=evaluation.next_steps,
        disclaimer=DISCLAIMER,
        saved=saved,
    )
