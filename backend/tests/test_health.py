import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app


@pytest.mark.asyncio
async def test_health_returns_ok_status():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        resp = await client.get("/api/v1/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert "version" in body
    assert body["database"] in ("connected", "disconnected")


def test_app_title_is_mosquitocare():
    assert app.title == "MosquitoCare BD API"


@pytest.mark.asyncio
async def test_cors_allows_github_pages_and_local_dev_origins():
    for origin in ("https://maliha-bit.github.io", "http://localhost:5173"):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            resp = await client.get("/api/v1/health", headers={"Origin": origin})
        assert resp.headers["access-control-allow-origin"] == origin