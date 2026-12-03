import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { FaDownload } from "react-icons/fa";
import DashboardLayout from "../components/DashboardLayout";
import { useDataset } from "../context/DatasetContext";

const API = "http://localhost:5000";
const fieldClass = "w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200 placeholder:text-slate-600";
const buttonClass = "rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40";
const panelClass = "rounded-2xl border border-slate-800 bg-slate-900 p-5";

// Coordinate saved pipelines, extraction/loading, exports, and folder schedules.
function IntegrationsPage() {
  const { cleanDataset, rawDataset, setCleanDataset } = useDataset();
  const [pipelines, setPipelines] = useState([]);
  const [runs, setRuns] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [pipelineId, setPipelineId] = useState("");
  const [pipelineFile, setPipelineFile] = useState(null);
  const [result, setResult] = useState(null);
  const [sourceType, setSourceType] = useState("url");
  const [sourceUrl, setSourceUrl] = useState("");
  const [sourceCollection, setSourceCollection] = useState("");
  const [sourceQuery, setSourceQuery] = useState("SELECT * FROM my_table LIMIT 5000");
  const [destinationType, setDestinationType] = useState("mongo");
  const [destinationCollection, setDestinationCollection] = useState("");
  const [destinationTable, setDestinationTable] = useState("");
  const [loadMode, setLoadMode] = useState("append");
  const [scheduleName, setScheduleName] = useState("");
  const [scheduleFolder, setScheduleFolder] = useState("");
  const [scheduleCron, setScheduleCron] = useState("0 * * * *");
  const [scheduleCollection, setScheduleCollection] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const rows = useMemo(() => cleanDataset?.data || cleanDataset?.preview || [], [cleanDataset]);
  const columns = useMemo(
    () => cleanDataset?.columns || (rows.length ? Object.keys(rows[0]) : []),
    [cleanDataset, rows]
  );

  // Reload the pipeline definitions, run history, and schedule list.
  const refresh = async () => {
    const [pipelineResponse, runResponse, scheduleResponse] = await Promise.all([
      axios.get(`${API}/pipelines`),
      axios.get(`${API}/pipeline-runs`),
      axios.get(`${API}/pipeline-schedules`)
    ]);
    setPipelines(pipelineResponse.data);
    setRuns(runResponse.data);
    setSchedules(scheduleResponse.data);
    setPipelineId(current => pipelineResponse.data.some(pipeline => pipeline._id === current)
      ? current
      : pipelineResponse.data[0]?._id || "");
  };

  useEffect(() => {
    refresh().catch(fetchError => setError(fetchError.response?.data?.message || fetchError.message));
  }, []);

  useEffect(() => {
    if (!rawDataset?._id || cleanDataset?.data) return;
    const headers = rawDataset.password ? { "x-dataset-password": rawDataset.password } : {};
    axios.get(`${API}/datasets/${rawDataset._id}/full`, { headers })
      .then(response => setCleanDataset({ ...response.data, data: response.data.data || [] }))
      .catch(fetchError => setError(fetchError.response?.data?.message || "Could not load the active dataset."));
  }, [rawDataset?._id, rawDataset?.password, cleanDataset?.data, setCleanDataset]);

  // Show request failures consistently and clear any previous success notice.
  const reportFailure = err => {
    setError(err.response?.data?.message || err.message || "Request failed.");
    setMessage("");
  };

  // Run a selected saved pipeline against a user-uploaded file.
  const runSavedPipeline = async event => {
    event.preventDefault();
    if (!pipelineFile || !pipelineId) return;
    setBusy(true);
    setError("");
    setMessage("");
    setResult(null);
    try {
      const body = new FormData();
      body.append("file", pipelineFile);
      const response = await axios.post(`${API}/pipelines/${pipelineId}/run`, body);
      setResult(response.data);
      setMessage(`Pipeline complete: ${response.data.rowsIn.toLocaleString()} rows in, ${response.data.rowsOut.toLocaleString()} out.`);
      await refresh();
    } catch (err) {
      reportFailure(err);
      await refresh().catch(reportFailure);
    } finally {
      setBusy(false);
    }
  };

  // Extract rows from the selected URL or database source into the active workspace.
  const extractData = async event => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    setResult(null);
    try {
      const response = sourceType === "url"
        ? await axios.post(`${API}/etl/extract/url`, { url: sourceUrl })
        : await axios.post(`${API}/etl/extract/database`, {
          type: sourceType,
          collection: sourceCollection,
          query: sourceQuery
        });
      setCleanDataset({
        name: "Extracted data",
        rows: response.data.rows.length,
        columns: response.data.columns,
        data: response.data.rows
      });
      setResult({ preview: response.data.rows.slice(0, 100), rowsIn: response.data.rows.length, rowsOut: response.data.rows.length });
      setMessage(`Extracted ${response.data.rows.length.toLocaleString()} rows into the active workspace.`);
    } catch (err) {
      reportFailure(err);
    } finally {
      setBusy(false);
    }
  };

  // Load the active workspace rows into the selected database destination.
  const loadToDatabase = async event => {
    event.preventDefault();
    if (!rows.length || !columns.length) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await axios.post(`${API}/etl/load/database`, {
        type: destinationType,
        collection: destinationCollection,
        table: destinationTable,
        mode: loadMode,
        columns,
        rows
      });
      setMessage(`Loaded ${response.data.rowsLoaded.toLocaleString()} rows.`);
    } catch (err) {
      reportFailure(err);
    } finally {
      setBusy(false);
    }
  };

  // Create a local CSV download from the active dataset.
  const exportCsv = () => {
    if (!rows.length) return;
    const escapeCell = value => {
      const text = value === null || value === undefined ? "" : String(value);
      return `"${text.replace(/"/g, '""')}"`;
    };
    const csv = [
      columns.map(escapeCell).join(","),
      ...rows.map(row => columns.map(column => escapeCell(row[column])).join(","))
    ].join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${cleanDataset?.name || "datasphere-export"}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // Request a Parquet export from the backend and download the returned file.
  const exportParquet = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await axios.post(`${API}/etl/export/parquet`, { rows, columns }, { responseType: "blob" });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${cleanDataset?.name || "datasphere-export"}.parquet`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      reportFailure(err);
    } finally {
      setBusy(false);
    }
  };

  // Download the CSV output associated with one successful pipeline run.
  const downloadRun = async run => {
    try {
      const response = await axios.get(`${API}/pipeline-runs/${run._id}/download`, { responseType: "blob" });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = `pipeline-run-${run._id}.csv`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      reportFailure(err);
    }
  };

  // Save a cron-based watched-folder schedule.
  const createSchedule = async event => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await axios.post(`${API}/pipeline-schedules`, {
        name: scheduleName,
        pipelineId,
        cron: scheduleCron,
        folder: scheduleFolder,
        collection: scheduleCollection
      });
      setScheduleName("");
      setMessage("Folder schedule created.");
      await refresh();
    } catch (err) {
      reportFailure(err);
    } finally {
      setBusy(false);
    }
  };

  const deletePipeline = async id => {
    try {
      await axios.delete(`${API}/pipelines/${id}`);
      await refresh();
    } catch (err) {
      reportFailure(err);
    }
  };

  const toggleSchedule = async schedule => {
    try {
      await axios.patch(`${API}/pipeline-schedules/${schedule._id}`, { enabled: !schedule.enabled });
      await refresh();
    } catch (err) {
      reportFailure(err);
    }
  };

  const removeSchedule = async id => {
    try {
      await axios.delete(`${API}/pipeline-schedules/${id}`);
      await refresh();
    } catch (err) {
      reportFailure(err);
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6 text-slate-200">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-blue-400">Automation</p>
          <h1 className="mt-2 text-3xl font-bold text-white">Pipelines &amp; integrations</h1>
          <p className="mt-2 text-sm text-slate-400">Reuse cleaning steps, connect data sources, export results, and schedule watched-folder runs.</p>
        </header>

        {(message || error) && (
          <div role="status" className={`rounded-lg border px-4 py-3 text-sm ${error ? "border-red-500/30 bg-red-500/10 text-red-300" : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"}`}>
            {error || message}
          </div>
        )}

        <section className={`${panelClass} space-y-4`}>
          <div>
            <h2 className="text-lg font-semibold text-white">Run a saved pipeline</h2>
            <p className="mt-1 text-xs text-slate-400">Choose another CSV, TXT, or Excel file. The transformed rows appear in a preview below.</p>
          </div>
          <form onSubmit={runSavedPipeline} className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
            <select className={fieldClass} value={pipelineId} onChange={event => setPipelineId(event.target.value)} required>
              <option value="">Select pipeline</option>
              {pipelines.map(pipeline => <option key={pipeline._id} value={pipeline._id}>{pipeline.name} · {pipeline.steps.length} steps</option>)}
            </select>
            <input className={fieldClass} type="file" accept=".csv,.txt,.xlsx" onChange={event => setPipelineFile(event.target.files[0] || null)} required />
            <button className={buttonClass} type="submit" disabled={busy || !pipelines.length}>{busy ? "Running…" : "Run pipeline"}</button>
          </form>
          {pipelines.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {pipelines.map(pipeline => (
                <span key={pipeline._id} className="inline-flex items-center gap-2 rounded-full border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs">
                  <span>{pipeline.name} ({pipeline.steps.length})</span>
                  <button type="button" aria-label={`Delete ${pipeline.name}`} onClick={() => deletePipeline(pipeline._id)} className="text-slate-500 hover:text-red-300">×</button>
                </span>
              ))}
            </div>
          )}
        </section>

        <div className="grid gap-6 xl:grid-cols-2">
          <section className={`${panelClass} space-y-4`}>
            <div>
              <h2 className="text-lg font-semibold text-white">Extract data</h2>
              <p className="mt-1 text-xs text-slate-400">Read a public JSON API, a MongoDB collection, or a PostgreSQL SELECT query.</p>
            </div>
            <form onSubmit={extractData} className="space-y-3">
              <select className={fieldClass} value={sourceType} onChange={event => setSourceType(event.target.value)}>
                <option value="url">HTTP(S) JSON API</option>
                <option value="mongo">MongoDB collection</option>
                <option value="postgres">PostgreSQL query</option>
              </select>
              {sourceType === "url" ? (
                <input className={fieldClass} type="url" placeholder="https://api.example.com/data" value={sourceUrl} onChange={event => setSourceUrl(event.target.value)} required />
              ) : sourceType === "mongo" ? (
                <input className={fieldClass} placeholder="MongoDB collection name (application database)" value={sourceCollection} onChange={event => setSourceCollection(event.target.value)} required />
              ) : (
                <>
                  <p className="text-xs text-slate-400">Uses the PostgreSQL connection configured by the server administrator.</p>
                  <textarea className={`${fieldClass} min-h-24`} value={sourceQuery} onChange={event => setSourceQuery(event.target.value)} required />
                </>
              )}
              <button className={buttonClass} type="submit" disabled={busy}>Extract into workspace</button>
            </form>
          </section>

          <section className={`${panelClass} space-y-4`}>
            <div>
              <h2 className="text-lg font-semibold text-white">Load &amp; export active data</h2>
              <p className="mt-1 text-xs text-slate-400">{rows.length.toLocaleString()} rows · {columns.length} columns · {cleanDataset?.name || "No active dataset"}</p>
            </div>
            <form onSubmit={loadToDatabase} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <select className={fieldClass} value={destinationType} onChange={event => setDestinationType(event.target.value)}>
                  <option value="mongo">MongoDB</option>
                  <option value="postgres">PostgreSQL</option>
                </select>
                <select className={fieldClass} value={loadMode} onChange={event => setLoadMode(event.target.value)}>
                  <option value="append">Append rows</option>
                  <option value="overwrite">Overwrite target</option>
                </select>
              </div>
              {destinationType === "mongo" ? (
                <input className={fieldClass} placeholder="MongoDB collection name (application database)" value={destinationCollection} onChange={event => setDestinationCollection(event.target.value)} required />
              ) : (
                <>
                  <input className={fieldClass} placeholder="PostgreSQL table name (must exist)" value={destinationTable} onChange={event => setDestinationTable(event.target.value)} required />
                  <p className="text-xs text-slate-400">Uses the PostgreSQL connection configured by the server administrator.</p>
                </>
              )}
              <button className={buttonClass} type="submit" disabled={busy || !rows.length}>Load to database</button>
            </form>
            <div className="flex flex-wrap gap-2 border-t border-slate-800 pt-4">
              <button type="button" className={buttonClass} onClick={exportCsv} disabled={!rows.length}>Export CSV</button>
              <button type="button" className={buttonClass} onClick={exportParquet} disabled={busy || !rows.length}>Export Parquet</button>
            </div>
          </section>
        </div>

        <section className={`${panelClass} space-y-4`}>
          <div>
            <h2 className="text-lg font-semibold text-white">Schedule a watched folder</h2>
            <p className="mt-1 text-xs text-slate-400">New or changed CSV/TXT/XLSX files are processed on the cron schedule and appended to the selected MongoDB collection.</p>
          </div>
          <form onSubmit={createSchedule} className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            <input className={fieldClass} placeholder="Schedule name" value={scheduleName} onChange={event => setScheduleName(event.target.value)} required />
            <select className={fieldClass} value={pipelineId} onChange={event => setPipelineId(event.target.value)} required>
              <option value="">Select pipeline</option>
              {pipelines.map(pipeline => <option key={pipeline._id} value={pipeline._id}>{pipeline.name}</option>)}
            </select>
            <input className={fieldClass} placeholder="Cron (e.g. 0 * * * *)" value={scheduleCron} onChange={event => setScheduleCron(event.target.value)} required />
            <input className={fieldClass} placeholder="Watched folder path" value={scheduleFolder} onChange={event => setScheduleFolder(event.target.value)} required />
            <input className={fieldClass} placeholder="MongoDB output collection" value={scheduleCollection} onChange={event => setScheduleCollection(event.target.value)} required />
            <button className={buttonClass} type="submit" disabled={busy || !pipelines.length}>Create schedule</button>
          </form>
          {schedules.length > 0 && (
            <div className="divide-y divide-slate-800 rounded-lg border border-slate-800">
              {schedules.map(schedule => (
                <div key={schedule._id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
                  <div>
                    <p className="font-medium text-slate-200">{schedule.name} <span className="text-xs text-slate-500">· {schedule.pipelineId?.name || "Pipeline"}</span></p>
                    <p className="mt-1 text-xs text-slate-500">{schedule.cron} · {schedule.folder} → {schedule.targetCollection}{schedule.lastError ? ` · Error: ${schedule.lastError}` : ""}</p>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" className="rounded border border-slate-700 px-3 py-1.5 text-xs" onClick={() => toggleSchedule(schedule)}>{schedule.enabled ? "Pause" : "Resume"}</button>
                    <button type="button" className="rounded border border-red-500/30 px-3 py-1.5 text-xs text-red-300" onClick={() => removeSchedule(schedule._id)}>Delete</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {result?.preview && (
          <section className={`${panelClass} space-y-3`}>
            <div className="flex flex-wrap justify-between gap-2">
              <h2 className="text-lg font-semibold text-white">Result preview</h2>
              <p className="text-xs text-slate-400">{result.rowsOut?.toLocaleString()} rows out · first {Math.min(100, result.preview.length)} shown</p>
            </div>
            <div className="max-h-96 overflow-auto rounded-lg border border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-950 text-slate-400"><tr>{(result.columns || Object.keys(result.preview[0] || {})).map(column => <th key={column} className="whitespace-nowrap px-3 py-2">{column}</th>)}</tr></thead>
                <tbody>{result.preview.map((row, index) => <tr key={index} className="border-t border-slate-800">{(result.columns || Object.keys(result.preview[0] || {})).map(column => <td key={column} className="max-w-64 truncate px-3 py-2">{String(row[column] ?? "")}</td>)}</tr>)}</tbody>
              </table>
            </div>
          </section>
        )}

        <section className={`${panelClass} space-y-3`}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-white">Run history</h2>
              <p className="mt-1 text-xs text-slate-400">Latest 100 pipeline and scheduled runs, including errors.</p>
            </div>
            <button className="rounded-lg border border-slate-700 px-3 py-2 text-xs" onClick={() => refresh().catch(reportFailure)}>Refresh</button>
          </div>
          {runs.length === 0 ? <p className="text-sm text-slate-500">No runs yet.</p> : (
            <div className="overflow-auto">
              <table className="w-full min-w-[700px] text-left text-xs">
                <thead className="text-slate-500"><tr>{["Time", "Pipeline", "File", "Rows in/out", "Steps", "Status / errors"].map(label => <th key={label} className="px-3 py-2">{label}</th>)}</tr></thead>
                <tbody>{runs.map(run => <tr key={run._id} className="border-t border-slate-800 align-top">
                  <td className="whitespace-nowrap px-3 py-2">{new Date(run.runAt).toLocaleString()}</td>
                  <td className="px-3 py-2">{run.pipelineName}</td>
                  <td className="max-w-48 truncate px-3 py-2">{run.fileName}</td>
                  <td className="px-3 py-2">{run.rowsIn} / {run.rowsOut}</td>
                  <td className="px-3 py-2">{run.stepsApplied?.length || 0}</td>
                  <td className={`px-3 py-2 ${run.status === "failed" ? "text-red-300" : "text-emerald-300"}`}>
                    <div className="flex items-start justify-between gap-3">
                      <span>{run.status}{run.errorMessages?.length ? `: ${run.errorMessages.join("; ")}` : ""}</span>
                      {run.hasDownload && (
                        <button
                          type="button"
                          aria-label={`Download output for ${run.fileName}`}
                          title="Download run output as CSV"
                          onClick={() => downloadRun(run)}
                          className="shrink-0 rounded p-1 text-slate-400 transition hover:bg-slate-800 hover:text-white"
                        >
                          <FaDownload />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>)}</tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </DashboardLayout>
  );
}

export default IntegrationsPage;
