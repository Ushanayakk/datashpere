import DashboardLayout from "../components/DashboardLayout";
import { useDataset } from "../context/DatasetContext";
import CleaningOperation from "../components/CleaningOperation";
import { useEffect, useState, useMemo } from "react";
import axios from "axios";
import * as XLSX from "xlsx";
import { useNavigate } from "react-router-dom";
const applyPipeline = require("../utils/applyPipeline");

// Manage cleaning operations, diagnostics, history, and saved pipeline versions.
function CleaningPage() {
  const {
    rawDataset,
    cleanDataset,
    setCleanDataset,
    saveHistory,
    undo,
    redo
  } = useDataset();

  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [pipelineSteps, setPipelineSteps] = useState([]);
  const [pipelineUndoStack, setPipelineUndoStack] = useState([]);
  const [pipelineRedoStack, setPipelineRedoStack] = useState([]);
  const [savingPipeline, setSavingPipeline] = useState(false);
  const navigate = useNavigate();
  const [activeTableFilter, setActiveTableFilter] = useState({ type: null, targetList: [] });

  // Accordion active controller state
  const [openSection, setOpenSection] = useState("cleansing");
  
  // Database Save Modal State Layer
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [datasetType, setDatasetType] = useState("A");
  const [fileNumber, setFileNumber] = useState("");

  // Warn before leaving if the current cleaning changes have not been saved.
  const handlePageChange = (path) => {
    if (path === window.location.pathname) return;
    if (hasUnsavedChanges && !window.confirm("Your cleaning alterations will be lost. Proceed?")) {
      return;
    }
    navigate(path);
  };

  useEffect(() => {
  const loadDataset = async () => {
    try {
      if (!rawDataset?._id) return;

      const headers = {};

      if (rawDataset.password) {
        headers["x-dataset-password"] = rawDataset.password;
      }

      const res = await axios.get(
        `http://localhost:5000/datasets/${rawDataset._id}/full`,
        { headers }
      );

      setCleanDataset(res.data);
    } catch (err) {
      console.error(err);
      alert("Failed to sync workspace dataset.");
    }
  };

  loadDataset();
}, [rawDataset, setCleanDataset]);

  useEffect(() => {
    setPipelineSteps([]);
    setPipelineUndoStack([]);
    setPipelineRedoStack([]);
  }, [rawDataset?._id]);

  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (!hasUnsavedChanges) return;
      e.preventDefault();
      e.returnValue = "Unsaved cleaning tracking states will be dumped.";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedChanges]);

  // ==========================================
  // DEEP METRICS & INTERACTIVE ANALYSIS ENGINE
  // ==========================================
  // Profile nulls, duplicates, simple datatypes, and cleaning recommendations.
  const diagnostics = useMemo(() => {
    if (!cleanDataset || !cleanDataset.data) return null;

    const rows = cleanDataset.data;
    const columns = cleanDataset.columns || [];
    const totalRows = rows.length;

    let totalNulls = 0;
    const nullColumns = [];
    const emptyColumns = [];
    const binaryColumns = [];
    const duplicateColumns = [];
    
    const duplicateRowIndices = [];
    const seenRowSignatures = new Set();
    const columnStats = {};

    columns.forEach(col => {
      columnStats[col] = { nullCount: 0, distinctValues: new Set(), type: "unknown" };
    });

    // Limit duplicate row checking for large datasets to avoid locking main UI thread
    const checkDuplicatesLimit = totalRows > 10000 ? 5000 : totalRows;

    rows.forEach((row, rowIndex) => {
      if (rowIndex < checkDuplicatesLimit) {
        const signature = JSON.stringify(row);
        if (seenRowSignatures.has(signature)) {
          duplicateRowIndices.push(rowIndex);
        } else {
          seenRowSignatures.add(signature);
        }
      }

      columns.forEach(col => {
        const val = row[col];
        if (val === null || val === undefined || String(val).trim() === "") {
          columnStats[col].nullCount++;
        } else {
          columnStats[col].distinctValues.add(val);
        }
      });
    });

    columns.forEach(col => {
      const stat = columnStats[col];
      totalNulls += stat.nullCount;

      if (stat.nullCount > 0) nullColumns.push(`${col} (${stat.nullCount} nulls)`);
      if (stat.nullCount === totalRows) emptyColumns.push(col);
      if (stat.distinctValues.size === 2) binaryColumns.push(col);
      
      const nonNullCount = totalRows - stat.nullCount;
      if (stat.distinctValues.size < nonNullCount) {
        duplicateColumns.push(col);
      }

      const distinctArr = Array.from(stat.distinctValues);
      const samples = distinctArr.slice(0, 100);

      if (samples.length > 0) {
        let numericMatch = 0;
        let dateMatch = 0;
        samples.forEach(v => {
          if (!isNaN(Number(v))) numericMatch++;
          if (isNaN(Number(v)) && !isNaN(Date.parse(v))) dateMatch++;
        });
        if (numericMatch / samples.length > 0.7) stat.type = "number";
        else if (dateMatch / samples.length > 0.7) stat.type = "datetime";
        else stat.type = "string";
      } else {
        stat.type = "string";
      }

      const ratio = stat.nullCount / totalRows;
      if (ratio > 0.5) stat.recommendation = "❌ Crucial: Over 50% empty. Drop this column entirely.";
      else if (ratio > 0 && ratio <= 0.05) stat.recommendation = "✅ Tip: Minor null footprints (<5%). Safe to drop null rows.";
      else if (ratio > 0.05 && ratio <= 0.5) stat.recommendation = `💡 Advised: Impute missing via ${stat.type === 'number' ? 'Mean/Median' : 'Mode'}.`;
      else stat.recommendation = "💎 Clean: Profile is 100% complete.";
    });

    return {
      totalNulls,
      nullColumns,
      emptyColumns,
      binaryColumns,
      duplicateColumns,
      duplicateRowIndices,
      columnStats,
      totalRows,
      totalCols: columns.length
    };
  }, [cleanDataset]);

  // ==========================================
  // EXPORT PIPELINE UTILITY PACKAGES
  // ==========================================
  // Export the current cleaned rows as CSV.
  const handleDownloadCSV = () => {
    if (!cleanDataset?.data?.length) return;
    const headers = cleanDataset.columns.join(",");
    const rows = cleanDataset.data.map(row =>
      cleanDataset.columns.map(col => {
        const text = row[col] === null || row[col] === undefined ? "" : String(row[col]);
        return text.includes(",") ? `"${text.replace(/"/g, '""')}"` : text;
      }).join(",")
    );
    const content = [headers, ...rows].join("\n");
    const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${cleanDataset.name || "dataset"}_cleaned.csv`;
    link.click();
  };

  // Export the current cleaned rows as JSON.
  const handleDownloadJSON = () => {
    if (!cleanDataset?.data?.length) return;
    const content = JSON.stringify(cleanDataset.data, null, 2);
    const blob = new Blob([content], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${cleanDataset.name || "dataset"}_cleaned.json`;
    link.click();
  };

  // Export the current cleaned rows as an Excel workbook.
  const handleDownloadExcel = () => {
    if (!cleanDataset?.data?.length) return;
    const worksheet = XLSX.utils.aoa_to_sheet([
      cleanDataset.columns,
      ...cleanDataset.data.map(row => cleanDataset.columns.map(column => row[column] ?? ""))
    ]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Clean Data Preview");
    XLSX.writeFile(workbook, `${cleanDataset.name || "dataset"}_cleaned.xlsx`);
  };

  // Apply one cleaning step, update the dataset, and record it for undo/pipeline replay.
  const executeOperation = (method, cols, extra = {}, callbackNotification) => {
    if (method === "aggregate") {
      const col = cols[0];
      const operationType = extra.agType;
      const numericValues = cleanDataset.data
        .map(row => row[col])
        .filter(value => value !== null && value !== undefined && String(value).trim() !== "")
        .map(Number)
        .filter(Number.isFinite);

      if (numericValues.length === 0) {
        return callbackNotification?.("Selected column contains no valid numeric data.", "error");
      }

      let resultValue = 0;
      if (operationType === "min") resultValue = Math.min(...numericValues);
      else if (operationType === "max") resultValue = Math.max(...numericValues);
      else if (operationType === "avg") {
        const total = numericValues.reduce((sum, val) => sum + val, 0);
        resultValue = Number((total / numericValues.length).toFixed(4));
      }

      alert(`📊 Column Analytics Result:\nThe ${operationType.toUpperCase()} of "${col}" is: ${resultValue}`);
      return;
    }

    let updatedRows;
    try {
      updatedRows = applyPipeline(cleanDataset.data, [{
        type: method,
        columns: cols,
        extra: method === "rename" ? { ...extra, newName: extra.newName?.trim() } : extra
      }]);
    } catch (error) {
      callbackNotification?.(error.message, "error");
      return;
    }

    let updatedColumns = [...cleanDataset.columns];
    if (method === "dropcolumn") {
      updatedColumns = updatedColumns.filter(column => !cols.includes(column));
    } else if (method === "rename") {
      updatedColumns = updatedColumns.map(column => column === cols[0] ? extra.newName.trim() : column);
    } else if (method === "feature") {
      updatedColumns.push(extra.newColumn);
    }

    const changedRowCount = Math.abs(cleanDataset.data.length - updatedRows.length) +
      updatedRows.reduce((count, row, index) =>
        count + (JSON.stringify(row) === JSON.stringify(cleanDataset.data[index]) ? 0 : 1), 0);
    const columnsChanged = updatedColumns.some((column, index) => column !== cleanDataset.columns[index]) ||
      updatedColumns.length !== cleanDataset.columns.length;

    if (changedRowCount === 0 && !columnsChanged) {
      callbackNotification?.("Operation execution skipped. Data conditions are already perfect.", "error");
      return;
    }

    const totalMutatedRows = changedRowCount || 1;
    const updated = { ...cleanDataset, data: updatedRows, columns: updatedColumns };
    saveHistory({
      ...cleanDataset,
      data: cleanDataset.data.map(row => ({ ...row })),
      columns: [...cleanDataset.columns]
    });
    setActiveTableFilter({ type: null, targetList: [] });
    setCleanDataset(updated);
    setHasUnsavedChanges(true);
    setPipelineUndoStack(previous => [...previous, pipelineSteps]);
    setPipelineRedoStack([]);
    setPipelineSteps(previous => [
      ...previous,
      { type: method, columns: [...cols], extra: { ...extra } }
    ]);
    callbackNotification?.(`Success! Transformed ${totalMutatedRows} elements.`);
  };

  // Undo the latest dataset change and restore its matching pipeline-step history.
  const undoCleaning = () => {
    undo();
    if (!pipelineUndoStack.length) return;
    setPipelineRedoStack(previous => [...previous, pipelineSteps]);
    setPipelineSteps(pipelineUndoStack[pipelineUndoStack.length - 1]);
    setPipelineUndoStack(previous => previous.slice(0, -1));
  };

  // Redo the latest undone dataset change and its pipeline-step history.
  const redoCleaning = () => {
    redo();
    if (!pipelineRedoStack.length) return;
    setPipelineUndoStack(previous => [...previous, pipelineSteps]);
    setPipelineSteps(pipelineRedoStack[pipelineRedoStack.length - 1]);
    setPipelineRedoStack(previous => previous.slice(0, -1));
  };

  // Save the current ordered cleaning steps as a reusable named pipeline.
  const savePipeline = async () => {
    const name = window.prompt("Name this cleaning pipeline:");
    if (!name?.trim()) return;
    setSavingPipeline(true);
    try {
      await axios.post("http://localhost:5000/pipelines", {
        name: name.trim(),
        steps: pipelineSteps
      });
      window.alert(`Pipeline "${name.trim()}" saved.`);
    } catch (error) {
      window.alert(error.response?.data?.message || "Could not save pipeline.");
    } finally {
      setSavingPipeline(false);
    }
  };

  // Toggle a diagnostics panel filter on the visible dataset table.
  const triggerPanelFilter = (filterKey, payloadData) => {
    if (activeTableFilter.type === filterKey) {
      setActiveTableFilter({ type: null, targetList: [] });
    } else {
      setActiveTableFilter({ type: filterKey, targetList: payloadData });
    }
  };

  // Save cleaned rows as a new independent dataset version.
  const saveDatasetVersion = async () => {
  try {
    if (!fileNumber.trim()) {
      alert("Enter file number");
      return;
    }

    // 🔗 Dynamically append .v1 to the file reference
    const finalName = `${datasetType}-${fileNumber}.v1`;

    const existing = await axios.get("http://localhost:5000/datasets");
    const alreadyExists = existing.data.some((d) => d.name === finalName);

    if (alreadyExists) {
      alert("That specific version index already exists. Please choose a different number.");
      return;
    }

    await axios.post(
      `http://localhost:5000/datasets/${rawDataset._id}/version`,
      {
        type: datasetType,     
        fileNumber: finalName,   
        name: finalName,
        isVersion: true,             // Explicitly mark as a version
        derivedFrom: rawDataset._id, // Set the lineage key
        cleanedData: cleanDataset.data,
        cleanedColumns: cleanDataset.columns
      }
    );

    alert(`Saved successfully as ${finalName}`);
    setShowSaveModal(false);
    setHasUnsavedChanges(false);
    // ... rest of your reset logic
  } catch (err) {
    console.error(err);
    alert("Save version operation failed");
  }
};

  return (
    <DashboardLayout onNavigate={handlePageChange}>
      <div className="flex w-full flex-col gap-5 text-slate-200">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-blue-400">
              Data preparation
            </p>
            <h1 className="text-3xl font-bold tracking-tight text-white">Data cleaning</h1>
            <p className="mt-2 text-sm text-slate-400">
              Review data quality, apply transformations, and export a cleaned copy.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hasUnsavedChanges && (
              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-300">
                Unsaved changes
              </span>
            )}
            {cleanDataset?.name && (
              <span className="max-w-56 truncate rounded-full border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-300">
                {cleanDataset.name}
              </span>
            )}
          </div>
        </header>

        <section aria-label="Data quality summary" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          {[
            { label: "Missing values", count: diagnostics?.totalNulls, key: "nulls", color: "text-amber-400", border: "border-amber-500/20", payload: diagnostics?.nullColumns, hint: "Click to highlight columns" },
            { label: "Empty columns", count: diagnostics?.emptyColumns.length, key: "empty", color: "text-red-400", border: "border-red-500/20", payload: diagnostics?.emptyColumns, hint: "No values present" },
            { label: "Binary columns", count: diagnostics?.binaryColumns.length, key: "binary", color: "text-blue-400", border: "border-blue-500/20", payload: diagnostics?.binaryColumns, hint: "Two distinct values" },
            { label: "Repeated values", count: diagnostics?.duplicateColumns.length, key: "dup_cols", color: "text-purple-400", border: "border-purple-500/20", payload: diagnostics?.duplicateColumns, hint: "Repeated column values" },
            { label: "Duplicate rows", count: diagnostics?.duplicateRowIndices.length, key: "dup_rows", color: "text-rose-400", border: "border-rose-500/20", payload: diagnostics?.duplicateRowIndices, hint: "Identical rows found" }
          ].map(card => (
            <button
              key={card.key}
              type="button"
              aria-pressed={activeTableFilter.type === card.key}
              onClick={() => triggerPanelFilter(card.key, card.payload)}
              className={`flex min-h-[92px] flex-col justify-between rounded-xl border bg-slate-900 p-4 text-left transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/40 ${
                activeTableFilter.type === card.key ? "border-blue-500/60 bg-slate-800" : card.border
              }`}
            >
              <span className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-slate-400">{card.label}</span>
                <span className={`text-xl font-semibold tabular-nums ${card.color}`}>{card.count ?? 0}</span>
              </span>
              <span className="mt-2 text-[11px] text-slate-500">{card.hint}</span>
            </button>
          ))}
        </section>

        <section aria-label="Cleaning actions" className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={undoCleaning} className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700">Undo</button>
            <button onClick={redoCleaning} className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700">Redo</button>
            <span className="text-xs text-slate-400">
              {diagnostics?.totalRows?.toLocaleString() || 0} rows
              <span className="px-1.5 text-slate-600">·</span>
              {diagnostics?.totalCols || 0} columns
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-xs font-medium text-slate-500">Export cleaned data</span>
            <button disabled={!cleanDataset?.data?.length} onClick={handleDownloadCSV} className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-emerald-500/50 hover:text-emerald-300 disabled:cursor-not-allowed disabled:opacity-40">CSV</button>
            <button disabled={!cleanDataset?.data?.length} onClick={handleDownloadJSON} className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-emerald-500/50 hover:text-emerald-300 disabled:cursor-not-allowed disabled:opacity-40">JSON</button>
            <button disabled={!cleanDataset?.data?.length} onClick={handleDownloadExcel} className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-emerald-500/50 hover:text-emerald-300 disabled:cursor-not-allowed disabled:opacity-40">Excel</button>
            <button disabled={!cleanDataset?.data?.length} onClick={() => setShowSaveModal(true)} className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40">Save version</button>
            <button disabled={!pipelineSteps.length || savingPipeline} onClick={savePipeline} className="rounded-lg border border-blue-500/40 px-3 py-2 text-xs font-semibold text-blue-300 transition hover:bg-blue-500/10 disabled:cursor-not-allowed disabled:opacity-40">
              {savingPipeline ? "Saving…" : `Save pipeline (${pipelineSteps.length})`}
            </button>
          </div>
        </section>

        {pipelineSteps.length > 0 && (
          <section aria-label="Pipeline builder steps" className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-4">
            <h2 className="text-sm font-semibold text-blue-200">Pipeline builder · {pipelineSteps.length} ordered steps</h2>
            <ol className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {pipelineSteps.map((step, index) => (
                <li key={`${step.type}-${index}`} className="min-w-0 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs">
                  <span className="font-semibold text-slate-200">{index + 1}. {step.type}</span>
                  <span className="mt-1 block truncate text-slate-400">{step.columns.length ? step.columns.join(", ") : "No column target"}</span>
                  <code className="mt-1 block break-all text-[10px] text-slate-500">{JSON.stringify(step.extra)}</code>
                </li>
              ))}
            </ol>
          </section>
        )}

        {activeTableFilter.type && (
          <section aria-live="polite" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-500/20 bg-blue-500/5 px-4 py-3 text-xs text-slate-300">
            <span>Highlighting table matches for <strong className="font-semibold text-blue-300">{activeTableFilter.type.replace("_", " ")}</strong>.</span>
            <button onClick={() => setActiveTableFilter({ type: null, targetList: [] })} className="rounded-md px-2.5 py-1.5 font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white">Clear highlight</button>
          </section>
        )}

        <main className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(280px,360px)_minmax(0,1fr)]">
          
          <aside className="max-h-[calc(100vh-260px)] space-y-4 overflow-y-auto rounded-2xl border border-slate-800 bg-slate-900 p-4 shadow-sm">
            <div>
              <h2 className="text-base font-semibold text-white">Cleaning tools</h2>
              <p className="mt-1 text-xs leading-5 text-slate-400">Choose a group, configure an operation, then apply it to your data.</p>
            </div>
            
            <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
              <button 
                onClick={() => setOpenSection(openSection === "cleansing" ? null : "cleansing")}
                aria-expanded={openSection === "cleansing"}
                className="flex w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-slate-900"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/10 text-xs font-semibold text-amber-400">1</span>
                  <span className="font-semibold text-slate-200">Data cleansing</span>
                </div>
                <span className="text-slate-500">{openSection === "cleansing" ? "−" : "+"}</span>
              </button>
              {openSection === "cleansing" && cleanDataset?.columns && (
                <div className="space-y-2 border-t border-slate-800 p-3">
                  <CleaningOperation title="Fill missing values with mean" type="mean" meta={diagnostics} columns={cleanDataset.columns} onApply={(c, e, cb) => executeOperation("mean", c, e, cb)} />
                  <CleaningOperation title="Fill missing values with median" type="median" meta={diagnostics} columns={cleanDataset.columns} onApply={(c, e, cb) => executeOperation("median", c, e, cb)} />
                  <CleaningOperation title="Fill missing values with mode" type="mode" meta={diagnostics} columns={cleanDataset.columns} onApply={(c, e, cb) => executeOperation("mode", c, e, cb)} />
                  <CleaningOperation title="Remove rows with missing values" type="removenull" meta={diagnostics} columns={cleanDataset.columns} onApply={(c, e, cb) => executeOperation("removenull", c, e, cb)} />
                  <CleaningOperation title="Remove duplicate rows" type="duplicates" meta={diagnostics} columns={cleanDataset.columns} onApply={(c, e, cb) => executeOperation("duplicates", [], e, cb)} />
                  <CleaningOperation title="Remove outlier rows" type="outliers" meta={diagnostics} columns={cleanDataset.columns} rows={cleanDataset.data} onApply={(c, e, cb) => executeOperation("remove_outliers", c, e, cb)} />
                </div>
              )}
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
              <button 
                onClick={() => setOpenSection(openSection === "schema" ? null : "schema")}
                aria-expanded={openSection === "schema"}
                className="flex w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-slate-900"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-500/10 text-xs font-semibold text-blue-400">2</span>
                  <span className="font-semibold text-slate-200">Columns &amp; schema</span>
                </div>
                <span className="text-slate-500">{openSection === "schema" ? "−" : "+"}</span>
              </button>
              {openSection === "schema" && cleanDataset?.columns && (
                <div className="space-y-2 border-t border-slate-800 p-3">
                  <CleaningOperation title="Change column data type" columns={cleanDataset.columns} type="datatype" meta={diagnostics} onApply={(c, e, cb) => executeOperation("datatype", c, e, cb)} />
                  <CleaningOperation title="Rename column" columns={cleanDataset.columns} type="rename" meta={diagnostics} onApply={(c, e, cb) => executeOperation("rename", c, e, cb)} />
                  <CleaningOperation title="Drop columns" type="dropcolumn" meta={diagnostics} columns={cleanDataset.columns} onApply={(c, e, cb) => executeOperation("dropcolumn", c, e, cb)} />
                </div>
              )}
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
              <button 
                onClick={() => setOpenSection(openSection === "analytics" ? null : "analytics")}
                aria-expanded={openSection === "analytics"}
                className="flex w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-slate-900"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-purple-500/10 text-xs font-semibold text-purple-400">3</span>
                  <span className="font-semibold text-slate-200">Analyze &amp; create</span>
                </div>
                <span className="text-slate-500">{openSection === "analytics" ? "−" : "+"}</span>
              </button>
              {openSection === "analytics" && cleanDataset?.columns && (
                <div className="space-y-2 border-t border-slate-800 p-3">
                  <CleaningOperation title="Calculate column statistics" type="aggregate" meta={diagnostics} columns={cleanDataset.columns} onApply={(c, e, cb) => executeOperation("aggregate", c, e, cb)} />
                  <CleaningOperation title="Filter rows by value" type="filter_rows" meta={diagnostics} columns={cleanDataset.columns} onApply={(c, e, cb) => executeOperation("filter_rows", c, e, cb)} />
                  <CleaningOperation title="Create a calculated column" columns={cleanDataset.columns} type="feature" meta={diagnostics} onApply={(c, e, cb) => executeOperation("feature", c, e, cb)} />
                </div>
              )}
            </div>
          </aside>

          <section aria-label="Data preview" className="min-w-0 overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-4">
              <div>
                <h2 className="text-sm font-semibold text-white">Data preview</h2>
                <p className="mt-1 text-xs text-slate-500">
                  {cleanDataset?.data?.length ? `Showing the first ${Math.min(cleanDataset.data.length, 100)} rows` : "A dataset is needed to show a preview"}
                </p>
              </div>
              {diagnostics && (
                <span className="rounded-full border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-400">
                  {diagnostics.totalRows.toLocaleString()} total rows
                </span>
              )}
            </div>
            {cleanDataset?.columns?.length ? (
              <div className="h-[520px] overflow-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="sticky top-0 z-10 border-b border-slate-800 bg-slate-950 text-slate-400">
                      {cleanDataset.columns.map((column) => {
                        const isFilteredTargetColumn =
                          (activeTableFilter.type === "empty" && activeTableFilter.targetList.includes(column)) ||
                          (activeTableFilter.type === "binary" && activeTableFilter.targetList.includes(column)) ||
                          (activeTableFilter.type === "dup_cols" && activeTableFilter.targetList.includes(column)) ||
                          (activeTableFilter.type === "nulls" && activeTableFilter.targetList.some((item) => item.startsWith(column)));

                        return (
                          <th
                            key={column}
                            className={`whitespace-nowrap border-r border-slate-800 px-4 py-3 font-semibold ${
                              isFilteredTargetColumn ? "bg-amber-500/20 text-amber-300" : ""
                            }`}
                          >
                            {column}
                            <span className="ml-1.5 text-[10px] font-normal text-slate-500">
                              {diagnostics?.columnStats[column]?.type || "unknown"}
                            </span>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {cleanDataset.data.slice(0, 100).map((row, index) => (
                      <tr key={index} className="transition-colors hover:bg-slate-800/60">
                        {cleanDataset.columns.map((column) => (
                          <td key={`${index}-${column}`} className="max-w-72 border-b border-slate-800 px-4 py-3 text-slate-300">
                            <span className="block truncate">{String(row[column] ?? "")}</span>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="flex h-[420px] flex-col items-center justify-center px-6 text-center">
                <h3 className="text-sm font-semibold text-slate-200">No dataset selected</h3>
                <p className="mt-2 max-w-sm text-xs leading-5 text-slate-500">
                  Choose a dataset from the dashboard to inspect its columns and apply cleaning operations.
                </p>
              </div>
            )}
          </section>
        </main>

      </div>

      {/* DIALOG POPUP COMMITTING CONSOLE WINDOW */}
      {showSaveModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center z-50">
          <div className="bg-slate-900 border border-slate-800 p-5 rounded-lg w-80 shadow-2xl font-sans text-xs text-slate-200">
            
            <h2 className="text-[11px] uppercase tracking-wider font-bold mb-3 flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 bg-blue-500 rounded-full"></span>
              Save Cleaned Dataset Version
            </h2>

            <label className="block text-[10px] text-slate-400 uppercase font-bold tracking-tight mb-1">Target Cluster Type</label>
            <select
              value={datasetType}
              onChange={(e) => setDatasetType(e.target.value)}
              className="w-full p-2 bg-slate-950 border border-slate-850 rounded text-slate-200 font-mono mb-3 focus:outline-none focus:border-blue-500"
            >
              <option value="A">Cluster Configuration Block [A]</option>
              <option value="B">Cluster Configuration Block [B]</option>
            </select>

            <label className="block text-[10px] text-slate-400 uppercase font-bold tracking-tight mb-1">Unique File Index Reference</label>
            <input
              value={fileNumber}
              onChange={(e) => setFileNumber(e.target.value)}
              className="w-full p-2 bg-slate-950 border border-slate-850 rounded text-slate-200 font-mono mb-4 focus:outline-none focus:border-blue-500 placeholder:text-slate-700"
              placeholder="Ex: 0024A, 1082"
            />

            <div className="flex justify-end gap-1.5 font-mono text-[10px] uppercase font-bold">
              <button 
                onClick={() => setShowSaveModal(false)}
                className="px-3 py-1 bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-400 rounded transition-colors"
              >
                Cancel
              </button>
              <button 
                onClick={saveDatasetVersion} 
                className="px-3 py-1 bg-blue-600 hover:bg-blue-500 text-white rounded transition-colors"
              >
                Confirm Commit
              </button>
            </div>

          </div>
        </div>
      )}
    </DashboardLayout>
  );
}

export default CleaningPage;