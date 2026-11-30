import pytest
from sqlalchemy import select

from app.models.audit import AuditLog
from app.models.enums import ApprovalStatus, AuditAction, ForecastJobStatus, Role
from app.models.forecast import Forecast, ForecastRun
from app.models.user import User
from app.services.rate_limit import reset_rate_limits
from app.services.security import hash_password


@pytest.fixture(autouse=True)
def _reset_rate_limit():
    reset_rate_limits()
    yield
    reset_rate_limits()


async def _make(db_session, role, approval_status, email) -> User:
    user = User(
        id=f"id-{email}", name_en="Staffer", name_bn="স্টাফ", email=email,
        password_hash=hash_password("x"), role=role, approval_status=approval_status,
    )
    db_session.add(user)
    await db_session.flush()
    return user


async def _login_headers(client, email: str, password: str = "password1") -> dict:
    resp = await client.post("/api/v1/auth/login", json={"email": email, "password": password})
    return {"Authorization": f"Bearer {resp.json()['accessToken']}"}


async def test_non_admin_cannot_trigger_forecast_run(client, db_session):
    citizen = await _make(
        db_session, Role.citizen, ApprovalStatus.approved, "citizen-fc@example.com"
    )
    citizen.password_hash = hash_password("password1")
    await db_session.commit()

    headers = await _login_headers(client, "citizen-fc@example.com")
    resp = await client.post("/api/v1/admin/forecasts/run", headers=headers)
    assert resp.status_code == 403


async def test_admin_triggers_forecast_run_and_it_is_audited(client, db_session):
    admin = await _make(db_session, Role.admin, ApprovalStatus.approved, "admin-fc@example.com")
    admin.password_hash = hash_password("password1")
    await db_session.commit()

    headers = await _login_headers(client, "admin-fc@example.com")
    resp = await client.post("/api/v1/admin/forecasts/run", headers=headers)
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "succeeded"
    assert body["triggeredBy"] == admin.id

    run = await db_session.get(ForecastRun, body["jobId"])
    assert run is not None
    forecasts = (
        await db_session.execute(select(Forecast).where(Forecast.forecast_run_id == run.id))
    ).scalars().all()
    assert len(forecasts) > 0
    assert len(forecasts) % 7 == 0

    audit_row = (
        await db_session.execute(
            select(AuditLog).where(AuditLog.action == AuditAction.forecast_run)
        )
    ).scalar_one()
    assert audit_row.actor_id == admin.id


async def test_non_admin_cannot_list_forecast_runs(client, db_session):
    citizen = await _make(
        db_session, Role.citizen, ApprovalStatus.approved, "citizen-fc2@example.com"
    )
    citizen.password_hash = hash_password("password1")
    await db_session.commit()

    headers = await _login_headers(client, "citizen-fc2@example.com")
    resp = await client.get("/api/v1/admin/forecasts/runs", headers=headers)
    assert resp.status_code == 403


async def test_admin_lists_forecast_runs(client, db_session):
    admin = await _make(db_session, Role.admin, ApprovalStatus.approved, "admin-fc2@example.com")
    admin.password_hash = hash_password("password1")
    await db_session.commit()

    headers = await _login_headers(client, "admin-fc2@example.com")
    run_resp = await client.post("/api/v1/admin/forecasts/run", headers=headers)
    assert run_resp.status_code == 200

    resp = await client.get("/api/v1/admin/forecasts/runs", headers=headers)
    assert resp.status_code == 200
    body = resp.json()
    assert any(row["jobId"] == run_resp.json()["jobId"] for row in body)
    assert all(row["status"] in {s.value for s in ForecastJobStatus} for row in body)
