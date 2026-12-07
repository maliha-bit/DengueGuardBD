from datetime import UTC, datetime

from sqlalchemy import select

from app.models.enums import ApprovalStatus, ForecastJobStatus, Role
from app.models.forecast import ForecastRun
from app.models.user import User
from app.services import forecast_scheduler
from app.services.security import hash_password


async def _make_admin(db_session, email: str) -> User:
    user = User(
        id=f"id-{email}", name_en="Admin", name_bn="অ্যাডমিন", email=email,
        password_hash=hash_password("x"), role=Role.admin,
        approval_status=ApprovalStatus.approved,
    )
    db_session.add(user)
    await db_session.flush()
    return user


async def test_scheduler_runs_once_on_startup_when_no_run_covers_today(db_session):
    await _make_admin(db_session, "sched-admin-1@example.com")
    await db_session.commit()

    await forecast_scheduler.refresh_if_needed(db_session)

    runs = (await db_session.execute(select(ForecastRun))).scalars().all()
    assert len(runs) == 1
    assert runs[0].status == ForecastJobStatus.succeeded


async def test_scheduler_skips_when_a_run_is_already_in_progress(db_session):
    admin = await _make_admin(db_session, "sched-admin-2@example.com")
    running = ForecastRun(
        status=ForecastJobStatus.running, progress=0.0, triggered_by=admin.id,
        started_at=datetime.now(UTC),
    )
    db_session.add(running)
    await db_session.commit()

    await forecast_scheduler.refresh_if_needed(db_session)

    runs = (await db_session.execute(select(ForecastRun))).scalars().all()
    assert len(runs) == 1
    assert runs[0].status == ForecastJobStatus.running
