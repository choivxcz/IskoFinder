"""All environment-specific values come from env vars / .env. Nothing secret is hardcoded."""
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    env: str = "development"
    database_url: str = "sqlite:///./iskolarfinder.db"
    # JWT signing key. Must be overridden outside development (checked in main.py).
    secret_key: str = "dev-only-insecure-secret-change-me"
    # Fernet key for sensitive profile fields (income, PWD/IP status). Generate with
    # python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
    field_encryption_key: str = ""
    access_token_minutes: int = 60 * 24 * 7
    cors_origins: str = "http://localhost:3000,http://localhost:8081"

    # AI provider. Empty key -> heuristic (non-LLM) extraction and retrieval-only assistant.
    anthropic_api_key: str = ""
    llm_model: str = "claude-opus-5-5"
    llm_effort: str = "medium"
    # Free alternative, used only when ANTHROPIC_API_KEY is empty. Free-tier inputs may be used by Google to improve
    # its products, so student questions stay off it unless GEMINI_FOR_ASSISTANT=true.
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3-flash-preview"  # shortcut: preview names get retired; update when Google renames it
    gemini_for_assistant: bool = False

    # Discovery
    scheduler_enabled: bool = True
    scheduler_tick_seconds: int = 60
    http_user_agent: str = "IskolarFinderBot/1.0 (+scholarship discovery; respects robots.txt)"
    max_pages_per_source: int = 15
    facebook_graph_token: str = ""  # Page Public Content Access requires Meta app review
    facebook_graph_version: str = "v21.0"

    # Notifications
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = "IskolarFinder <no-reply@iskolarfinder.local>"
    expo_push_enabled: bool = True

    @property
    def is_dev(self) -> bool:
        return self.env == "development"


@lru_cache
def get_settings() -> Settings:
    return Settings()
