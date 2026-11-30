from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.models.hospital import Hospital
from app.schemas.emergency import EmergencyHospital, EmergencyInfo, HotlineInfo

router = APIRouter(prefix="/emergency", tags=["emergency"])

_HOTLINES = [
    HotlineInfo(number="999", label={"en": "National Emergency", "bn": "জাতীয় জরুরি সেবা"}),
    HotlineInfo(number="16263", label={"en": "Shastho Batayon", "bn": "স্বাস্থ্য বাতায়ন"}),
]

_HOSPITAL_LIMIT = 20


@router.get("", response_model=EmergencyInfo)
async def get_emergency_info(
    division: str | None = Query(default=None),
    district: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> EmergencyInfo:
    stmt = select(Hospital).where(Hospital.active.is_(True), Hospital.has_emergency.is_(True))
    if division:
        stmt = stmt.where(Hospital.division_id == division)
    if district:
        stmt = stmt.where(Hospital.district_id == district)
    stmt = stmt.order_by(Hospital.name_en).limit(_HOSPITAL_LIMIT)
    hospitals = (await db.execute(stmt)).scalars().all()

    return EmergencyInfo(
        hotlines=_HOTLINES,
        hospitals=[EmergencyHospital.model_validate(h) for h in hospitals],
    )
