from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.models.enums import ForecastJobStatus
from app.models.forecast import Forecast, ForecastRun
from app.models.geo import Division
from app.schemas.forecast import DivisionDiseaseSummary, ForecastRunDetail, ForecastSummaryItem
from app.services.multi_disease_risk import build_division_disease_summary

router = APIRouter(prefix="/forecasts", tags=["forecasts"])


async def _latest_succeeded_run(db: AsyncSession) -> ForecastRun | None:
    result = await db.execute(
        select(ForecastRun)
        .where(ForecastRun.status == ForecastJobStatus.succeeded)
        .order_by(ForecastRun.started_at.desc())
        .limit(1)
    )
    return result.scalars().first()


async def _forecasts_for_run(
    db: AsyncSession, run_id: str, division_id: str | None = None
) -> list[Forecast]:
    stmt = select(Forecast).where(Forecast.forecast_run_id == run_id)
    if division_id is not None:
        stmt = stmt.where(Forecast.division_id == division_id)
    stmt = stmt.order_by(Forecast.division_id, Forecast.target_date)
    result = await db.execute(stmt)
    return list(result.scalars().all())


def _run_detail(run: ForecastRun, forecasts: list[Forecast]) -> ForecastRunDetail:
    days = sorted({f.target_date for f in forecasts})
    return ForecastRunDetail(generated_at=run.finished_at, days=days, forecasts=forecasts)


@router.get("/latest", response_model=ForecastRunDetail)
async def get_latest_forecast(db: AsyncSession = Depends(get_db)) -> ForecastRunDetail:
    run = await _latest_succeeded_run(db)
    if run is None:
        raise HTTPException(404, detail="No forecast available yet")
    forecasts = await _forecasts_for_run(db, run.id)
    return _run_detail(run, forecasts)


@router.get("/summary", response_model=list[ForecastSummaryItem])
async def get_forecast_summary(db: AsyncSession = Depends(get_db)) -> list[Forecast]:
    run = await _latest_succeeded_run(db)
    if run is None:
        raise HTTPException(404, detail="No forecast available yet")
    forecasts = await _forecasts_for_run(db, run.id)
    first_per_division: dict[str, Forecast] = {}
    for f in forecasts:
        if f.division_id not in first_per_division:
            first_per_division[f.division_id] = f
    return list(first_per_division.values())


@router.get("/multi-disease-summary", response_model=list[DivisionDiseaseSummary])
async def get_multi_disease_summary(
    db: AsyncSession = Depends(get_db),
) -> list[DivisionDiseaseSummary]:
    run = await _latest_succeeded_run(db)
    if run is None:
        raise HTTPException(404, detail="No forecast available yet")
    forecasts = await _forecasts_for_run(db, run.id)
    first_per_division: dict[str, Forecast] = {}
    for f in forecasts:
        if f.division_id not in first_per_division:
            first_per_division[f.division_id] = f
    return build_division_disease_summary(list(first_per_division.values()))


@router.get("/{division_id}", response_model=ForecastRunDetail)
async def get_forecast_for_division(
    division_id: str, db: AsyncSession = Depends(get_db)
) -> ForecastRunDetail:
    division = await db.get(Division, division_id)
    if division is None:
        raise HTTPException(404, detail="Unknown division")
    run = await _latest_succeeded_run(db)
    if run is None:
        raise HTTPException(404, detail="No forecast available yet")
    forecasts = await _forecasts_for_run(db, run.id, division_id)
    return _run_detail(run, forecasts)
