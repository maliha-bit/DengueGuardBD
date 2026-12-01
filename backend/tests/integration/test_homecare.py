EXPECTED_SECTION_KEYS = {"hydration", "fever", "avoid", "warning", "recovery"}


async def test_homecare_returns_all_sections_bilingual_with_source_and_reviewed_date(client):
    resp = await client.get("/api/v1/homecare")
    assert resp.status_code == 200
    body = resp.json()
    assert {section["key"] for section in body} == EXPECTED_SECTION_KEYS
    for section in body:
        assert section["title"]["en"]
        assert section["title"]["bn"]
        assert section["intro"]["en"]
        assert section["intro"]["bn"]
        assert section["source"]["en"]
        assert section["source"]["bn"]
        assert section["reviewedDate"]
        assert len(section["items"]) > 0
        for item in section["items"]:
            assert item["text"]["en"]
            assert item["text"]["bn"]


async def test_homecare_is_public_without_auth(client):
    resp = await client.get("/api/v1/homecare")
    assert resp.status_code == 200


async def test_dengue_still_warns_against_nsaids_by_default(client):
    resp = await client.get("/api/v1/homecare")
    body = resp.json()
    avoid = next(s for s in body if s["key"] == "avoid")
    item_keys = {item["key"] for item in avoid["items"]}
    assert {"ibuprofen", "aspirin"} <= item_keys


async def test_malaria_homecare_has_own_content(client):
    resp = await client.get("/api/v1/homecare", params={"disease": "malaria"})
    body = resp.json()
    assert {s["key"] for s in body} == EXPECTED_SECTION_KEYS
    avoid = next(s for s in body if s["key"] == "avoid")
    assert avoid["items"][0]["key"] == "stoppingEarly"
