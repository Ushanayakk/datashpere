import pytest

from python_app.config import validate_database_url


def test_database_urls_require_an_explicit_allowed_host(monkeypatch) -> None:
    monkeypatch.setenv("ALLOWED_DATABASE_HOSTS", "db.example.com,127.0.0.1")
    assert validate_database_url(
        "mongodb://user:password@DB.EXAMPLE.COM:27017/data",
        {"mongodb"},
    ) == "db.example.com"
    with pytest.raises(ValueError, match="not in ALLOWED_DATABASE_HOSTS"):
        validate_database_url("postgresql://db.example.net/data", {"postgresql"})
    with pytest.raises(ValueError, match="supported protocol"):
        validate_database_url("https://db.example.com/data", {"mongodb"})
