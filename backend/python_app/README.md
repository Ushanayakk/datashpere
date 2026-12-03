# DataSphere Python backend

The backend is implemented in Python with FastAPI. It uses the frontend's existing API routes
and MongoDB collection structure.

From the project directory, stop any previous backend process with **Ctrl+C**. Then run the Python
backend on port 5000, which is the address the React frontend currently uses:

```powershell
cd C:\Users\HP\Downloads\DataSphere\backend
python -m pip install -r requirements.txt
.\run.ps1
```

Or start Uvicorn directly with
`python -m uvicorn python_app.main:app --host 127.0.0.1 --port 5000`.

The Python app loads `backend/.env` and requires the same `API_KEY`, `MONGO_URI`, and
`ALLOWED_DATABASE_HOSTS` settings. MongoDB must be running. Optional configuration such as `CORS_ORIGINS`,
`UPLOADS_DIR`, `SCHEDULED_FOLDER_BASE`, `PIPELINE_EXPORTS_DIR`, `POSTGRES_URI`, and
`MONGO_DB_NAME` is read from the environment.

The application is available at `http://127.0.0.1:5000`; interactive API documentation is at
`http://127.0.0.1:5000/docs`. Keep the terminal open while using the app and press **Ctrl+C** there
to stop the Python server.

Run the Python unit tests from `backend`:

```powershell
python -m pytest python_app/tests
```

Node.js is no longer used for the backend. The React frontend still uses Node.js/npm for its
development server and production build.
