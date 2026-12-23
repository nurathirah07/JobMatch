from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "sqlite:///./jobmatch.db"
    jwt_secret: str = Field(min_length=32)
    jwt_expire_hours: int = 24
    gemini_api_key: str = ""
    gemini_model: str = ""
    cors_origins: str = "http://localhost:3000"
    max_upload_mb: int = 5
    # The public demo account (M3 plan T10); scripts/seed_demo.py builds it.
    demo_email: str = ""
    demo_password: str = ""

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
