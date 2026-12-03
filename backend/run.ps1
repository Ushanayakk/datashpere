$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
python -m uvicorn python_app.main:app --host 127.0.0.1 --port 5000
