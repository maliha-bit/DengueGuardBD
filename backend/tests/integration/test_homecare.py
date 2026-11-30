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
