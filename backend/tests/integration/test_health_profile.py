async def _register_and_login(client, email: str) -> dict:
    await client.post("/api/v1/auth/register", json={
        "nameEn": "A", "nameBn": "আ", "email": email, "password": "password1",
    })
    resp = await client.post("/api/v1/auth/login", json={"email": email, "password": "password1"})
    return resp.json()


async def test_health_profile_requires_auth(client):
    resp = await client.get("/api/v1/health-profile")
    assert resp.status_code == 401


async def test_health_profile_defaults_then_updates(client):
    tokens = await _register_and_login(client, "hp1@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}

    resp = await client.get("/api/v1/health-profile", headers=headers)
    assert resp.status_code == 200
    assert resp.json()["bloodGroup"] is None

    resp = await client.put(
        "/api/v1/health-profile",
        json={"bloodGroup": "O+", "diseaseBeingTreated": "dengue"},
        headers=headers,
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["bloodGroup"] == "O+"
    assert body["diseaseBeingTreated"] == "dengue"

    resp = await client.get("/api/v1/health-profile", headers=headers)
    assert resp.json()["bloodGroup"] == "O+"
