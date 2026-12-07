from pydantic import ValidationError
from pydantic_settings import BaseSettings, SettingsConfigDict

REQUIRED_CORS_ORIGINS = ("https://maliha-bit.github.io", "http://localhost:5173")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str
    jwt_secret: str
    cors_origins: str = ""
    upload_folder: str = "uploads"
    env: str = "development"
    # Required for the test suite: a separate Neon branch/database so a test
    # run can never compete with, or write against, the real database. Unset
    # in production, where nothing reads this. See effective_test_database_url.
    test_database_url: str | None = None
    # Local disk path for uploaded lab report files (dev only — see Storage in
    # app/services/storage.py for the interface that lets this move to cloud storage).
    upload_dir: str = "var/uploads"
    # Password the seed script hashes for every demo account (see app/seed/seed.py).
    # Override on a real deployment so the public demo password isn't reused there.
    demo_password: str = "Demo@1234"
    # When False, a seed run creates no demo accounts at all. Only affects *future*
    # seed runs -- it does not retroactively remove or lock out demo rows an earlier
    # seed already created; re-seed with --reset (or delete those rows) for that.
    demo_accounts_enabled: bool = True

    @property
    def cors_origins_list(self) -> list[str]:
        # Always allow the GitHub Pages frontend and local dev, regardless of
        # whatever CORS_ORIGINS is set to in the environment.
        configured = {origin.strip() for origin in self.cors_origins.split(",") if origin.strip()}
        return sorted(configured | set(REQUIRED_CORS_ORIGINS))

    @property
    def effective_test_database_url(self) -> str:
        # The test suite must never silently fall back to DATABASE_URL -- that would
        # let a test run contend with, or even mutate, the real/production database.
        if self.test_database_url is None:
            raise RuntimeError(
                "TEST_DATABASE_URL is not set. The test suite refuses to run against "
                "DATABASE_URL. Set TEST_DATABASE_URL in backend/.env to a separate "
                "Neon branch (see backend/.env.example)."
            )
        return self.test_database_url


def _load_settings(**overrides) -> Settings:
    try:
        return Settings(**overrides)
    except ValidationError as exc:
        missing = [str(err["loc"][0]).upper() for err in exc.errors() if err["type"] == "missing"]
        other = [err for err in exc.errors() if err["type"] != "missing"]
        if not missing:
            raise
        message = "Missing required environment variable(s): " + ", ".join(missing) + "."
        if other:
            message += " Also invalid: " + "; ".join(
                f"{str(err['loc'][0]).upper()}: {err['msg']}" for err in other
            ) + "."
        message += (
            " Set them in backend/.env (see backend/.env.example) or in your hosting "
            "provider's dashboard before starting the app."
        )
        raise RuntimeError(message) from None


settings = _load_settings()
