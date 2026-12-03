import asyncio

import httpx

from python_app.main import app


def test_api_key_validation_and_pdf_upload_headers(monkeypatch) -> None:
    key = "test-api-key-that-is-at-least-32-bytes-long"
    monkeypatch.setenv("API_KEY", key)

    async def exercise_routes() -> None:
        transport = httpx.ASGITransport(app=app, raise_app_exceptions=False)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            unauthorized = await client.get("/auth/validate")
            assert unauthorized.status_code == 401
            assert unauthorized.json()["message"] == "A valid API key is required."

            validated = await client.get("/auth/validate", headers={"X-API-Key": key})
            assert validated.status_code == 204

            headers = await client.post(
                "/upload/headers",
                headers={"X-API-Key": key},
                files={"file": ("sample.pdf", b"not parsed in header mode", "application/pdf")},
            )
            assert headers.status_code == 200
            assert headers.json() == {"columns": ["content"]}

            export = await client.post(
                "/etl/export/parquet",
                headers={"X-API-Key": key},
                json={"rows": [{"value": 2}], "columns": ["value"]},
            )
            assert export.status_code == 200
            assert export.content.startswith(b"PAR1") and export.content.endswith(b"PAR1")

            rejected_url = await client.post(
                "/etl/extract/url",
                headers={"X-API-Key": key},
                json={"url": "http://127.0.0.1"},
            )
            assert rejected_url.status_code == 400
            assert "public IP" in rejected_url.json()["message"]

    asyncio.run(exercise_routes())


def test_python_app_exposes_existing_backend_routes() -> None:
    paths = app.openapi()["paths"]
    expected = {
        "/auth/validate",
        "/upload",
        "/upload/headers",
        "/datasets",
        "/datasets/fileNumbers",
        "/datasets/recent",
        "/datasets/{dataset_id}",
        "/datasets/{dataset_id}/full",
        "/datasets/{dataset_id}/stats",
        "/datasets/{dataset_id}/lock",
        "/datasets/{dataset_id}/unlock",
        "/datasets/{dataset_id}/verify-lock",
        "/datasets/{dataset_id}/page",
        "/datasets/{dataset_id}/graph",
        "/datasets/{dataset_id}/permanent",
        "/datasets/{dataset_id}/version",
        "/pipelines",
        "/pipelines/{pipeline_id}/run",
        "/pipelines/{pipeline_id}",
        "/pipeline-runs",
        "/pipeline-runs/{run_id}/download",
        "/etl/extract/url",
        "/etl/extract/database",
        "/etl/load/database",
        "/etl/export/parquet",
        "/pipeline-schedules",
        "/pipeline-schedules/{schedule_id}",
    }
    assert expected <= paths.keys()
