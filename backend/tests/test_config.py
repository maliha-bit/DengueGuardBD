import pytest
from pydantic import ValidationError

from app.config import REQUIRED_CORS_ORIGINS, Settings, _load_settings


def test_load_settings_raises_clear_message_when_database_url_missing(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setenv("JWT_SECRET", "x")
    with pytest.raises(RuntimeError, match="DATABASE_URL"):
        _load_settings(_env_file=None)


def test_load_settings_raises_clear_message_when_jwt_secret_missing(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql+asyncpg://u:p@h/db")
    monkeypatch.delenv("JWT_SECRET", raising=False)
    with pytest.raises(RuntimeError, match="JWT_SECRET"):
        _load_settings(_env_file=None)


def test_load_settings_lists_every_missing_var_in_one_message(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.delenv("JWT_SECRET", raising=False)
    with pytest.raises(RuntimeError, match="DATABASE_URL") as exc_info:
        _load_settings(_env_file=None)
    assert "JWT_SECRET" in str(exc_info.value)


def test_load_settings_reraises_non_missing_validation_errors(monkeypatch):
    # sanity check: _load_settings must not swallow validation errors that
    # aren't about a missing required var.
    with pytest.raises(ValidationError):
        _load_settings(_env_file=None, database_url="x", jwt_secret="y", env=123456)


def test_load_settings_reports_other_errors_alongside_a_missing_var(monkeypatch):
    # final-review finding: a missing var and an unrelated type error in the same
    # ValidationError must not cause the type error to be silently dropped — an
    # operator who fixes DATABASE_URL and redeploys should not then hit a brand
    # new, previously-hidden error.
    monkeypatch.delenv("DATABASE_URL", raising=False)
    with pytest.raises(RuntimeError) as exc_info:
        _load_settings(_env_file=None, jwt_secret="y", env=123456)
    message = str(exc_info.value)
    assert "DATABASE_URL" in message
    assert "ENV" in message


def test_cors_origins_list_always_includes_required_origins():
    s = Settings(_env_file=None, database_url="x", jwt_secret="y", cors_origins="https://example.com")
    assert set(REQUIRED_CORS_ORIGINS) <= set(s.cors_origins_list)
    assert "https://example.com" in s.cors_origins_list


def test_cors_origins_list_required_origins_present_even_when_unset():
    s = Settings(_env_file=None, database_url="x", jwt_secret="y", cors_origins="")
    assert set(s.cors_origins_list) == set(REQUIRED_CORS_ORIGINS)


def test_effective_test_database_url_refuses_to_fall_back_when_unset():
    s = Settings(_env_file=None, database_url="postgresql+asyncpg://u:p@h/db", jwt_secret="y")
    with pytest.raises(RuntimeError, match="TEST_DATABASE_URL"):
        _ = s.effective_test_database_url


def test_effective_test_database_url_uses_it_when_set():
    s = Settings(
        _env_file=None,
        database_url="postgresql+asyncpg://u:p@h/db",
        jwt_secret="y",
        test_database_url="postgresql+asyncpg://u:p@h/testdb",
    )
    assert s.effective_test_database_url == "postgresql+asyncpg://u:p@h/testdb"


def test_upload_folder_defaults_to_uploads():
    s = Settings(_env_file=None, database_url="x", jwt_secret="y")
    assert s.upload_folder == "uploads"


def test_upload_folder_reads_from_env(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "x")
    monkeypatch.setenv("JWT_SECRET", "y")
    monkeypatch.setenv("UPLOAD_FOLDER", "/data/uploads")
    s = Settings(_env_file=None)
    assert s.upload_folder == "/data/uploads"
