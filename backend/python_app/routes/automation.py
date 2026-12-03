"""Pipeline, integration, export, and watched-folder schedule endpoints."""

import csv
import hashlib
import http.client
import ipaddress
import json
import os
import re
import shutil
import socket
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

import pyarrow as pa
import pyarrow.parquet as parquet
import psycopg
from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from bson import ObjectId
from fastapi import APIRouter, BackgroundTasks, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from psycopg import sql
from psycopg.rows import dict_row

from ..config import validate_database_url
from ..database import get_database
from ..file_io import read_data_file
from ..serialization import json_safe
from ..transformations import apply_pipeline

router = APIRouter()
_scheduler = BackgroundScheduler(timezone="UTC")
_active_schedules: set[str] = set()
_IDENTIFIER = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
_MAX_UPLOAD = 50 * 1024 * 1024
_MAX_API_RESPONSE = 10 * 1024 * 1024
_BACKEND = Path(__file__).resolve().parents[2]
_EXPORT_DIR = Path(os.getenv("PIPELINE_EXPORTS_DIR", "exports"))
if not _EXPORT_DIR.is_absolute():
    _EXPORT_DIR = _BACKEND / _EXPORT_DIR
_SCHEDULE_BASE = Path(os.getenv("SCHEDULED_FOLDER_BASE", "scheduled-inputs"))
if not _SCHEDULE_BASE.is_absolute():
    _SCHEDULE_BASE = _BACKEND / _SCHEDULE_BASE


def _id(value: str, label: str = "identifier") -> ObjectId:
    if not ObjectId.is_valid(value):
        raise HTTPException(status_code=400, detail=f"Invalid {label}.")
    return ObjectId(value)


def _collection_name(value: Any) -> str:
    name = str(value or "")
    if not _IDENTIFIER.fullmatch(name):
        raise ValueError("Database table and column names must use letters, numbers, and underscores, and start with a letter or underscore.")
    return name


def _write_run_export(run_id: ObjectId, rows: list[dict[str, Any]], columns: list[str]) -> Path:
    """Write pipeline rows to a quoted CSV export."""
    _EXPORT_DIR.mkdir(parents=True, exist_ok=True)
    if not ObjectId.is_valid(str(run_id)):
        raise ValueError("Invalid run identifier.")
    path = _EXPORT_DIR / f"{run_id}.csv"
    with path.open("w", encoding="utf-8-sig", newline="") as output:
        writer = csv.writer(output)
        if columns:
            writer.writerow(columns)
        for row in rows:
            writer.writerow(["" if row.get(column) is None else row.get(column) for column in columns])
    return path


def _run_document(run_id: ObjectId, values: dict[str, Any]) -> dict[str, Any]:
    return {
        "_id": run_id,
        "runAt": datetime.now(timezone.utc),
        "rowsIn": 0,
        "rowsOut": 0,
        "stepsApplied": [],
        "errorMessages": [],
        "outputFile": "",
        **values,
    }


def _save_successful_run(values: dict[str, Any], rows: list[dict[str, Any]]) -> dict[str, Any]:
    run_id = ObjectId()
    path = _write_run_export(run_id, rows, list(rows[0]) if rows else [])
    document = _run_document(run_id, {**values, "outputFile": str(path), "status": "success"})
    try:
        get_database().pipelineruns.insert_one(document)
        return document
    except Exception:
        path.unlink(missing_ok=True)
        raise


def _public_run(run: dict[str, Any]) -> dict[str, Any]:
    """Hide internal export paths and expose download availability."""
    result = {key: value for key, value in run.items() if key != "outputFile"}
    expected = _EXPORT_DIR / f"{run['_id']}.csv"
    result["hasDownload"] = bool(run.get("outputFile") and Path(run["outputFile"]).resolve() == expected.resolve() and expected.exists())
    return json_safe(result)


def _cron_trigger(expression: str) -> CronTrigger:
    parts = expression.split()
    if len(parts) == 5:
        return CronTrigger.from_crontab(expression, timezone="UTC")
    if len(parts) == 6:
        return CronTrigger(
            second=parts[0], minute=parts[1], hour=parts[2],
            day=parts[3], month=parts[4], day_of_week=parts[5], timezone="UTC",
        )
    raise ValueError("A cron expression must contain five or six fields.")


def _allowed_folder(folder: str) -> Path:
    """Resolve a watched folder and prevent it from escaping the configured base."""
    _SCHEDULE_BASE.mkdir(parents=True, exist_ok=True)
    base = _SCHEDULE_BASE.resolve()
    requested = Path(folder).resolve(strict=True)
    if not requested.is_dir():
        raise ValueError("The watched path must be a folder.")
    try:
        requested.relative_to(base)
    except ValueError as error:
        raise ValueError("The watched folder must be inside SCHEDULED_FOLDER_BASE.") from error
    return requested


def _is_public_address(address: str) -> bool:
    try:
        ip = ipaddress.ip_address(address)
        return ip.is_global and not ip.is_multicast and not ip.is_reserved
    except ValueError:
        return False


def _validated_public_url(value: Any) -> tuple[Any, str]:
    """Validate an external URL and resolve all addresses before connecting."""
    if not isinstance(value, str):
        raise ValueError("Enter a valid HTTP or HTTPS URL.")
    parsed = urlsplit(value)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname or parsed.username or parsed.password:
        raise ValueError("Only public HTTP(S) URLs without embedded credentials are supported.")
    if parsed.port and parsed.port != (443 if parsed.scheme == "https" else 80):
        raise ValueError("API extraction is limited to the standard HTTP and HTTPS ports.")
    try:
        addresses = socket.getaddrinfo(parsed.hostname, parsed.port or (443 if parsed.scheme == "https" else 80), type=socket.SOCK_STREAM)
    except OSError as error:
        raise ValueError("The URL host could not be resolved.") from error
    unique = list(dict.fromkeys(item[4][0] for item in addresses))
    if not unique or any(not _is_public_address(address) for address in unique):
        raise ValueError("The URL must resolve only to public IP addresses.")
    return parsed, unique[0]


class _PinnedHTTPConnection(http.client.HTTPConnection):
    def __init__(self, host: str, address: str, timeout: int):
        super().__init__(host, port=80, timeout=timeout)
        self._pinned_address = address

    def connect(self) -> None:
        self.sock = socket.create_connection((self._pinned_address, self.port), self.timeout)


class _PinnedHTTPSConnection(http.client.HTTPSConnection):
    def __init__(self, host: str, address: str, timeout: int):
        super().__init__(host, port=443, timeout=timeout)
        self._pinned_address = address

    def connect(self) -> None:
        raw_socket = socket.create_connection((self._pinned_address, self.port), self.timeout)
        self.sock = self._context.wrap_socket(raw_socket, server_hostname=self.host)


def _fetch_public_json(parsed: Any, address: str) -> Any:
    """Fetch bounded JSON from the already-validated pinned IP address."""
    connection_type = _PinnedHTTPSConnection if parsed.scheme == "https" else _PinnedHTTPConnection
    connection = connection_type(parsed.hostname, address, timeout=15)
    path = parsed.path or "/"
    if parsed.query:
        path += f"?{parsed.query}"
    try:
        connection.request("GET", path, headers={"Accept": "application/json"})
        response = connection.getresponse()
        if response.status < 200 or response.status >= 300:
            raise ValueError(f"Source returned HTTP {response.status}.")
        if int(response.getheader("Content-Length", "0") or "0") > _MAX_API_RESPONSE:
            raise ValueError("The API response exceeds the 10 MB limit.")
        payload = response.read(_MAX_API_RESPONSE + 1)
        if len(payload) > _MAX_API_RESPONSE:
            raise ValueError("The API response exceeds the 10 MB limit.")
        return json.loads(payload.decode("utf-8"))
    finally:
        connection.close()


def _extract_rows(payload: Any) -> list[dict[str, Any]]:
    rows = payload if isinstance(payload, list) else (
        payload.get("data") or payload.get("results") or payload.get("items")
        if isinstance(payload, dict) else None
    )
    if not isinstance(rows, list) or any(not isinstance(row, dict) for row in rows):
        raise ValueError("The URL must return a JSON array of row objects or an object containing data, results, or items.")
    return rows


def _postgres_url() -> str:
    connection_url = os.getenv("POSTGRES_URI", "")
    validate_database_url(connection_url, {"postgres", "postgresql"})
    return connection_url


def _replace_scheduled_rows(collection_name: str, key: str, rows: list[dict[str, Any]], previous_count: int) -> None:
    """Replace the prior scheduled output using stable content-derived Mongo IDs."""
    collection_name = _collection_name(collection_name)
    collection = get_database()[collection_name]
    count = max(previous_count, len(rows))
    ids = [
        ObjectId(hashlib.sha256(f"{key}:{index}".encode("utf-8")).digest()[:12])
        for index in range(count)
    ]
    if ids:
        collection.delete_many({"_id": {"$in": ids}})
    if rows:
        collection.insert_many([{**row, "_id": ids[index]} for index, row in enumerate(rows)])


def _run_scheduled_folder(schedule_id: str) -> None:
    """Process changed files in a saved schedule, recording each run outcome."""
    if schedule_id in _active_schedules:
        return
    _active_schedules.add(schedule_id)
    database = get_database()
    schedule_key = ObjectId(schedule_id)
    schedule = database.pipelineschedules.find_one({"_id": schedule_key})
    if schedule is None:
        _active_schedules.discard(schedule_id)
        return
    pipeline = database.pipelines.find_one({"_id": schedule["pipelineId"]})
    rows_in = 0
    current_file = schedule.get("folder", "")
    errors = []
    try:
        if pipeline is None:
            raise ValueError("Scheduled pipeline no longer exists.")
        folder = _allowed_folder(schedule["folder"])
        processed = schedule.get("processedFiles") or {}
        for file_path in folder.iterdir():
            if file_path.suffix.lower() not in {".csv", ".txt", ".xlsx"} or not file_path.is_file():
                continue
            current_file = file_path.name
            try:
                if file_path.stat().st_size > _MAX_UPLOAD:
                    raise ValueError("Watched files are limited to 50 MB.")
                content_hash = hashlib.sha256(file_path.read_bytes()).hexdigest()
                previous = processed.get(file_path.name)
                previous_hash = previous.get("hash") if isinstance(previous, dict) else previous
                if previous_hash == content_hash:
                    continue
                source_rows = read_data_file(file_path, file_path.name)
                rows_in = len(source_rows)
                output = apply_pipeline(source_rows, pipeline.get("steps", []))
                run_id = ObjectId()
                export_path = _write_run_export(run_id, output, list(output[0]) if output else [])
                run = _run_document(run_id, {
                    "pipelineId": pipeline["_id"],
                    "pipelineName": pipeline["name"],
                    "fileName": file_path.name,
                    "rowsIn": rows_in,
                    "rowsOut": len(output),
                    "stepsApplied": pipeline.get("steps", []),
                    "outputFile": str(export_path),
                    "status": "success",
                })
                try:
                    _replace_scheduled_rows(
                        schedule["targetCollection"],
                        f"{schedule_id}:{file_path.name.lower()}",
                        output,
                        int(previous.get("rowCount", 0)) if isinstance(previous, dict) else 0,
                    )
                    database.pipelineruns.insert_one(run)
                except Exception:
                    export_path.unlink(missing_ok=True)
                    raise
                processed[file_path.name] = {"hash": content_hash, "rowCount": len(output)}
                database.pipelineschedules.update_one(
                    {"_id": schedule_key},
                    {"$set": {"processedFiles": processed, "lastRunAt": datetime.now(timezone.utc)}},
                )
            except Exception as error:
                errors.append(f"{file_path.name}: {error}")
                database.pipelineruns.insert_one(_run_document(ObjectId(), {
                    "pipelineId": pipeline["_id"],
                    "pipelineName": pipeline["name"],
                    "fileName": file_path.name,
                    "rowsIn": rows_in,
                    "stepsApplied": pipeline.get("steps", []),
                    "errorMessages": [str(error)],
                    "status": "failed",
                }))
        database.pipelineschedules.update_one(
            {"_id": schedule_key},
            {"$set": {
                "processedFiles": processed,
                "lastRunAt": datetime.now(timezone.utc),
                "lastError": "; ".join(errors),
            }},
        )
    except Exception as error:
        database.pipelineschedules.update_one(
            {"_id": schedule_key},
            {"$set": {"lastRunAt": datetime.now(timezone.utc), "lastError": str(error)}},
        )
        database.pipelineruns.insert_one(_run_document(ObjectId(), {
            "pipelineId": schedule.get("pipelineId"),
            "pipelineName": pipeline.get("name", schedule.get("name", "")) if pipeline else schedule.get("name", ""),
            "fileName": current_file,
            "rowsIn": rows_in,
            "stepsApplied": pipeline.get("steps", []) if pipeline else [],
            "errorMessages": [str(error)],
            "status": "failed",
        }))
    finally:
        _active_schedules.discard(schedule_id)


def _register_schedule(schedule: dict[str, Any]) -> None:
    """Start or stop the cron task associated with a schedule document."""
    key = str(schedule["_id"])
    job_id = f"pipeline-schedule-{key}"
    if _scheduler.get_job(job_id):
        _scheduler.remove_job(job_id)
    if schedule.get("enabled", True):
        _scheduler.add_job(
            _run_scheduled_folder,
            trigger=_cron_trigger(schedule["cron"]),
            args=[key],
            id=job_id,
            replace_existing=True,
            max_instances=1,
        )


def initialize_schedules() -> None:
    """Restore enabled schedule tasks after MongoDB becomes available."""
    if not _scheduler.running:
        _scheduler.start()
    _cleanup_expired_datasets()
    _scheduler.add_job(
        _cleanup_expired_datasets,
        trigger="interval",
        hours=1,
        id="expired-dataset-cleanup",
        replace_existing=True,
    )
    for schedule in get_database().pipelineschedules.find():
        _register_schedule(schedule)


def _cleanup_expired_datasets() -> None:
    """Remove expired upload rows and files before Mongo's TTL cleanup."""
    from .datasets import _owned_upload_path

    database = get_database()
    expired = database.datasets.find({
        "expiresAt": {"$ne": None, "$lt": datetime.now(timezone.utc)},
    })
    for dataset in expired:
        if dataset.get("filePath"):
            try:
                _owned_upload_path(dataset["filePath"]).unlink(missing_ok=True)
            except (OSError, ValueError):
                pass
        database.datasetrows.delete_many({"datasetId": dataset["_id"]})
        database.datasets.delete_one({"_id": dataset["_id"]})


def shutdown_scheduler() -> None:
    """Stop scheduler worker threads during FastAPI shutdown."""
    if _scheduler.running:
        _scheduler.shutdown(wait=False)


@router.get("/pipelines")
def list_pipelines() -> list[dict[str, Any]]:
    """List saved transformation pipelines, most recently updated first."""
    items = get_database().pipelines.find().sort("updatedAt", -1)
    return [json_safe(item) for item in items]


@router.post("/pipelines")
def save_pipeline(body: dict[str, Any]) -> dict[str, Any]:
    """Create or update a named pipeline definition."""
    name = str(body.get("name") or "").strip()
    steps = body.get("steps")
    if not name or not isinstance(steps, list) or not steps:
        raise HTTPException(status_code=400, detail="A pipeline name and at least one cleaning step are required.")
    now = datetime.now(timezone.utc)
    result = get_database().pipelines.find_one_and_update(
        {"name": name},
        {"$set": {"name": name, "steps": steps, "updatedAt": now},
         "$setOnInsert": {"createdAt": now}},
        upsert=True,
        return_document=True,
    )
    return json_safe(result)


@router.delete("/pipelines/{pipeline_id}")
def delete_pipeline(pipeline_id: str) -> dict[str, bool]:
    """Delete a pipeline and stop/remove schedules linked to it."""
    key = _id(pipeline_id, "pipeline identifier")
    database = get_database()
    for schedule in database.pipelineschedules.find({"pipelineId": key}):
        job_id = f"pipeline-schedule-{schedule['_id']}"
        if _scheduler.get_job(job_id):
            _scheduler.remove_job(job_id)
    database.pipelineschedules.delete_many({"pipelineId": key})
    database.pipelines.delete_one({"_id": key})
    return {"success": True}


@router.get("/pipeline-runs")
def list_pipeline_runs() -> list[dict[str, Any]]:
    """List the latest 100 run summaries without exposing server paths."""
    items = get_database().pipelineruns.find().sort("runAt", -1).limit(100)
    return [_public_run(item) for item in items]


@router.get("/pipeline-runs/{run_id}/download")
def download_pipeline_run(run_id: str) -> FileResponse:
    """Download a successful run's CSV export."""
    key = _id(run_id, "run identifier")
    run = get_database().pipelineruns.find_one({"_id": key}, {"outputFile": 1})
    if not run or not run.get("outputFile"):
        raise HTTPException(status_code=404, detail="No downloadable output is available for this run.")
    expected = (_EXPORT_DIR / f"{key}.csv").resolve()
    if Path(run["outputFile"]).resolve() != expected or not expected.is_file():
        raise HTTPException(status_code=404, detail="The run output file is unavailable.")
    return FileResponse(expected, media_type="text/csv", filename=f"pipeline-run-{key}.csv")


@router.post("/pipelines/{pipeline_id}/run")
async def run_pipeline(pipeline_id: str, file: UploadFile = File(...)) -> dict[str, Any]:
    """Apply a saved pipeline to an uploaded file and record its result."""
    key = _id(pipeline_id, "pipeline identifier")
    pipeline = get_database().pipelines.find_one({"_id": key})
    if pipeline is None:
        await file.close()
        raise HTTPException(status_code=404, detail="Pipeline not found.")
    original_name = file.filename or "unknown"
    suffix = Path(original_name).suffix
    temp = tempfile.NamedTemporaryFile(delete=False, suffix=suffix)
    file_path = Path(temp.name)
    temp.close()
    rows: list[dict[str, Any]] = []
    try:
        with file_path.open("wb") as target:
            shutil.copyfileobj(file.file, target)
        if file_path.stat().st_size > _MAX_UPLOAD:
            raise ValueError("Uploaded pipeline files are limited to 50 MB.")
        rows = read_data_file(file_path, original_name)
        result = apply_pipeline(rows, pipeline.get("steps", []))
        run = _save_successful_run({
            "pipelineId": key,
            "pipelineName": pipeline["name"],
            "fileName": original_name,
            "rowsIn": len(rows),
            "rowsOut": len(result),
            "stepsApplied": pipeline.get("steps", []),
        }, result)
        columns = list(result[0]) if result else []
        return json_safe({
            "runId": run["_id"],
            "fileName": original_name,
            "rowsIn": len(rows),
            "rowsOut": len(result),
            "columns": columns,
            "preview": result[:100],
            "data": result,
        })
    except Exception as error:
        get_database().pipelineruns.insert_one(_run_document(ObjectId(), {
            "pipelineId": key,
            "pipelineName": pipeline["name"],
            "fileName": original_name,
            "rowsIn": len(rows),
            "rowsOut": 0,
            "stepsApplied": pipeline.get("steps", []),
            "errorMessages": [str(error)],
            "status": "failed",
        }))
        raise HTTPException(status_code=400, detail=str(error)) from error
    finally:
        await file.close()
        file_path.unlink(missing_ok=True)


@router.post("/etl/extract/url")
def extract_from_url(body: dict[str, Any]) -> dict[str, Any]:
    """Extract row objects from a public JSON API endpoint."""
    try:
        parsed, address = _validated_public_url(body.get("url"))
        rows = _extract_rows(_fetch_public_json(parsed, address))
        return {"columns": list(rows[0]) if rows else [], "rows": json_safe(rows)}
    except Exception as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@router.post("/etl/extract/database")
def extract_from_database(body: dict[str, Any]) -> dict[str, Any]:
    """Extract up to 5,000 rows from the configured MongoDB or PostgreSQL source."""
    source_type = body.get("type")
    try:
        if source_type == "mongo":
            collection_name = _collection_name(body.get("collection"))
            rows = list(get_database()[collection_name].find({}, {"_id": 0}).limit(5000))
        elif source_type == "postgres":
            query = body.get("query")
            connection_url = _postgres_url()
            if not isinstance(query, str) or not re.match(r"^\s*(select|with)\b", query, re.I) or ";" in query:
                raise ValueError("Configure POSTGRES_URI and provide one read-only SELECT query.")
            with psycopg.connect(connection_url, connect_timeout=10, row_factory=dict_row) as connection:
                connection.execute("SET TRANSACTION READ ONLY")
                result = connection.execute(
                    sql.SQL("SELECT * FROM ({}) AS extracted_rows LIMIT 5000").format(sql.SQL(query))
                )
                rows = result.fetchall()
        else:
            raise ValueError("Choose MongoDB or PostgreSQL.")
        return {"columns": list(rows[0]) if rows else [], "rows": json_safe(rows)}
    except Exception as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@router.post("/etl/load/database")
def load_to_database(body: dict[str, Any]) -> dict[str, Any]:
    """Load browser-provided rows into the configured MongoDB or PostgreSQL target."""
    rows, columns, mode = body.get("rows"), body.get("columns"), body.get("mode")
    if (
        not isinstance(rows, list)
        or any(not isinstance(row, dict) for row in rows)
        or not isinstance(columns, list)
        or not columns
        or mode not in {"append", "overwrite"}
    ):
        raise HTTPException(status_code=400, detail="Rows, columns, and append/overwrite mode are required.")
    try:
        if body.get("type") == "mongo":
            collection_name = _collection_name(body.get("collection"))
            collection = get_database()[collection_name]
            if mode == "overwrite":
                collection.delete_many({})
            if rows:
                collection.insert_many([{column: row.get(column) for column in columns} for row in rows])
        elif body.get("type") == "postgres":
            table = _collection_name(body.get("table"))
            safe_columns = [_collection_name(column) for column in columns]
            connection_url = _postgres_url()
            with psycopg.connect(connection_url, connect_timeout=10) as connection:
                with connection.transaction():
                    if mode == "overwrite":
                        connection.execute(sql.SQL("TRUNCATE TABLE {}").format(sql.Identifier(table)))
                    statement = sql.SQL("INSERT INTO {} ({}) VALUES ({})").format(
                        sql.Identifier(table),
                        sql.SQL(", ").join(map(sql.Identifier, safe_columns)),
                        sql.SQL(", ").join(sql.Placeholder() for _ in safe_columns),
                    )
                    for start in range(0, len(rows), max(1, 50000 // len(safe_columns))):
                        batch = rows[start:start + max(1, 50000 // len(safe_columns))]
                        connection.cursor().executemany(
                            statement,
                            [[row.get(column) for column in safe_columns] for row in batch],
                        )
        else:
            raise ValueError("Choose MongoDB or PostgreSQL.")
        return {"success": True, "rowsLoaded": len(rows)}
    except Exception as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@router.post("/etl/export/parquet")
def export_parquet(body: dict[str, Any], background_tasks: BackgroundTasks) -> FileResponse:
    """Convert row objects into a downloadable Parquet file."""
    rows, columns = body.get("rows"), body.get("columns")
    if (
        not isinstance(rows, list)
        or any(not isinstance(row, dict) for row in rows)
        or not isinstance(columns, list)
        or not columns
        or any(not isinstance(column, str) or not column.strip() for column in columns)
        or len(set(columns)) != len(columns)
    ):
        raise HTTPException(status_code=400, detail="Rows and non-empty column names are required.")
    descriptor, raw_path = tempfile.mkstemp(prefix="datasphere-", suffix=".parquet")
    os.close(descriptor)
    path = Path(raw_path)
    try:
        records = [{column: row.get(column) for column in columns} for row in rows]
        table = (
            pa.Table.from_pylist(records)
            if records
            else pa.table({column: pa.array([], type=pa.string()) for column in columns})
        )
        parquet.write_table(table, path)
        background_tasks.add_task(path.unlink, missing_ok=True)
        return FileResponse(path, media_type="application/octet-stream", filename="datasphere-export.parquet")
    except Exception as error:
        path.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail=str(error)) from error


@router.get("/pipeline-schedules")
def list_schedules() -> list[dict[str, Any]]:
    """List saved folder schedules with their linked pipeline name."""
    result = []
    for schedule in get_database().pipelineschedules.find().sort("_id", -1):
        pipeline = get_database().pipelines.find_one({"_id": schedule.get("pipelineId")}, {"name": 1})
        schedule["pipelineId"] = (
            {"_id": str(schedule["pipelineId"]), "name": pipeline.get("name")}
            if pipeline else None
        )
        result.append(json_safe(schedule))
    return result


@router.post("/pipeline-schedules")
def create_schedule(body: dict[str, Any]) -> dict[str, Any]:
    """Create a cron schedule for processing files under the allowed folder."""
    name, pipeline_id = body.get("name"), body.get("pipelineId")
    folder, collection = body.get("folder"), body.get("collection")
    expression = body.get("cron")
    if not name or not pipeline_id or not folder or not collection:
        raise HTTPException(status_code=400, detail="Name, pipeline, folder, collection, and a valid cron expression are required.")
    try:
        collection_name = _collection_name(collection)
        _cron_trigger(expression)
        allowed_folder = _allowed_folder(folder)
    except Exception as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    pipeline_key = _id(pipeline_id, "pipeline identifier")
    database = get_database()
    if not database.pipelines.find_one({"_id": pipeline_key}):
        raise HTTPException(status_code=404, detail="Pipeline not found.")
    document = {
        "name": str(name).strip(),
        "pipelineId": pipeline_key,
        "cron": expression,
        "folder": str(allowed_folder),
        "targetCollection": collection_name,
        "enabled": True,
        "processedFiles": {},
        "lastRunAt": None,
        "lastError": "",
    }
    key = database.pipelineschedules.insert_one(document).inserted_id
    document["_id"] = key
    _register_schedule(document)
    return json_safe(document)


@router.patch("/pipeline-schedules/{schedule_id}")
def update_schedule(schedule_id: str, body: dict[str, Any]) -> dict[str, Any]:
    """Enable or disable a saved folder schedule."""
    key = _id(schedule_id, "schedule identifier")
    enabled = bool(body.get("enabled"))
    result = get_database().pipelineschedules.find_one_and_update(
        {"_id": key}, {"$set": {"enabled": enabled}}, return_document=True,
    )
    if result is None:
        raise HTTPException(status_code=404, detail="Schedule not found.")
    _register_schedule(result)
    return json_safe(result)


@router.delete("/pipeline-schedules/{schedule_id}")
def delete_schedule(schedule_id: str) -> dict[str, bool]:
    """Stop and remove a saved folder schedule."""
    key = _id(schedule_id, "schedule identifier")
    result = get_database().pipelineschedules.find_one_and_delete({"_id": key})
    if result is None:
        raise HTTPException(status_code=404, detail="Schedule not found.")
    job_id = f"pipeline-schedule-{key}"
    if _scheduler.get_job(job_id):
        _scheduler.remove_job(job_id)
    return {"success": True}
