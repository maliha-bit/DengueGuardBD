from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.deps import get_current_user
from app.models.health_records import FeverLog
from app.models.user import User
from app.schemas.health_records import FeverLogEntryRead, FeverLogEntryWrite

router = APIRouter(prefix="/feverlogs", tags=["feverlogs"])


async def _get_owned_entry(db: AsyncSession, entry_id: str, user_id: str) -> FeverLog | None:
    return (
        await db.execute(
            select(FeverLog).where(FeverLog.id == entry_id, FeverLog.user_id == user_id)
        )
    ).scalar_one_or_none()


@router.get("", response_model=list[FeverLogEntryRead])
async def list_fever_logs(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[FeverLog]:
    rows = (
        await db.execute(
            select(FeverLog)
            .where(FeverLog.user_id == current_user.id)
            .order_by(FeverLog.date.desc())
        )
    ).scalars().all()
    return list(rows)


@router.post("", response_model=FeverLogEntryRead, status_code=201)
async def create_fever_log(
    payload: FeverLogEntryWrite,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> FeverLog:
    entry = FeverLog(
        user_id=current_user.id,
        disease=payload.disease,
        date=payload.date,
        temperature_c=payload.temperature_c,
        fluid_glasses=payload.fluid_glasses,
        urine=payload.urine,
        warning_signs=[s.value for s in payload.warning_signs],
        created_at=datetime.now(UTC),
    )
    db.add(entry)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(409, detail="A fever log entry already exists for this date") from exc
    return entry


@router.put("/{entry_id}", response_model=FeverLogEntryRead)
async def update_fever_log(
    entry_id: str,
    payload: FeverLogEntryWrite,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> FeverLog:
    entry = await _get_owned_entry(db, entry_id, current_user.id)
    if entry is None:
        raise HTTPException(404, detail="Fever log entry not found")
    entry.date = payload.date
    entry.temperature_c = payload.temperature_c
    entry.fluid_glasses = payload.fluid_glasses
    entry.urine = payload.urine
    entry.warning_signs = [s.value for s in payload.warning_signs]
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(409, detail="A fever log entry already exists for this date") from exc
    return entry


@router.delete("/{entry_id}", status_code=204)
async def delete_fever_log(
    entry_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    entry = await _get_owned_entry(db, entry_id, current_user.id)
    if entry is None:
        raise HTTPException(404, detail="Fever log entry not found")
    await db.delete(entry)
    await db.commit()
