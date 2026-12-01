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


ENTRY = {
    "date": "2026-11-20",
    "temperatureC": 38.5,
    "fluidGlasses": 6,
    "urine": "normal",
    "warningSigns": [],
}


async def test_feverlogs_require_auth(client):
    assert (await client.get("/api/v1/feverlogs")).status_code == 401
    assert (await client.post("/api/v1/feverlogs", json=ENTRY)).status_code == 401


async def test_create_and_list_fever_log_entry(client):
    tokens = await _register_and_login(client, "fever1@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}
    resp = await client.post("/api/v1/feverlogs", json=ENTRY, headers=headers)
    assert resp.status_code == 201
    body = resp.json()
    assert body["temperatureC"] == 38.5
    assert body["warningFlag"] is False

    resp2 = await client.get("/api/v1/feverlogs", headers=headers)
    assert resp2.status_code == 200
    assert len(resp2.json()) == 1


async def test_fever_log_entry_with_warning_sign_sets_warning_flag(client):
    tokens = await _register_and_login(client, "fever2@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}
    entry = {**ENTRY, "warningSigns": ["bellyPain"]}
    resp = await client.post("/api/v1/feverlogs", json=entry, headers=headers)
    assert resp.status_code == 201
    assert resp.json()["warningFlag"] is True


async def test_duplicate_date_is_conflict(client):
    tokens = await _register_and_login(client, "fever3@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}
    await client.post("/api/v1/feverlogs", json=ENTRY, headers=headers)
    resp = await client.post("/api/v1/feverlogs", json=ENTRY, headers=headers)
    assert resp.status_code == 409


async def test_temperature_out_of_realistic_range_is_422(client):
    tokens = await _register_and_login(client, "fever4@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}
    bad = {**ENTRY, "temperatureC": 60.0}
    resp = await client.post("/api/v1/feverlogs", json=bad, headers=headers)
    assert resp.status_code == 422


async def test_negative_fluid_glasses_is_422(client):
    tokens = await _register_and_login(client, "fever5@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}
    bad = {**ENTRY, "fluidGlasses": -1}
    resp = await client.post("/api/v1/feverlogs", json=bad, headers=headers)
    assert resp.status_code == 422


async def test_invalid_urine_value_is_422(client):
    tokens = await _register_and_login(client, "fever6@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}
    bad = {**ENTRY, "urine": "lots"}
    resp = await client.post("/api/v1/feverlogs", json=bad, headers=headers)
    assert resp.status_code == 422


async def test_update_fever_log_entry(client):
    tokens = await _register_and_login(client, "fever7@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}
    created = (await client.post("/api/v1/feverlogs", json=ENTRY, headers=headers)).json()
    updated = {**ENTRY, "temperatureC": 39.2}
    resp = await client.put(
        f"/api/v1/feverlogs/{created['entryId']}", json=updated, headers=headers
    )
    assert resp.status_code == 200
    assert resp.json()["temperatureC"] == 39.2


async def test_delete_fever_log_entry(client):
    tokens = await _register_and_login(client, "fever8@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}
    created = (await client.post("/api/v1/feverlogs", json=ENTRY, headers=headers)).json()
    resp = await client.delete(f"/api/v1/feverlogs/{created['entryId']}", headers=headers)
    assert resp.status_code == 204
    resp2 = await client.get("/api/v1/feverlogs", headers=headers)
    assert resp2.json() == []


async def test_cannot_update_or_delete_another_users_entry(client):
    tokens1 = await _register_and_login(client, "fever9a@example.com")
    tokens2 = await _register_and_login(client, "fever9b@example.com")
    headers1 = {"Authorization": f"Bearer {tokens1['accessToken']}"}
    headers2 = {"Authorization": f"Bearer {tokens2['accessToken']}"}
    created = (await client.post("/api/v1/feverlogs", json=ENTRY, headers=headers1)).json()

    resp = await client.put(
        f"/api/v1/feverlogs/{created['entryId']}",
        json={**ENTRY, "temperatureC": 40.0},
        headers=headers2,
    )
    assert resp.status_code == 404

    resp2 = await client.delete(f"/api/v1/feverlogs/{created['entryId']}", headers=headers2)
    assert resp2.status_code == 404


async def test_update_unknown_entry_is_404(client):
    tokens = await _register_and_login(client, "fever10@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}
    resp = await client.put(
        "/api/v1/feverlogs/does-not-exist", json=ENTRY, headers=headers
    )
    assert resp.status_code == 404


async def test_same_date_different_disease_both_save(client):
    tokens = await _register_and_login(client, "fever11@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}
    entry_dengue = {**ENTRY, "disease": "dengue"}
    entry_chikungunya = {**ENTRY, "disease": "chikungunya"}
    r1 = await client.post("/api/v1/feverlogs", json=entry_dengue, headers=headers)
    r2 = await client.post("/api/v1/feverlogs", json=entry_chikungunya, headers=headers)
    assert r1.status_code == 201
    assert r2.status_code == 201


async def test_same_date_same_disease_conflicts(client):
    tokens = await _register_and_login(client, "fever12@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}
    entry_dengue = {**ENTRY, "disease": "dengue"}
    await client.post("/api/v1/feverlogs", json=entry_dengue, headers=headers)
    resp = await client.post("/api/v1/feverlogs", json=entry_dengue, headers=headers)
    assert resp.status_code == 409
