"""Configuration. Model identifiers are single config values per provider so a
deprecated free model is a one-line fix (SRS §7 risk table)."""
from __future__ import annotations

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    ai_provider: str = os.getenv("AI_PROVIDER", "auto")  # auto | groq_gemini | claude | mock
    groq_api_key: str = os.getenv("GROQ_API_KEY", "")
    gemini_api_key: str = os.getenv("GEMINI_API_KEY", "")
    anthropic_api_key: str = os.getenv("ANTHROPIC_API_KEY", "")
    openrouter_api_key: str = os.getenv("OPENROUTER_API_KEY", "")

    groq_model: str = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")
    gemini_model: str = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
    claude_model: str = os.getenv("CLAUDE_MODEL", "claude-sonnet-4-6")
    openrouter_model: str = os.getenv("OPENROUTER_MODEL", "meta-llama/llama-3.3-70b-instruct:free")
    session_timeout_minutes: int = int(os.getenv("SESSION_TIMEOUT_MINUTES", "30"))

    database_url: str = os.getenv("DATABASE_URL", "sqlite:///./medibridge.db")


def get_settings() -> Settings:
    return Settings()
