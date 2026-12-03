"""Environment-backed configuration and connection URL validation."""

import os
from pathlib import Path
from urllib.parse import urlsplit

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parents[1]
load_dotenv(BACKEND_DIR / ".env")


def allowed_database_hosts() -> set[str]:
    """Return configured database hosts without exposing credentials."""
    return {
        host.strip().lower()
        for host in os.getenv("ALLOWED_DATABASE_HOSTS", "").split(",")
        if host.strip()
    }


def validate_database_url(connection_url: str, allowed_schemes: set[str]) -> str:
    """Validate a database URL's scheme and host, then return its hostname."""
    parsed = urlsplit(connection_url)
    if parsed.scheme not in allowed_schemes or not parsed.hostname:
        raise ValueError("A valid database URL with a supported protocol is required.")
    if parsed.hostname.lower() not in allowed_database_hosts():
        raise ValueError(
            f'Database host "{parsed.hostname}" is not in ALLOWED_DATABASE_HOSTS.'
        )
    return parsed.hostname


def required_setting(name: str) -> str:
    """Return a required environment setting or raise a safe configuration error."""
    value = os.getenv(name)
    if not value:
        raise RuntimeError(f"{name} must be configured in backend/.env.")
    return value
