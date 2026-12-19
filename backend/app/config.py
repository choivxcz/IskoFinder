"""All environment-specific values come from env vars / .env. Nothing secret is hardcoded."""
import os
from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    env: str = "production"  # fail closed; local dev sets ENV=development in .env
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
    gemini_model: str = "gemini-3.1-flash-lite"  # lite: ~8 s per post and a larger free quota than flash
    gemini_for_assistant: bool = False
    assistant_llm_daily_limit: int = 2000  # global cap on PAID assistant answers/day; a public endpoint must not run up an unbounded AI bill
    gemini_thinking: str = "low"  # Gemini 3 defaults to "high", which made each extraction take minutes
    # Web search for WEB_SEARCH/town sources. Free plan: 1,000 credits a month, no card (app.tavily.com). When set it is
    # used instead of the AI provider's own search; the AI provider still reads the results.
    tavily_api_key: str = ""

    # Discovery
    scheduler_enabled: bool = True
    scheduler_tick_seconds: int = 60
    http_user_agent: str = "IskoFinderBot/1.0 (+scholarship discovery; respects robots.txt)"
    max_pages_per_source: int = 15
    # Auto-create one daily web search per student town ("Pagsanjan Laguna scholarship ..."). Needs an AI key with search.
    town_search_enabled: bool = True
    town_search_limit: int = 20  # max towns with a saved search; keeps a free search quota from running out
    name_search_limit: int = 60  # includes the ~15 COMMON_SEARCHES  # max scholarship/organisation names searched on the web when the index had nothing
    town_search_retry_days: int = 7  # a town whose saved results all expired is searched again after this many days
    facebook_graph_token: str = ""  # Page Public Content Access requires Meta app review
    facebook_graph_version: str = "v21.0"

    # Notifications
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = "IskoFinder <no-reply@iskolarfinder.local>"
    site_url: str = ""  # the website, for links in emails; never taken from the request, whose Host header can be faked
    expo_push_enabled: bool = True

    # Serverless (Vercel): no background thread survives a request, so scans run from /api/cron/tick and searches inline.
    cron_secret: str = ""  # Bearer token Vercel Cron and GitHub Actions send to /api/cron/tick
    # The web app's proxy sends the visitor's IP in X-Client-IP with this secret; without it the socket address is used.
    proxy_secret: str = ""

    @field_validator("database_url")
    @classmethod
    def _driver(cls, v: str) -> str:  # Neon/Heroku style URLs -> the psycopg 3 driver SQLAlchemy needs
        for p in ("postgres://", "postgresql://"):
            if v.startswith(p):
                return "postgresql+psycopg://" + v[len(p):]
        return v

    @property
    def web_url(self) -> str:
        return (self.site_url or ("http://localhost:3000" if self.is_dev else "https://iskofinder.vercel.app")).rstrip("/")

    @property
    def is_dev(self) -> bool:
        return self.env == "development"

    @property
    def background_scheduler(self) -> bool:
        return self.scheduler_enabled and not os.environ.get("VERCEL")


@lru_cache
def get_settings() -> Settings:
    return Settings()
