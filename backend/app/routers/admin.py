from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.deps import require_role
from app.ml import forecast_adapter
from app.models.enums import STAFF_ROLES, ApprovalStatus, AuditAction, ForecastJobStatus, Role
from app.models.forecast import ForecastRun
from app.models.user import User
from app.schemas.auth import RejectRequest
from app.schemas.forecast import ForecastRunRead
from app.schemas.user import UserRead
from app.services import audit

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/staff/pending", response_model=list[UserRead])
async def list_pending_staff(
    current_user: User = Depends(require_role(Role.admin)), db: AsyncSession = Depends(get_db)
) -> list[User]:
    result = await db.execute(select(User).where(User.approval_status == ApprovalStatus.pending))
    return list(result.scalars().all())


@router.post("/staff/{user_id}/approve", response_model=UserRead)
async def approve_staff(
    user_id: str,
    current_user: User = Depends(require_role(Role.admin)),
    db: AsyncSession = Depends(get_db),
) -> User:
    target = await db.get(User, user_id)
    if target is None:
        raise HTTPException(404, detail="User not found")
    if target.role not in STAFF_ROLES or target.approval_status != ApprovalStatus.pending:
        raise HTTPException(409, detail="User is not a pending staff signup")

    target.approval_status = ApprovalStatus.approved
    await audit.log(
        db,
        current_user,
        AuditAction.signup_approve,
        f"Approved {target.name_en}",
        f"{target.name_bn} অনুমোদন করা হয়েছে",
    )
    await db.commit()
    return target


@router.post("/staff/{user_id}/reject", response_model=UserRead)
async def reject_staff(
    user_id: str,
    payload: RejectRequest,
    current_user: User = Depends(require_role(Role.admin)),
    db: AsyncSession = Depends(get_db),
) -> User:
    target = await db.get(User, user_id)
    if target is None:
        raise HTTPException(404, detail="User not found")
    if target.role not in STAFF_ROLES or target.approval_status != ApprovalStatus.pending:
        raise HTTPException(409, detail="User is not a pending staff signup")

    target.approval_status = ApprovalStatus.rejected
    await audit.log(
        db,
        current_user,
        AuditAction.signup_reject,
        f"Rejected {target.name_en}",
        f"{target.name_bn} প্রত্যাখ্যান করা হয়েছে",
        details=payload.reason,
    )
    await db.commit()
    return target


@router.post("/forecasts/run", response_model=ForecastRunRead)
async def trigger_forecast_run(
    current_user: User = Depends(require_role(Role.admin)), db: AsyncSession = Depends(get_db)
) -> ForecastRun:
    outcome = await forecast_adapter.run_forecast(db, current_user)
    if outcome.run.status == ForecastJobStatus.failed:
        await audit.log(
            db, current_user, AuditAction.forecast_run,
            "Forecast run failed", "পূর্বাভাস রান ব্যর্থ হয়েছে",
        )
        await db.commit()
        raise HTTPException(502, detail="forecast run failed")

    divisions = ", ".join(outcome.ok_divisions)
    await audit.log(
        db, current_user, AuditAction.forecast_run,
        f"Ran forecast ({len(outcome.ok_divisions)} divisions)",
        f"পূর্বাভাস রান করা হয়েছে ({len(outcome.ok_divisions)} বিভাগ)",
        details=divisions or None,
    )
    await db.commit()
    return outcome.run


@router.get("/forecasts/runs", response_model=list[ForecastRunRead])
async def list_forecast_runs(
    current_user: User = Depends(require_role(Role.admin)), db: AsyncSession = Depends(get_db)
) -> list[ForecastRun]:
    result = await db.execute(
        select(ForecastRun).order_by(ForecastRun.started_at.desc()).limit(50)
    )
    return list(result.scalars().all())
