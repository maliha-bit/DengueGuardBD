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


async def test_get_checklist_requires_auth(client):
    resp = await client.get("/api/v1/checklist/me")
    assert resp.status_code == 401


async def test_put_checklist_requires_auth(client):
    resp = await client.put("/api/v1/checklist/me", json={"checked": ["standingWater"]})
    assert resp.status_code == 401


async def test_get_checklist_defaults_to_empty_for_new_user(client):
    tokens = await _register_and_login(client, "checklist1@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}
    resp = await client.get("/api/v1/checklist/me", headers=headers)
    assert resp.status_code == 200
    assert resp.json()["checked"] == []


async def test_put_checklist_then_get_round_trips(client):
    tokens = await _register_and_login(client, "checklist2@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}
    resp = await client.put(
        "/api/v1/checklist/me",
        json={"checked": ["standingWater", "nets"]},
        headers=headers,
    )
    assert resp.status_code == 200
    assert set(resp.json()["checked"]) == {"standingWater", "nets"}
    assert resp.json()["updatedAt"]

    resp2 = await client.get("/api/v1/checklist/me", headers=headers)
    assert set(resp2.json()["checked"]) == {"standingWater", "nets"}


async def test_put_checklist_overwrites_previous_ticks(client):
    tokens = await _register_and_login(client, "checklist3@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}
    await client.put("/api/v1/checklist/me", json={"checked": ["nets"]}, headers=headers)
    resp = await client.put("/api/v1/checklist/me", json={"checked": ["screens"]}, headers=headers)
    assert resp.json()["checked"] == ["screens"]


async def test_checklist_is_scoped_to_owner(client):
    tokens1 = await _register_and_login(client, "checklist4a@example.com")
    tokens2 = await _register_and_login(client, "checklist4b@example.com")
    headers1 = {"Authorization": f"Bearer {tokens1['accessToken']}"}
    headers2 = {"Authorization": f"Bearer {tokens2['accessToken']}"}

    await client.put("/api/v1/checklist/me", json={"checked": ["nets"]}, headers=headers1)
    resp = await client.get("/api/v1/checklist/me", headers=headers2)
    assert resp.json()["checked"] == []
