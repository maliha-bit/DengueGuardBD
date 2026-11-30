from datetime import UTC, datetime

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.deps import get_current_user
from app.models.health_records import ChecklistProgress
from app.models.user import User
from app.schemas.health_records import ChecklistProgressRead, ChecklistUpdate

router = APIRouter(prefix="/checklist", tags=["checklist"])


async def _get_progress(db: AsyncSession, user_id: str) -> ChecklistProgress | None:
    return (
        await db.execute(select(ChecklistProgress).where(ChecklistProgress.user_id == user_id))
    ).scalar_one_or_none()


@router.get("/me", response_model=ChecklistProgressRead)
async def get_my_checklist(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ChecklistProgressRead:
    progress = await _get_progress(db, current_user.id)
    if progress is None:
        return ChecklistProgressRead(checked=[], updated_at=None)
    return ChecklistProgressRead.model_validate(progress)


@router.put("/me", response_model=ChecklistProgressRead)
async def update_my_checklist(
    payload: ChecklistUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ChecklistProgressRead:
    progress = await _get_progress(db, current_user.id)
    now = datetime.now(UTC)
    if progress is None:
        progress = ChecklistProgress(
            user_id=current_user.id, checked=payload.checked, updated_at=now
        )
        db.add(progress)
    else:
        progress.checked = payload.checked
        progress.updated_at = now
    await db.commit()
    return ChecklistProgressRead.model_validate(progress)
