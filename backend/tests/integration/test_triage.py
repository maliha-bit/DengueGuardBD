import pytest

from app.services.rate_limit import reset_rate_limits


@pytest.fixture(autouse=True)
def _reset_rate_limit():
    reset_rate_limits()
    yield
    reset_rate_limits()


async def _register_and_login(client, email: str) -> dict:
    await client.post("/api/v1/auth/register", json={
        "nameEn": "A", "nameBn": "আ", "email": email, "password": "password1",
    })
    resp = await client.post("/api/v1/auth/login", json={"email": email, "password": "password1"})
    return resp.json()


MONITOR_ANSWERS = {
    "ageGroup": "adult",
    "feverDays": "oneToTwo",
    "symptoms": [],
    "warningSigns": [],
    "riskFactors": [],
}

EMERGENCY_ANSWERS = {
    "ageGroup": "adult",
    "feverDays": "oneToTwo",
    "symptoms": [],
    "warningSigns": ["bleeding"],
    "riskFactors": [],
}


async def test_assess_works_without_login(client):
    resp = await client.post("/api/v1/triage/assess", json=MONITOR_ANSWERS)
    assert resp.status_code == 200
    body = resp.json()
    assert body["outcome"] == "monitor"
    assert body["ruleId"] is None
    assert body["nextSteps"] == ["fluids", "paracetamol", "logDaily", "recheck"]
    assert body["disclaimer"]["en"] == "Follows DGHS/WHO guidance. Not a diagnosis."
    assert body["disclaimer"]["bn"]
    assert body["saved"] is False


async def test_assess_warning_sign_gives_emergency_with_reasons(client):
    resp = await client.post("/api/v1/triage/assess", json=EMERGENCY_ANSWERS)
    assert resp.status_code == 200
    body = resp.json()
    assert body["outcome"] == "emergency"
    assert body["ruleId"] == "warningSign"
    assert body["reasons"] == ["warningSign:bleeding"]


async def test_assess_rejects_invalid_age_group(client):
    bad = {**MONITOR_ANSWERS, "ageGroup": "toddler"}
    resp = await client.post("/api/v1/triage/assess", json=bad)
    assert resp.status_code == 422


async def test_assess_saves_result_only_for_logged_in_user(client, db_session):
    resp = await client.post("/api/v1/triage/assess", json=MONITOR_ANSWERS)
    assert resp.json()["saved"] is False

    tokens = await _register_and_login(client, "triage1@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}
    resp2 = await client.post("/api/v1/triage/assess", json=MONITOR_ANSWERS, headers=headers)
    assert resp2.status_code == 200
    assert resp2.json()["saved"] is True

    from sqlalchemy import select

    from app.models.health_records import TriageResult
    from app.models.user import User

    user = (
        await db_session.execute(select(User).where(User.email == "triage1@example.com"))
    ).scalar_one()
    rows = (
        await db_session.execute(
            select(TriageResult).where(TriageResult.user_id == user.id)
        )
    ).scalars().all()
    assert len(rows) == 1
    assert rows[0].outcome.value == "monitor"


async def test_assess_rejects_warning_sign_not_in_disease(client):
    resp = await client.post(
        "/api/v1/triage/assess",
        json={
            "disease": "chikungunya",
            "ageGroup": "adult",
            "feverDays": "oneToTwo",
            "warningSigns": ["bellyPain"],  # a dengue-only sign
        },
    )
    assert resp.status_code == 422


async def test_assess_chikungunya_warning_sign_gives_emergency(client):
    resp = await client.post(
        "/api/v1/triage/assess",
        json={
            "disease": "chikungunya",
            "ageGroup": "adult",
            "feverDays": "oneToTwo",
            "warningSigns": ["confusion"],
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["outcome"] == "emergency"
    assert body["disease"] == "chikungunya"
