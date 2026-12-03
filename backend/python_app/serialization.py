"""Helpers for returning MongoDB documents in the frontend's JSON format."""

from datetime import date, datetime
from typing import Any

from bson import ObjectId


def json_safe(value: Any) -> Any:
    """Recursively convert BSON identifiers and dates to JSON-compatible values."""
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, dict):
        return {key: json_safe(item) for key, item in value.items()}
    if isinstance(value, list):
        return [json_safe(item) for item in value]
    return value


def public_dataset(document: dict[str, Any]) -> dict[str, Any]:
    """Remove password material and normalize a dataset document for API output."""
    result = {key: value for key, value in document.items() if key != "password"}
    return json_safe(result)
