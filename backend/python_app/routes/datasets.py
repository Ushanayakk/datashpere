"""Dataset upload, browsing, locking, and versioning endpoints."""

import asyncio
import json
import os
import random
import re
import shutil
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import bcrypt
from bson import ObjectId
from fastapi import APIRouter, File, Form, Header, HTTPException, Query, UploadFile
from pymongo import ASCENDING, DESCENDING

from ..database import get_database
from ..file_io import is_supported_upload, parse_upload, read_upload_headers
from ..serialization import json_safe, public_dataset
from ..statistics import is_missing, summarize_dataset

router = APIRouter()


def _upload_directory() -> Path:
    """Resolve the configured folder that owns retained upload files."""
    directory = Path(os.getenv("UPLOADS_DIR", "uploads"))
    if not directory.is_absolute():
        directory = Path(__file__).resolve().parents[2] / directory
    return directory.resolve()


def _owned_upload_path(raw_path: str) -> Path:
    """Reject stored paths that do not point inside the configured upload folder."""
    base = _upload_directory()
    candidate = Path(raw_path).resolve()
    candidate.relative_to(base)
    return candidate


def _object_id(value: str) -> ObjectId:
    """Validate route IDs before they are used in MongoDB queries."""
    if not ObjectId.is_valid(value):
        raise HTTPException(status_code=400, detail="Invalid dataset identifier.")
    return ObjectId(value)


def _password_matches(dataset: dict[str, Any], candidate: str | None) -> bool:
    """Verify bcrypt or legacy plaintext passwords and upgrade legacy hashes."""
    if not candidate or len(candidate.encode("utf-8")) > 72:
        return False
    stored = dataset.get("password") or ""
    if stored.startswith(("$2a$", "$2b$", "$2y$")):
        try:
            return bcrypt.checkpw(candidate.encode("utf-8"), stored.encode("utf-8"))
        except ValueError:
            return False
    if stored != candidate:
        return False
    get_database().datasets.update_one(
        {"_id": dataset["_id"]},
        {"$set": {"password": bcrypt.hashpw(candidate.encode("utf-8"), bcrypt.gensalt(12)).decode("ascii")}},
    )
    return True


def _dataset_or_404(dataset_id: ObjectId) -> dict[str, Any]:
    dataset = get_database().datasets.find_one({"_id": dataset_id})
    if dataset is None:
        raise HTTPException(status_code=404, detail="Dataset not found")
    return dataset


def _persist_rows(dataset_id: ObjectId, rows: list[dict[str, Any]]) -> None:
    """Insert dataset rows in batches using the legacy DatasetRow shape."""
    collection = get_database().datasetrows
    for start in range(0, len(rows), 1000):
        collection.insert_many([
            {"datasetId": dataset_id, "rowIndex": index + 1, "data": row}
            for index, row in enumerate(rows[start:start + 1000], start)
        ])


def _select_upload_rows(
    rows: list[dict[str, Any]],
    source_columns: list[str],
    selected_columns: list[str],
    load_type: str,
    start_row: int,
    end_row: int | None,
    sample_size: int,
) -> tuple[list[str], list[dict[str, Any]]]:
    columns = selected_columns or source_columns
    if any(column not in source_columns for column in columns):
        raise ValueError("A selected column was not found in the uploaded file.")
    if load_type not in {"full", "range", "sample"}:
        raise ValueError("loadType must be full, range, or sample.")
    selected = []
    sampled = 0
    for index, row in enumerate(rows, start=1):
        if load_type == "range" and (index < start_row or (end_row is not None and index > end_row)):
            continue
        if load_type == "sample":
            if sampled >= sample_size:
                continue
            if random.random() > 0.1:
                continue
            sampled += 1
        selected.append({column: row.get(column, "") for column in columns})
    return columns, selected


def _form_integer(value: str | None, default: int) -> int:
    """Parse optional numeric form values while tolerating blank browser fields."""
    try:
        return int(value) if value and value.strip() else default
    except ValueError:
        return default


@router.post("/upload")
async def upload_dataset(
    file: UploadFile = File(...),
    file_number: str | None = Form(None, alias="fileNumber"),
    dataset_type: str | None = Form(None, alias="type"),
    load_type: str = Form("full", alias="loadType"),
    start_row: str | None = Form("1", alias="startRow"),
    end_row: str | None = Form(None, alias="endRow"),
    sample_size: str | None = Form("5000", alias="sampleSize"),
    selected_columns: str | None = Form(None, alias="selectedColumns"),
) -> dict[str, Any]:
    """Parse an uploaded file, calculate metadata, and store its rows."""
    filename = file.filename or ""
    if not is_supported_upload(filename):
        await file.close()
        raise HTTPException(status_code=400, detail="Unsupported file type")
    if dataset_type is not None and dataset_type not in {"A", "B"}:
        await file.close()
        raise HTTPException(status_code=400, detail="Dataset type must be A or B.")
    file_path: Path | None = None
    keep_file = False
    try:
        upload_directory = _upload_directory()
        upload_directory.mkdir(parents=True, exist_ok=True)
        suffix = Path(filename).suffix.lower()
        temp_handle = tempfile.NamedTemporaryFile(delete=False, suffix=suffix, dir=upload_directory)
        file_path = Path(temp_handle.name)
        temp_handle.close()
        with file_path.open("wb") as target:
            shutil.copyfileobj(file.file, target)
        try:
            columns_json = json.loads(selected_columns) if selected_columns else []
        except json.JSONDecodeError as error:
            raise HTTPException(status_code=400, detail="selectedColumns must be a JSON array.") from error
        if not isinstance(columns_json, list) or any(not isinstance(item, str) for item in columns_json):
            raise HTTPException(status_code=400, detail="selectedColumns must be a JSON array of column names.")
        source_columns, parsed_rows = await asyncio.to_thread(parse_upload, file_path, filename)
        if not source_columns and suffix != ".pdf":
            raise HTTPException(status_code=400, detail="No headers found in the uploaded file.")
        end_row_number = _form_integer(end_row, 0) if end_row and end_row.strip() else None
        if end_row_number == 0:
            end_row_number = None
        columns, rows = _select_upload_rows(
            parsed_rows, source_columns, columns_json, load_type,
            max(1, _form_integer(start_row, 1)),
            end_row_number,
            max(1, _form_integer(sample_size, 5000) or 5000),
        )
        metadata = summarize_dataset(rows, columns)
        preview = rows[:100]
        document = {
            "name": filename,
            "uploadedAt": datetime.now(timezone.utc),
            "expiresAt": datetime.now(timezone.utc) + timedelta(days=1),
            "type": dataset_type,
            "fileNumber": file_number,
            "rows": len(parsed_rows) if load_type == "full" else len(rows),
            "columns": columns,
            "preview": preview,
            "filePath": str(file_path.resolve()),
            **metadata,
            "isVersion": False,
            "derivedFrom": None,
            "isLocked": False,
            "password": "",
        }
        result = get_database().datasets.insert_one(document)
        try:
            _persist_rows(result.inserted_id, rows)
        except Exception:
            get_database().datasets.delete_one({"_id": result.inserted_id})
            raise
        keep_file = True
        return json_safe({
            "_id": result.inserted_id,
            "name": filename,
            "rows": document["rows"],
            "columns": columns,
            "preview": preview,
            "statistics": metadata["statistics"],
            "dataTypes": metadata["dataTypes"],
            "missingValues": metadata["missingValues"],
        })
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=500, detail="Upload failed") from error
    finally:
        await file.close()
        if not keep_file and file_path:
            file_path.unlink(missing_ok=True)


@router.post("/upload/headers")
async def upload_headers(file: UploadFile = File(...)) -> dict[str, list[str]]:
    """Read uploaded column headers for the frontend's column-selection dialog."""
    filename = file.filename or ""
    if not is_supported_upload(filename):
        await file.close()
        raise HTTPException(status_code=400, detail="Unsupported file type")
    temp_path: Path | None = None
    try:
        temp = tempfile.NamedTemporaryFile(delete=False, suffix=Path(filename).suffix)
        temp_path = Path(temp.name)
        temp.close()
        with temp_path.open("wb") as target:
            shutil.copyfileobj(file.file, target)
        columns = await asyncio.to_thread(read_upload_headers, temp_path, filename)
        if not columns:
            raise HTTPException(status_code=400, detail="No headers found in the uploaded file.")
        return {"columns": columns}
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=400, detail="Failed to read headers") from error
    finally:
        await file.close()
        if temp_path:
            temp_path.unlink(missing_ok=True)


@router.get("/datasets/{dataset_id}/stats")
def dataset_stats(dataset_id: str) -> dict[str, Any]:
    """Recalculate numeric statistics from stored dataset rows."""
    key = _object_id(dataset_id)
    _dataset_or_404(key)
    rows = get_database().datasetrows.find({"datasetId": key}, {"data": 1})
    columns: dict[str, list[float]] = {}
    for item in rows:
        for column, value in item.get("data", {}).items():
            if is_missing(value):
                continue
            try:
                number = float(value)
            except (TypeError, ValueError):
                continue
            if number == number and abs(number) != float("inf"):
                columns.setdefault(column, []).append(number)
    from ..statistics import compute_stats

    return {column: compute_stats(values) for column, values in columns.items()}


@router.get("/datasets")
def list_datasets(
    type: str | None = None,
    fileNumber: str | None = None,
    search: str | None = None,
    sort: str = "latest",
) -> list[dict[str, Any]]:
    """List permanent datasets with the existing search and sort filters."""
    query: dict[str, Any] = {"expiresAt": None}
    if type:
        query["type"] = type
    if fileNumber:
        query["fileNumber"] = fileNumber
    if search:
        query["name"] = {"$regex": re.escape(search), "$options": "i"}
    order = {"latest": [("uploadedAt", DESCENDING)], "oldest": [("uploadedAt", ASCENDING)],
             "fileNumber": [("fileNumber", ASCENDING)]}.get(sort, [])
    datasets = get_database().datasets.find(query, {"password": 0}).sort(order)
    return [public_dataset(item) for item in datasets]


@router.get("/datasets/recent")
def recent_datasets() -> list[dict[str, Any]]:
    """List temporary uploads, newest first."""
    items = get_database().datasets.find(
        {"expiresAt": {"$ne": None}}, {"password": 0}
    ).sort("uploadedAt", DESCENDING)
    return [public_dataset(item) for item in items]


@router.get("/datasets/fileNumbers")
def dataset_file_numbers(type: str | None = None) -> list[dict[str, Any]]:
    """Return file-number choices for dataset filters."""
    query = {"type": type} if type else {}
    items = get_database().datasets.find(query, {"fileNumber": 1, "name": 1, "password": 0})
    return [json_safe(item) for item in items]


@router.get("/datasets/{dataset_id}")
def get_dataset(dataset_id: str) -> dict[str, Any]:
    """Return dataset metadata and up to 100 stored preview rows."""
    key = _object_id(dataset_id)
    dataset = _dataset_or_404(key)
    rows = get_database().datasetrows.find({"datasetId": key}).sort("rowIndex", ASCENDING).limit(100)
    dataset["preview"] = [row.get("data", {}) for row in rows]
    return public_dataset(dataset)


@router.get("/datasets/{dataset_id}/full")
def get_dataset_full(dataset_id: str) -> dict[str, Any]:
    """Return dataset metadata and all stored row data."""
    key = _object_id(dataset_id)
    dataset = _dataset_or_404(key)
    rows = get_database().datasetrows.find({"datasetId": key}).sort("rowIndex", ASCENDING)
    dataset["data"] = [row.get("data", {}) for row in rows]
    return public_dataset(dataset)


@router.delete("/datasets/{dataset_id}")
def delete_dataset(dataset_id: str) -> dict[str, bool]:
    """Delete dataset metadata, row documents, and its retained upload file."""
    key = _object_id(dataset_id)
    database = get_database()
    dataset = database.datasets.find_one({"_id": key})
    if dataset and dataset.get("filePath"):
        try:
            _owned_upload_path(dataset["filePath"]).unlink(missing_ok=True)
        except (OSError, ValueError):
            pass
    database.datasets.delete_one({"_id": key})
    database.datasetrows.delete_many({"datasetId": key})
    return {"success": True}


@router.post("/datasets/{dataset_id}/lock")
def lock_dataset(
    dataset_id: str,
    x_dataset_password: str | None = Header(None, alias="X-Dataset-Password"),
) -> dict[str, Any]:
    """Set or change the dataset password using a bcrypt hash."""
    key = _object_id(dataset_id)
    if not x_dataset_password or len(x_dataset_password.encode("utf-8")) > 72:
        raise HTTPException(
            status_code=400,
            detail="Provide a password of no more than 72 UTF-8 bytes in the X-Dataset-Password header.",
        )
    _dataset_or_404(key)
    hashed = bcrypt.hashpw(x_dataset_password.encode("utf-8"), bcrypt.gensalt(12)).decode("ascii")
    get_database().datasets.update_one({"_id": key}, {"$set": {"isLocked": True, "password": hashed}})
    return {"success": True, "isLocked": True}


@router.post("/datasets/{dataset_id}/unlock")
def unlock_dataset(
    dataset_id: str,
    x_dataset_password: str | None = Header(None, alias="X-Dataset-Password"),
) -> dict[str, Any]:
    """Remove a dataset lock after verifying the header password."""
    key = _object_id(dataset_id)
    dataset = get_database().datasets.find_one({"_id": key})
    if dataset is None:
        raise HTTPException(status_code=404, detail="Dataset not found")
    if not dataset.get("isLocked") or not _password_matches(dataset, x_dataset_password):
        raise HTTPException(status_code=403, detail="Incorrect password")
    get_database().datasets.update_one({"_id": key}, {"$set": {"isLocked": False, "password": ""}})
    return {"success": True, "isLocked": False}


@router.post("/datasets/{dataset_id}/verify-lock")
def verify_dataset_lock(
    dataset_id: str,
    x_dataset_password: str | None = Header(None, alias="X-Dataset-Password"),
) -> dict[str, bool]:
    """Verify a password without opening or changing a locked dataset."""
    dataset = get_database().datasets.find_one({"_id": _object_id(dataset_id)})
    if dataset is None:
        raise HTTPException(status_code=404, detail="Dataset not found")
    if dataset.get("isLocked") and not _password_matches(dataset, x_dataset_password):
        raise HTTPException(status_code=403, detail="Incorrect password")
    return {"success": True}


@router.get("/datasets/{dataset_id}/page")
def dataset_page(
    dataset_id: str,
    page: int = Query(1, ge=1),
    limit: int = Query(100, ge=1, le=5000),
) -> dict[str, Any]:
    """Return one bounded page of dataset rows for the data table."""
    key = _object_id(dataset_id)
    dataset = _dataset_or_404(key)
    total_rows = dataset.get("rows", 0)
    items = get_database().datasetrows.find({"datasetId": key}).sort("rowIndex", ASCENDING)
    items = items.skip((page - 1) * limit).limit(limit)
    return {
        "columns": dataset.get("columns", []),
        "rows": [item.get("data", {}) for item in items],
        "totalRows": total_rows,
        "currentPage": page,
        "totalPages": (total_rows + limit - 1) // limit,
    }


@router.get("/datasets/{dataset_id}/graph")
def dataset_graph(dataset_id: str, limit: int = Query(5000, ge=1, le=50000)) -> dict[str, Any]:
    """Return a bounded row-ordered sample used by visualizations."""
    key = _object_id(dataset_id)
    _dataset_or_404(key)
    rows = get_database().datasetrows.find({"datasetId": key}).sort("rowIndex", ASCENDING).limit(limit)
    return {"rows": [row.get("data", {}) for row in rows]}


@router.post("/datasets/{dataset_id}/permanent")
def save_dataset_permanently(dataset_id: str, body: dict[str, Any]) -> dict[str, Any]:
    """Promote a temporary dataset to permanent saved-dataset status."""
    dataset_type, file_number, name = body.get("type"), body.get("fileNumber"), body.get("name")
    if not isinstance(dataset_type, str) or dataset_type not in {"A", "B"} or file_number is None:
        raise HTTPException(status_code=400, detail="type and fileNumber are required")
    key = _object_id(dataset_id)
    database = get_database()
    if database.datasets.find_one({"type": dataset_type, "fileNumber": str(file_number)}):
        raise HTTPException(status_code=400, detail="Dataset already exists")
    result = database.datasets.update_one(
        {"_id": key},
        {"$set": {"type": dataset_type, "fileNumber": str(file_number), "name": name, "expiresAt": None}},
    )
    if not result.matched_count:
        raise HTTPException(status_code=404, detail="Dataset not found")
    return {"success": True, "message": "Dataset saved permanently"}


@router.post("/datasets/{dataset_id}/version")
def create_dataset_version(dataset_id: str, body: dict[str, Any]) -> dict[str, Any]:
    """Save cleaned rows as an isolated dataset with recomputed statistics."""
    dataset_type = body.get("type")
    file_number = body.get("fileNumber")
    cleaned_data = body.get("cleanedData")
    if (
        not isinstance(dataset_type, str)
        or dataset_type not in {"A", "B"}
        or file_number is None
        or not isinstance(cleaned_data, list)
    ):
        raise HTTPException(status_code=400, detail="Missing parameters or cleaned data array")
    if any(not isinstance(row, dict) for row in cleaned_data):
        raise HTTPException(status_code=400, detail="cleanedData must contain row objects.")
    key = _object_id(dataset_id)
    database = get_database()
    if database.datasets.find_one({"type": dataset_type, "fileNumber": str(file_number)}):
        raise HTTPException(status_code=400, detail="Dataset version reference already exists")
    original = _dataset_or_404(key)
    columns = body.get("cleanedColumns")
    if not isinstance(columns, list):
        columns = original.get("columns", [])
    metadata = summarize_dataset(cleaned_data, columns)
    document = {
        "name": body.get("name"),
        "uploadedAt": datetime.now(timezone.utc),
        "expiresAt": None,
        "type": dataset_type,
        "fileNumber": str(file_number),
        "rows": len(cleaned_data),
        "columns": columns,
        "preview": cleaned_data[:100],
        **metadata,
        "filePath": None,
        "isVersion": True,
        "derivedFrom": str(key),
        "isLocked": False,
        "password": "",
    }
    new_id = database.datasets.insert_one(document).inserted_id
    try:
        _persist_rows(new_id, cleaned_data)
    except Exception:
        database.datasets.delete_one({"_id": new_id})
        database.datasetrows.delete_many({"datasetId": new_id})
        raise
    return {
        "success": True,
        "message": "New independent dataset version written successfully",
        "_id": str(new_id),
    }
