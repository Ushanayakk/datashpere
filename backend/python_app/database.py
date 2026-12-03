"""MongoDB connection lifecycle and collection access."""

import os
from typing import Any

from pymongo import MongoClient
from pymongo.database import Database
from pymongo.errors import ConfigurationError

from .config import required_setting, validate_database_url

_client: MongoClient | None = None
_database: Database[dict[str, Any]] | None = None


def connect_mongodb() -> Database[dict[str, Any]]:
    """Connect to MongoDB, verify connectivity, and create compatibility indexes."""
    global _client, _database
    connection_url = required_setting("MONGO_URI")
    validate_database_url(connection_url, {"mongodb", "mongodb+srv"})
    _client = MongoClient(connection_url, serverSelectionTimeoutMS=10000)
    _client.admin.command("ping")
    database_name = os.getenv("MONGO_DB_NAME")
    database = (
        _client[database_name]
        if database_name
        else _default_database()
    )
    _database = database
    database.datasets.create_index("expiresAt", expireAfterSeconds=0)
    database.datasetrows.create_index([("datasetId", 1), ("rowIndex", 1)])
    database.pipelines.create_index("name", unique=True)
    database.pipelineruns.create_index("runAt")
    return database


def _default_database() -> Database[dict[str, Any]]:
    """Use the URI database or MongoDB's conventional ``test`` fallback."""
    if _client is None:
        raise RuntimeError("MongoDB client is not initialized.")
    try:
        return _client.get_default_database()
    except ConfigurationError:
        return _client["test"]


def close_mongodb() -> None:
    """Close the active MongoDB client during application shutdown."""
    global _client, _database
    if _client is not None:
        _client.close()
    _client = None
    _database = None


def get_database() -> Database[dict[str, Any]]:
    """Return the connected Mongo database for route handlers."""
    if _database is None:
        raise RuntimeError("MongoDB connection is not initialized.")
    return _database
