from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.models.geo import Division
from app.schemas.geo import DivisionRead

router = APIRouter(tags=["geo"])


@router.get("/divisions", response_model=list[DivisionRead])
async def list_divisions(db: AsyncSession = Depends(get_db)) -> list[Division]:
    result = await db.execute(select(Division).order_by(Division.id))
    return list(result.scalars().all())
