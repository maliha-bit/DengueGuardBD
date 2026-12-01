from datetime import UTC, datetime

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.deps import get_current_user
from app.models.health_records import HealthProfile
from app.models.user import User
from app.schemas.health_records import HealthProfileRead, HealthProfileWrite

router = APIRouter(prefix="/health-profile", tags=["health-profile"])

_EMPTY = {"blood_group": None, "disease_being_treated": None, "updated_at": None}


async def _get_profile(db: AsyncSession, user_id: str) -> HealthProfile | None:
    return (
        await db.execute(select(HealthProfile).where(HealthProfile.user_id == user_id))
    ).scalar_one_or_none()


@router.get("", response_model=HealthProfileRead)
async def get_health_profile(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> HealthProfile | dict:
    profile = await _get_profile(db, current_user.id)
    return profile if profile is not None else _EMPTY


@router.put("", response_model=HealthProfileRead)
async def update_health_profile(
    payload: HealthProfileWrite,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> HealthProfile:
    profile = await _get_profile(db, current_user.id)
    now = datetime.now(UTC)
    if profile is None:
        profile = HealthProfile(user_id=current_user.id, updated_at=now)
        db.add(profile)
    profile.blood_group = payload.blood_group
    profile.disease_being_treated = payload.disease_being_treated
    profile.updated_at = now
    await db.commit()
    return profile
