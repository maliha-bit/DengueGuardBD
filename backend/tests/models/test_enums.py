from app.models.enums import Disease


def test_disease_members():
    assert [d.value for d in Disease] == ["dengue", "chikungunya", "malaria"]
