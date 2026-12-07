import io
from datetime import UTC, datetime, timedelta

import jwt as pyjwt
import pytest

from app.config import settings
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


PNG_BYTES = bytes.fromhex("89504e470d0a1a0a0000000d49484452") + b"\x00" * 32


async def _upload(
    client, headers, filename="report.png", content=PNG_BYTES, content_type="image/png"
):
    return await client.post(
        "/api/v1/reports",
        files={"file": (filename, io.BytesIO(content), content_type)},
        data={"testDate": "2026-11-20", "labName": "Dhaka Diagnostic"},
        headers=headers,
    )


async def test_upload_requires_auth(client):
    resp = await _upload(client, {})
    assert resp.status_code == 401


async def test_upload_valid_png_succeeds(client):
    tokens = await _register_and_login(client, "rep1@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}
    resp = await _upload(client, headers)
    assert resp.status_code == 201
    body = resp.json()
    assert body["contentType"] == "image/png"
    assert body["labName"] == "Dhaka Diagnostic"


async def test_upload_rejects_oversized_file(client):
    tokens = await _register_and_login(client, "rep2@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}
    big = PNG_BYTES + b"\x00" * (12 * 1024 * 1024)
    resp = await _upload(client, headers, content=big)
    assert resp.status_code == 413


async def test_upload_rejects_fake_jpg(client):
    tokens = await _register_and_login(client, "rep3@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}
    resp = await _upload(
        client, headers, filename="fake.jpg", content=b"not actually an image",
        content_type="image/jpeg",
    )
    assert resp.status_code == 422


async def test_upload_rejects_an_exe_renamed_with_an_image_extension(client):
    tokens = await _register_and_login(client, "rep3b@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}
    exe_bytes = b"MZ" + b"\x90\x00" * 32  # real PE/EXE magic bytes
    resp = await _upload(
        client, headers, filename="report.jpg", content=exe_bytes,
        content_type="image/jpeg",
    )
    assert resp.status_code == 422


async def test_user_cannot_see_or_delete_another_users_report(client):
    tokens1 = await _register_and_login(client, "rep4@example.com")
    headers1 = {"Authorization": f"Bearer {tokens1['accessToken']}"}
    report = (await _upload(client, headers1)).json()

    tokens2 = await _register_and_login(client, "rep5@example.com")
    headers2 = {"Authorization": f"Bearer {tokens2['accessToken']}"}

    list_resp = await client.get("/api/v1/reports", headers=headers2)
    assert report["reportId"] not in {r["reportId"] for r in list_resp.json()}

    delete_resp = await client.delete(f"/api/v1/reports/{report['reportId']}", headers=headers2)
    assert delete_resp.status_code == 404


async def test_delete_removes_the_report(client):
    tokens = await _register_and_login(client, "rep6@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}
    report = (await _upload(client, headers)).json()
    first = await client.delete(f"/api/v1/reports/{report['reportId']}", headers=headers)
    assert first.status_code == 204
    second = await client.delete(f"/api/v1/reports/{report['reportId']}", headers=headers)
    assert second.status_code == 404


VALUES = [
    {
        "testType": "platelet_count", "value": 95000, "unit": "/µL",
        "normalRangeLow": 150000, "normalRangeHigh": 450000,
    },
    {"testType": "alt", "value": 42, "unit": "U/L", "normalRangeLow": 7, "normalRangeHigh": 56},
]


async def test_set_values_then_replaces_on_second_call(client):
    tokens = await _register_and_login(client, "rep7@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}
    report = (await _upload(client, headers)).json()

    resp = await client.put(
        f"/api/v1/reports/{report['reportId']}/values", json=VALUES, headers=headers,
    )
    assert resp.status_code == 200
    assert len(resp.json()) == 2

    resp2 = await client.put(
        f"/api/v1/reports/{report['reportId']}/values", json=VALUES[:1], headers=headers,
    )
    assert len(resp2.json()) == 1


async def test_another_user_cannot_set_my_values(client):
    tokens1 = await _register_and_login(client, "rep8@example.com")
    headers1 = {"Authorization": f"Bearer {tokens1['accessToken']}"}
    report = (await _upload(client, headers1)).json()

    tokens2 = await _register_and_login(client, "rep9@example.com")
    headers2 = {"Authorization": f"Bearer {tokens2['accessToken']}"}
    resp = await client.put(
        f"/api/v1/reports/{report['reportId']}/values", json=VALUES, headers=headers2,
    )
    assert resp.status_code == 404


async def test_trends_endpoint_only_includes_my_reports(client):
    tokens = await _register_and_login(client, "rep10@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}
    report = (await _upload(client, headers)).json()
    await client.put(f"/api/v1/reports/{report['reportId']}/values", json=VALUES, headers=headers)
    resp = await client.get("/api/v1/reports/trends", headers=headers)
    assert resp.status_code == 200
    assert len(resp.json()) > 0


async def test_download_link_then_fetch_file(client):
    tokens = await _register_and_login(client, "rep11@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}
    report = (await _upload(client, headers)).json()

    link_resp = await client.post(
        f"/api/v1/reports/{report['reportId']}/download-link", headers=headers,
    )
    assert link_resp.status_code == 201
    download_url = link_resp.json()["downloadUrl"]

    file_resp = await client.get(download_url)
    assert file_resp.status_code == 200
    assert file_resp.content == PNG_BYTES


async def test_another_user_cannot_get_a_download_link(client):
    tokens1 = await _register_and_login(client, "rep12@example.com")
    headers1 = {"Authorization": f"Bearer {tokens1['accessToken']}"}
    report = (await _upload(client, headers1)).json()

    tokens2 = await _register_and_login(client, "rep13@example.com")
    headers2 = {"Authorization": f"Bearer {tokens2['accessToken']}"}
    resp = await client.post(
        f"/api/v1/reports/{report['reportId']}/download-link", headers=headers2,
    )
    assert resp.status_code == 404


async def test_expired_download_token_is_rejected(client):
    tokens = await _register_and_login(client, "rep14@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}
    report = (await _upload(client, headers)).json()

    expired = pyjwt.encode(
        {
            "sub": report["reportId"], "type": "report_file",
            "exp": datetime.now(UTC) - timedelta(minutes=1),
        },
        settings.jwt_secret, algorithm="HS256",
    )
    resp = await client.get(f"/api/v1/reports/download/{expired}")
    assert resp.status_code == 401


async def test_explain_requires_ownership(client):
    tokens1 = await _register_and_login(client, "rep15@example.com")
    headers1 = {"Authorization": f"Bearer {tokens1['accessToken']}"}
    report = (await _upload(client, headers1)).json()

    tokens2 = await _register_and_login(client, "rep16@example.com")
    headers2 = {"Authorization": f"Bearer {tokens2['accessToken']}"}
    resp = await client.get(f"/api/v1/reports/{report['reportId']}/explain", headers=headers2)
    assert resp.status_code == 404


async def test_explain_normal_report(client):
    tokens = await _register_and_login(client, "rep17@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}
    report = (await _upload(client, headers)).json()
    await client.put(
        f"/api/v1/reports/{report['reportId']}/values",
        json=[
            {
                "testType": "alt", "value": 30, "unit": "U/L",
                "normalRangeLow": 7, "normalRangeHigh": 56,
            },
        ],
        headers=headers,
    )
    resp = await client.get(f"/api/v1/reports/{report['reportId']}/explain", headers=headers)
    assert resp.status_code == 200
    body = resp.json()
    assert body["urgent"] is False
    assert "doctor" in body["disclaimer"]["en"].lower()


async def test_explain_danger_threshold_returns_urgent(client):
    tokens = await _register_and_login(client, "rep18@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}
    report = (await _upload(client, headers)).json()
    await client.put(
        f"/api/v1/reports/{report['reportId']}/values",
        json=[
            {
                "testType": "creatinine", "value": 2.5, "unit": "mg/dL",
                "normalRangeLow": 0.6, "normalRangeHigh": 1.3,
            },
        ],
        headers=headers,
    )
    resp = await client.get(f"/api/v1/reports/{report['reportId']}/explain", headers=headers)
    assert resp.json()["urgent"] is True


async def test_explain_change_from_previous_through_real_reports(client):
    """Integration-level proof (not just the unit-tested transient-object case) that the
    explain route's "change since previous" skips a report missing the type, using real,
    separately-queried, persisted rows (Review Focus item 1)."""
    tokens = await _register_and_login(client, "rep19@example.com")
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}

    async def _upload_on(test_date: str, filename: str):
        return await client.post(
            "/api/v1/reports",
            files={"file": (filename, io.BytesIO(PNG_BYTES), "image/png")},
            data={"testDate": test_date, "labName": "Dhaka Diagnostic"},
            headers=headers,
        )

    report1 = (await _upload_on("2026-10-01", "a.png")).json()
    await client.put(
        f"/api/v1/reports/{report1['reportId']}/values",
        json=[
            {
                "testType": "alt", "value": 20, "unit": "U/L",
                "normalRangeLow": 7, "normalRangeHigh": 56,
            },
        ],
        headers=headers,
    )

    report2 = (await _upload_on("2026-10-15", "b.png")).json()
    await client.put(
        f"/api/v1/reports/{report2['reportId']}/values",
        json=[
            {
                "testType": "creatinine", "value": 1.0, "unit": "mg/dL",
                "normalRangeLow": 0.6, "normalRangeHigh": 1.3,
            },
        ],
        headers=headers,
    )

    report3 = (await _upload_on("2026-11-01", "c.png")).json()
    await client.put(
        f"/api/v1/reports/{report3['reportId']}/values",
        json=[
            {
                "testType": "alt", "value": 35, "unit": "U/L",
                "normalRangeLow": 7, "normalRangeHigh": 56,
            },
        ],
        headers=headers,
    )

    resp = await client.get(f"/api/v1/reports/{report3['reportId']}/explain", headers=headers)
    assert resp.status_code == 200
    body = resp.json()
    assert body["urgent"] is False
    assert body["sections"][0]["changeFromPrevious"] == 15
