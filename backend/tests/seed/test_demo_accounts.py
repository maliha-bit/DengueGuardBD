from app.config import settings
from app.models.enums import Role
from app.seed import seed
from app.services.security import verify_password

_FRESH_DEMO_USER = [
    {
        "role": Role.citizen,
        "email": "demo-accounts-test-citizen@dengueguard.bd",
        "name_en": "Test Citizen",
        "name_bn": "টেস্ট নাগরিক",
    },
]


async def test_build_demo_users_uses_settings_demo_password(db_session, monkeypatch):
    # A row under this email can't already exist in the real seeded data, so
    # build_demo_users is guaranteed to take its create-new path here.
    monkeypatch.setattr(seed, "DEMO_USERS", _FRESH_DEMO_USER)
    monkeypatch.setattr(settings, "demo_password", "Custom@Pass9")
    new_objects: list = []
    users = await seed.build_demo_users(db_session, new_objects)
    citizen = users[Role.citizen]
    assert verify_password("Custom@Pass9", citizen.password_hash)


async def test_build_demo_users_is_a_no_op_when_disabled(db_session, monkeypatch):
    monkeypatch.setattr(settings, "demo_accounts_enabled", False)
    new_objects: list = []
    users = await seed.build_demo_users(db_session, new_objects)
    assert users == {}
    assert new_objects == []
