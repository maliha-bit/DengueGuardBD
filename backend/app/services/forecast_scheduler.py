"""Keeps the forecast fresh without a paid cron: on app startup, and then once every 24h,
checks whether the latest forecast run still covers today and, if not, runs a new one.

Render's free tier has no built-in scheduled-job feature; this is a plain asyncio background
task started from main.py's lifespan instead of a new dependency (e.g. APScheduler) -- the
interval is a single `asyncio.sleep`, cancelled cleanly on shutdown.
"""
from __future__ import annotations

import asyncio
import logging
from datetime import UTC, datetime

from fastapi import FastAPI
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import async_session_maker
from app.ml import forecast_adapter
from app.models.enums import ForecastJobStatus, Role
from app.models.forecast import Forecast, ForecastRun
from app.models.user import User

logger = logging.getLogger(__name__)

REFRESH_INTERVAL_SECONDS = 24 * 60 * 60

_task: asyncio.Task | None = None


async def _latest_run(db: AsyncSession) -> ForecastRun | None:
    result = await db.execute(select(ForecastRun).order_by(ForecastRun.started_at.desc()).limit(1))
    return result.scalars().first()


async def _covers_today(db: AsyncSession, run: ForecastRun) -> bool:
    today = datetime.now(UTC).date()
    result = await db.execute(
        select(Forecast.id)
        .where(Forecast.forecast_run_id == run.id, Forecast.target_date == today)
        .limit(1)
    )
    return result.first() is not None


async def _system_user(db: AsyncSession) -> User | None:
    """Any approved admin, to attribute an automatic run to (ForecastRun.triggered_by)."""
    result = await db.execute(select(User).where(User.role == Role.admin).limit(1))
    return result.scalars().first()


async def refresh_if_needed(db: AsyncSession) -> None:
    """Runs a new forecast unless one is already in progress or already covers today."""
    latest = await _latest_run(db)
    if latest is not None and latest.status == ForecastJobStatus.running:
        return
    if latest is not None and latest.status == ForecastJobStatus.succeeded:
        if await _covers_today(db, latest):
            return

    system_user = await _system_user(db)
    if system_user is None:
        logger.warning("forecast_scheduler: no admin user to attribute a forecast run to")
        return
    await forecast_adapter.run_forecast(db, system_user)


async def _loop() -> None:
    while True:
        try:
            async with async_session_maker() as db:
                await refresh_if_needed(db)
        except Exception:  # noqa: BLE001 - keep the loop alive across a bad run
            logger.exception("forecast_scheduler: refresh failed")
        await asyncio.sleep(REFRESH_INTERVAL_SECONDS)


def start(app: FastAPI) -> None:
    global _task
    _task = asyncio.create_task(_loop())
    app.state.forecast_scheduler_task = _task


async def stop() -> None:
    global _task
    if _task is None:
        return
    _task.cancel()
    try:
        await _task
    except asyncio.CancelledError:
        pass
    _task = None
