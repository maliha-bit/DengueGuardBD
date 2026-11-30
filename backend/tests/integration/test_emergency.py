from app.models.enums import HospitalType
from app.models.geo import District, Division
from app.models.hospital import Hospital


async def _make_division(db_session, division_id) -> Division:
    division = Division(
        id=division_id, name_en=division_id.title(), name_bn=division_id,
        center_lat=23.8, center_lng=90.4,
    )
    db_session.add(division)
    await db_session.flush()
    return division


async def _make_district(db_session, district_id, division_id) -> District:
    district = District(
        id=district_id, division_id=division_id, name_en=district_id.title(),
        name_bn=district_id, center_lat=23.8, center_lng=90.4,
    )
    db_session.add(district)
    await db_session.flush()
    return district


async def _make_hospital(
    db_session, hospital_id, district_id, division_id, *, has_emergency=True, active=True,
    name_en="Test Hospital",
) -> Hospital:
    hospital = Hospital(
        id=hospital_id, name_en=name_en, name_bn=name_en, type=HospitalType.government,
        division_id=division_id, district_id=district_id, address_en="Addr", address_bn="Addr",
        phone="+8801700000000", lat=23.8, lng=90.4, has_emergency=has_emergency, active=active,
    )
    db_session.add(hospital)
    await db_session.flush()
    return hospital


async def test_emergency_is_public_without_auth(client):
    resp = await client.get("/api/v1/emergency")
    assert resp.status_code == 200


async def test_emergency_returns_bilingual_hotlines(client):
    resp = await client.get("/api/v1/emergency")
    body = resp.json()
    numbers = {h["number"]: h for h in body["hotlines"]}
    assert set(numbers) == {"999", "16263"}
    for hotline in numbers.values():
        assert hotline["label"]["en"]
        assert hotline["label"]["bn"]


async def test_emergency_only_returns_active_hospitals_with_emergency_department(
    client, db_session
):
    await _make_division(db_session, "e-dhaka")
    await _make_district(db_session, "e-dhaka-d", "e-dhaka")
    await _make_hospital(db_session, "e-h1", "e-dhaka-d", "e-dhaka", name_en="Has Emergency")
    await _make_hospital(
        db_session, "e-h2", "e-dhaka-d", "e-dhaka", has_emergency=False, name_en="No Emergency"
    )
    await _make_hospital(
        db_session, "e-h3", "e-dhaka-d", "e-dhaka", active=False, name_en="Inactive"
    )

    resp = await client.get("/api/v1/emergency")
    assert resp.status_code == 200
    names = {h["name"]["en"] for h in resp.json()["hospitals"]}
    assert "Has Emergency" in names
    assert "No Emergency" not in names
    assert "Inactive" not in names


async def test_emergency_filters_hospitals_by_division(client, db_session):
    await _make_division(db_session, "e-div-a")
    await _make_district(db_session, "e-dist-a", "e-div-a")
    await _make_hospital(db_session, "e-ha", "e-dist-a", "e-div-a", name_en="In Division A")

    await _make_division(db_session, "e-div-b")
    await _make_district(db_session, "e-dist-b", "e-div-b")
    await _make_hospital(db_session, "e-hb", "e-dist-b", "e-div-b", name_en="In Division B")

    resp = await client.get("/api/v1/emergency", params={"division": "e-div-a"})
    names = {h["name"]["en"] for h in resp.json()["hospitals"]}
    assert names == {"In Division A"}
