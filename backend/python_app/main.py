"""FastAPI application entry point used during the staged Node-to-Python migration."""

import hmac
import os
import time
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from starlette.middleware.cors import CORSMiddleware

from .config import required_setting, validate_database_url
from .database import close_mongodb, connect_mongodb, get_database
from .routes import automation, datasets
from .routes.datasets import _password_matches

_ATTEMPTS: dict[tuple[str, str], list[float]] = {}
_RATE_WINDOW_SECONDS = 15 * 60


def _record_failure(scope: str, client_ip: str) -> bool:
    """Track failed authentication attempts and return whether the limit is exceeded."""
    now = time.monotonic()
    key = (scope, client_ip)
    attempts = [stamp for stamp in _ATTEMPTS.get(key, []) if now - stamp < _RATE_WINDOW_SECONDS]
    attempts.append(now)
    _ATTEMPTS[key] = attempts
    for old_key in [item for item, stamps in _ATTEMPTS.items() if not stamps or now - stamps[-1] >= _RATE_WINDOW_SECONDS]:
        _ATTEMPTS.pop(old_key, None)
    return len(attempts) > (30 if scope == "api" else 10)


def _failure_count(scope: str, client_ip: str) -> int:
    """Return failed attempts still inside the rate-limit window."""
    now = time.monotonic()
    key = (scope, client_ip)
    attempts = [stamp for stamp in _ATTEMPTS.get(key, []) if now - stamp < _RATE_WINDOW_SECONDS]
    _ATTEMPTS[key] = attempts
    return len(attempts)


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _public_dataset_lock_error() -> JSONResponse:
    return JSONResponse(
        status_code=403,
        content={
            "error": "locked",
            "message": "This dataset is locked. Enter its password in the X-Dataset-Password header.",
        },
    )


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Validate runtime settings, connect MongoDB, and restore scheduled jobs."""
    api_key = required_setting("API_KEY")
    if len(api_key.encode("utf-8")) < 32:
        raise RuntimeError("API_KEY must be configured in backend/.env with at least 32 bytes of random data.")
    mongo_uri = required_setting("MONGO_URI")
    validate_database_url(mongo_uri, {"mongodb", "mongodb+srv"})
    if "*" in origins:
        raise RuntimeError("CORS_ORIGINS must list explicit origins; wildcard origins are not allowed.")
    port = int(os.getenv("PORT", "5000"))
    if not 1 <= port <= 65535:
        raise RuntimeError("PORT must be a valid TCP port.")
    connect_mongodb()
    try:
        automation.initialize_schedules()
        yield
    finally:
        automation.shutdown_scheduler()
        close_mongodb()


app = FastAPI(
    title="DataSphere API",
    description="Python implementation running alongside the existing Node.js API during migration.",
    lifespan=lifespan,
)

origins = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000",
    ).split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "X-API-Key", "X-Dataset-Password"],
)


@app.middleware("http")
async def authenticate_request(request: Request, call_next):
    """Require the API key and enforce the lock and failed-attempt rate limits."""
    if request.method == "OPTIONS":
        return await call_next(request)
    expected = os.getenv("API_KEY", "")
    supplied = request.headers.get("x-api-key", "")
    if not expected or not hmac.compare_digest(expected.encode(), supplied.encode()):
        if _record_failure("api", _client_ip(request)):
            return JSONResponse(status_code=429, content={"message": "Too many invalid API key attempts."})
        return JSONResponse(status_code=401, content={"message": "A valid API key is required."})
    path_parts = request.url.path.strip("/").split("/")
    dataset_route = len(path_parts) >= 2 and path_parts[0] == "datasets" and len(path_parts[1]) == 24
    if dataset_route:
        endpoint = path_parts[2] if len(path_parts) > 2 else ""
        client_ip = _client_ip(request)
        if _failure_count("dataset", client_ip) >= 11:
            return JSONResponse(status_code=429, content={"message": "Too many incorrect dataset password attempts."})
        if endpoint not in {"unlock", "verify-lock"}:
            try:
                from bson import ObjectId

                dataset = None
                if ObjectId.is_valid(path_parts[1]):
                    dataset = get_database().datasets.find_one(
                        {"_id": ObjectId(path_parts[1])},
                        {"isLocked": 1, "password": 1},
                    )
                if dataset and dataset.get("isLocked"):
                    candidate = request.headers.get("x-dataset-password")
                    if not _password_matches(dataset, candidate):
                        if _record_failure("dataset", client_ip):
                            return JSONResponse(status_code=429, content={"message": "Too many incorrect dataset password attempts."})
                        return _public_dataset_lock_error()
            except Exception:
                return JSONResponse(status_code=500, content={"message": "Dataset lock verification failed."})
    response = await call_next(request)
    if dataset_route and response.status_code >= 400:
        if _record_failure("dataset", _client_ip(request)):
            return JSONResponse(status_code=429, content={"message": "Too many incorrect dataset password attempts."})
    return response


@app.exception_handler(RequestValidationError)
async def validation_error_handler(_: Request, _error: RequestValidationError) -> JSONResponse:
    """Keep request validation errors in the established message response shape."""
    return JSONResponse(status_code=400, content={"message": "Invalid request."})


@app.exception_handler(HTTPException)
async def http_error_handler(_: Request, error: HTTPException) -> JSONResponse:
    """Keep application errors in the existing message-based response shape."""
    content = error.detail if isinstance(error.detail, dict) else {"message": str(error.detail)}
    return JSONResponse(status_code=error.status_code, content=content, headers=error.headers)


@app.exception_handler(Exception)
async def unhandled_error_handler(_: Request, error: Exception) -> JSONResponse:
    """Return a consistent error response without leaking stack traces."""
    return JSONResponse(status_code=500, content={"message": str(error)})


@app.get("/auth/validate", status_code=204)
def validate_api_key() -> Response:
    """Let the frontend verify the configured API key before opening the app."""
    return Response(status_code=204)


@app.get("/health")
def health() -> dict[str, Any]:
    """Report API and MongoDB readiness for operations checks."""
    get_database().command("ping")
    return {"status": "ok", "database": "connected"}


app.include_router(datasets.router)
app.include_router(automation.router)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("python_app.main:app", host="0.0.0.0", port=int(os.getenv("PYTHON_PORT", "5001")))
