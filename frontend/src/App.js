// Defines the application routes and gates them behind API-key validation.
import { useEffect, useState } from "react";
import axios from "axios";
import {
  Routes,
  Route,
} from "react-router-dom";

import Dashboard from "./pages/Dashboard";
import DataOverviewPage from "./pages/DataOverviewPage";
import VisualizationPage from "./pages/VisualizationPage";
import SavedDataPage from "./pages/SavedDataPage";
import CleaningPage from "./pages/CleaningPage";
import SettingsPage from "./pages/SettingsPage";
import RecentlyOpenedPage from "./pages/RecentlyOpenedPage";
import IntegrationsPage from "./pages/IntegrationsPage";

function App() {
  const [apiKey, setApiKey] = useState(() => sessionStorage.getItem("datasphereApiKey") || "");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [authorized, setAuthorized] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!apiKey) {
      delete axios.defaults.headers.common["x-api-key"];
      setAuthorized(false);
      return undefined;
    }

    axios.defaults.headers.common["x-api-key"] = apiKey;
    let active = true;
    axios.get("http://localhost:5000/auth/validate")
      .then(() => {
        if (active) setAuthorized(true);
      })
      .catch(() => {
        if (!active) return;
        sessionStorage.removeItem("datasphereApiKey");
        setApiKey("");
        setError("The API key is invalid or the backend is unavailable.");
      });

    return () => { active = false; };
  }, [apiKey]);

  // Store the entered key for this session; the effect validates it with the API.
  const submitApiKey = event => {
    event.preventDefault();
    const key = apiKeyInput.trim();
    if (!key) {
      setError("Enter the API key provided by the server administrator.");
      return;
    }
    setError("");
    setAuthorized(false);
    sessionStorage.setItem("datasphereApiKey", key);
    setApiKey(key);
    setApiKeyInput("");
  };

  if (!authorized) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 text-slate-200">
        <form onSubmit={submitApiKey} className="w-full max-w-md space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <h1 className="text-xl font-semibold text-white">Connect to DataSphere</h1>
          <p className="text-sm text-slate-400">Enter the API key configured by your server administrator.</p>
          <input
            type="password"
            autoComplete="current-password"
            value={apiKeyInput}
            onChange={event => setApiKeyInput(event.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
            aria-label="API key"
          />
          {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
          <button type="submit" className="w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500">
            Connect
          </button>
        </form>
      </main>
    );
  }

  return (

    <Routes>

      <Route
        path="/"
        element={<Dashboard />}
      />

      <Route path="/overview" element={ <DataOverviewPage /> }/>

      <Route path="/visualization" element={ <VisualizationPage />}/>

      <Route path="/saved-data" element={<SavedDataPage />}/>
      
      <Route path="/cleaning" element={<CleaningPage />} />

      <Route path="/integrations" element={<IntegrationsPage />} />

      <Route path="/recent" element={<RecentlyOpenedPage />}/>
      
      <Route path="/settings" element={<SettingsPage />} />

    </Routes>

  );
}

export default App;