"""Runtime settings, read from environment variables (see .env.example)."""
from __future__ import annotations
import os
from dataclasses import dataclass, field


def _csv(name: str, default: str) -> list[str]:
    return [x.strip() for x in os.getenv(name, default).split(",") if x.strip()]


@dataclass(frozen=True)
class Settings:
    db_path: str = field(default_factory=lambda: os.getenv("CONTEXT_WAR_DB", "data/context_war.db"))
    cors_origins: list[str] = field(default_factory=lambda: _csv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"))
    max_files: int = field(default_factory=lambda: int(os.getenv("MAX_FILES", "12")))
    max_total_bytes: int = field(default_factory=lambda: int(os.getenv("MAX_TOTAL_MB", "25")) * 1024 * 1024)
    max_policy_chars: int = field(default_factory=lambda: int(os.getenv("MAX_POLICY_CHARS", "10000")))


def get_settings() -> Settings:
    return Settings()
