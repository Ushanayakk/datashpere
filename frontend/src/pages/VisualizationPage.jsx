import { useState, useEffect } from "react";
import Plot from "react-plotly.js";
import DashboardLayout from "../components/DashboardLayout";
import { useDataset } from "../context/DatasetContext";
import axios from "axios";
import {
  FaFolderOpen,
  FaPlus,
  FaTimes,
  FaLock,
  FaExpandAlt,
  FaCompressAlt,
} from "react-icons/fa";
import { calculateCorrelation, toFiniteNumber } from "../utils/statisticalMethods";

// Let chart authors choose one or more columns and assign secondary axes.
function YAxisSelector({
  columns,
  selected,
  secondarySelected = [],
  onChange,
  onSecondaryChange,
}) {
  const [isOpen, setIsOpen] = useState(false);

  // Add or remove one column from the selected Y-axis fields.
  const toggleColumn = (column) => {
    if (selected.includes(column)) {
      onChange(selected.filter((item) => item !== column));
      onSecondaryChange(secondarySelected.filter((item) => item !== column));
    } else {
      onChange([...selected, column]);
    }
  };

  return (
    <div className="relative min-w-[190px] flex-1">
      <span className="mb-1 block text-[11px] font-semibold text-slate-400">Y axis</span>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
        className="flex w-full items-center justify-between rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-left text-xs text-slate-200 transition hover:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
      >
        <span className="truncate">
          {selected.length ? `${selected.length} column${selected.length === 1 ? "" : "s"} selected` : "Choose columns"}
        </span>
        <span className="ml-3 text-slate-500">{isOpen ? "−" : "+"}</span>
      </button>
      {isOpen && (
        <div className="absolute left-0 top-full z-50 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-slate-700 bg-slate-900 p-2 shadow-2xl">
          {columns.length ? columns.map((column) => (
            <div
              key={column}
              className="flex items-center justify-between gap-3 rounded-md px-2 py-2 text-xs text-slate-200 hover:bg-slate-800"
            >
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={selected.includes(column)}
                  onChange={() => toggleColumn(column)}
                  className="h-4 w-4 accent-blue-500"
                />
                <span className="truncate">{column}</span>
              </label>
              {selected.includes(column) && (
                <select
                  aria-label={`${column} axis`}
                  value={secondarySelected.includes(column) ? "secondary" : "primary"}
                  onChange={(event) => {
                    const isSecondary = event.target.value === "secondary";
                    onSecondaryChange(
                      isSecondary
                        ? [...secondarySelected, column]
                        : secondarySelected.filter((item) => item !== column)
                    );
                  }}
                  className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-200 focus:border-blue-500 focus:outline-none"
                >
                  <option value="primary">Primary</option>
                  <option value="secondary">Secondary</option>
                </select>
              )}
            </div>
          )) : (
            <p className="px-2 py-3 text-xs text-slate-500">No numeric columns found.</p>
          )}
        </div>
      )}
    </div>
  );
}

// Keep columns that contain at least one valid numeric value.
const getNumericColumns = (columns = [], rows = []) =>
  columns.filter((column) =>
    rows.some((row) => toFiniteNumber(row[column]) !== null)
  );

// Select evenly spaced rows so charts and correlations represent the full dataset.
const sampleEvenly = (rows, maxSamples) => {
  if (rows.length <= maxSamples) return rows;
  return Array.from({ length: maxSamples }, (_, index) =>
    rows[Math.round(index * (rows.length - 1) / (maxSamples - 1))]
  );
};

// Load datasets into a charting session and render configured visualizations.
function VisualizationPage() {
  const { rawDataset, theme } = useDataset();

  // Datasets and chart configurations currently shown in this visualization session.
  const [loadedDatasets, setLoadedDatasets] = useState([]);
  const [charts, setCharts] = useState([]);

  // State for the saved-dataset picker.
  const [showLoadModal, setShowLoadModal] = useState(false);
  const [dbDatasets, setDbDatasets] = useState([]);
  const [loadingDb, setLoadingDb] = useState(false);

  // State for verifying access to a locked dataset.
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [passwordTargetId, setPasswordTargetId] = useState(null);
  const [passwordInput, setPasswordInput] = useState("");
  const [passwordError, setPasswordError] = useState("");

  const maxPoints = 3000;

  // Bound the number of points sent to browser charts.
  const downsampleData = (data, limit = maxPoints) => {
    if (!data || data.length <= limit) return data;
    const step = Math.ceil(data.length / limit);
    return data.filter((_, i) => i % step === 0);
  };

  // Fetch saved datasets for the visualization picker.
  const fetchDbDatasets = async () => {
    try {
      setLoadingDb(true);
      const res = await axios.get("http://localhost:5000/datasets");
      setDbDatasets(res.data || []);
    } catch (err) {
      console.error("Failed to load saved datasets", err);
    } finally {
      setLoadingDb(false);
    }
  };

  useEffect(() => {
    fetchDbDatasets();
  }, []);

  // Initialize with currently active dataset from context
  useEffect(() => {
    if (rawDataset?._id) {
      const isAlreadyLoaded = loadedDatasets.some((d) => d._id === rawDataset._id);
      if (!isAlreadyLoaded) {
        // Load the full dataset data and cache it downsampled
        loadDatasetIntoSession(rawDataset._id, rawDataset.password || "");
      }
    }
  }, [rawDataset?._id]);

  // Fetch a dataset, downsample its rows, and create its initial chart.
  const loadDatasetIntoSession = async (datasetId, password = "") => {
    try {
      const headers = {};
      if (password) {
        headers["x-dataset-password"] = password;
      }

      const res = await axios.get(`http://localhost:5000/datasets/${datasetId}/full`, { headers });
      const dataset = res.data;

      // Downsample data rows immediately to avoid browser lag
      const downsampledRows = downsampleData(dataset.data || []);

      const newSessionDataset = {
        _id: dataset._id,
        name: dataset.name,
        columns: dataset.columns || [],
        statistics: dataset.statistics || {},
        dataTypes: dataset.dataTypes || {},
        rows: downsampledRows,
        totalRows: dataset.rows,
        password: password
      };

      setLoadedDatasets((prev) => {
        const filtered = prev.filter((d) => d._id !== datasetId);
        return [...filtered, newSessionDataset];
      });

      const numericColumns = getNumericColumns(dataset.columns || [], downsampledRows);

      // Start with a useful chart when a dataset is added.
      setCharts((prev) => {
        const existingChart = prev.find(c => c.datasetId === datasetId);
        if (existingChart) return prev;
        return [
          ...prev,
          {
            id: `chart_${datasetId}`,
            datasetId: datasetId,
            xAxis: getTimeColumns(dataset.columns)[0] || dataset.columns[0] || "count",
            yAxis: numericColumns.slice(0, 2),
            secondaryYAxis: [],
            chartType: "line",
            correlationMethod: "pearson",
            isExpanded: false
          }
        ];
      });
    } catch (err) {
      console.error(err);
      if (err.response?.status === 403) {
        // Prompt for password
        setPasswordTargetId(datasetId);
        setPasswordInput("");
        setPasswordError("");
        setPasswordModalOpen(true);
      } else {
        alert("Failed to load dataset for visualization.");
      }
    }
  };

  // Verify a locked dataset password before loading it into the chart session.
  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setPasswordError("");
    if (!passwordInput) {
      setPasswordError("Password is required");
      return;
    }

    try {
      const res = await axios.post(`http://localhost:5000/datasets/${passwordTargetId}/verify-lock`, {}, {
        headers: { "x-dataset-password": passwordInput }
      });
      if (res.data.success) {
        setPasswordModalOpen(false);
        loadDatasetIntoSession(passwordTargetId, passwordInput);
        setShowLoadModal(false);
      }
    } catch (err) {
      setPasswordError(err.response?.data?.message || "Incorrect password");
    }
  };

  const handleSelectDbDataset = (dataset) => {
    if (dataset.isLocked) {
      setPasswordTargetId(dataset._id);
      setPasswordInput("");
      setPasswordError("");
      setPasswordModalOpen(true);
    } else {
      loadDatasetIntoSession(dataset._id);
      setShowLoadModal(false);
    }
  };

  // Add a new chart using the first loaded dataset as the default source.
  const handleAddChart = () => {
    if (loadedDatasets.length === 0) {
      alert("Please load a dataset first!");
      return;
    }
    const defaultDs = loadedDatasets[0];
    setCharts((prev) => [
      ...prev,
      {
        id: `chart_${Date.now()}`,
        datasetId: defaultDs._id,
        xAxis: getTimeColumns(defaultDs.columns)[0] || defaultDs.columns[0] || "count",
        yAxis: getNumericColumns(defaultDs.columns, defaultDs.rows).slice(0, 1),
        secondaryYAxis: [],
        chartType: "line",
        correlationMethod: "pearson",
        isExpanded: false
      }
    ]);
  };

  const toggleChartSize = (chartId) => {
    setCharts((prev) =>
      prev.map((chart) =>
        chart.id === chartId ? { ...chart, isExpanded: !chart.isExpanded } : chart
      )
    );
  };

  const handleRemoveChart = (chartId) => {
    setCharts((prev) => prev.filter((c) => c.id !== chartId));
  };

  // Update chart settings and reset incompatible axes when its dataset changes.
  const updateChartConfig = (chartId, key, value) => {
    setCharts((prev) =>
      prev.map((c) => {
        if (c.id === chartId) {
          const updated = { ...c, [key]: value };
          if (key === "datasetId") {
            // Reset axis selections when dataset changes
            const newDs = loadedDatasets.find((d) => d._id === value);
            updated.xAxis = getTimeColumns(newDs?.columns)[0] || newDs?.columns?.[0] || "count";
            updated.yAxis = getNumericColumns(newDs?.columns, newDs?.rows).slice(0, 1);
            updated.secondaryYAxis = [];
          } else if (key === "yAxis") {
            updated.secondaryYAxis = (c.secondaryYAxis || []).filter((column) => value.includes(column));
          }
          return updated;
        }
        return c;
      })
    );
  };

  // Prefer a time/date field for the X axis when one is available.
  const getTimeColumns = (columns) => {
    if (!columns) return [];
    return columns.filter((col) => {
      const lower = col.toLowerCase();
      return (
        lower.includes("time") ||
        lower.includes("date") ||
        lower.includes("timestamp") ||
        lower.includes("second") ||
        lower.includes("seconds")
      );
    });
  };

  // Build Plotly traces for the selected chart type and dataset.
  const renderChartPlot = (chart) => {
    const activeDs = loadedDatasets.find((d) => d._id === chart.datasetId);
    if (!activeDs) {
      return <div className="text-slate-500 italic p-4 text-center">Dataset not found</div>;
    }

    const { rows, columns } = activeDs;
    const { chartType, xAxis, yAxis } = chart;
    const correlationMethod = chart.correlationMethod || "pearson";
    const secondaryYAxis = chart.secondaryYAxis || [];
    const primaryYAxis = yAxis.filter((column) => !secondaryYAxis.includes(column));

    if (chartType === "correlation_matrix" || chartType === "heatmap_corr") {
      const dataSubset = sampleEvenly(rows, 1000);
      const numericCols = columns.filter((col) =>
        dataSubset.some((row) => toFiniteNumber(row[col]) !== null)
      );

      const targetCols = yAxis.length > 0 ? yAxis : numericCols;

      if (targetCols.length < 2) {
        return (
          <div className="text-slate-400 text-xs italic p-4 text-center">
            Select at least 2 columns in Y Axis to compute correlation matrix.
          </div>
        );
      }

      const matrix = targetCols.map((columnX) =>
        targetCols.map((columnY) => {
          const valuesX = dataSubset.map((row) => row[columnX]);
          const valuesY = dataSubset.map((row) => row[columnY]);
          return Number(
            calculateCorrelation(valuesX, valuesY, correlationMethod).toFixed(2)
          );
        })
      );

      return (
        <div className="w-full h-full overflow-hidden">
          <Plot
            data={[
              {
                z: matrix,
                x: targetCols,
                y: targetCols,
                type: "heatmap",
                colorscale: "RdBu",
                zmin: -1,
                zmax: 1,
                showscale: true
              }
            ]}
            layout={{
              paper_bgcolor: theme === "light" ? "#ffffff" : "#0f172a",
              plot_bgcolor: theme === "light" ? "#ffffff" : "#0f172a",
              font: { color: theme === "light" ? "#0f172a" : "white", size: 10 },
              autosize: true,
              margin: { l: 70, r: 20, t: 20, b: 70 },
              xaxis: { automargin: true },
              yaxis: { automargin: true }
            }}
            useResizeHandler={true}
            style={{ width: "100%", height: "100%" }}
            config={{ responsive: true, displaylogo: false }}
          />
        </div>
      );
    }

    if (chartType === "heatmap") {
      const targetCols = yAxis.length > 0 ? yAxis : columns.slice(0, 5);
      const zMatrix = rows.map((row) =>
        targetCols.map((col) => {
          return toFiniteNumber(row[col]);
        })
      );

      return (
        <div className="w-full h-full overflow-hidden">
          <Plot
            data={[
              {
                z: zMatrix,
                x: targetCols,
                y: rows.map((_, i) => i),
                type: "heatmap",
                colorscale: "Viridis",
                showscale: true
              }
            ]}
            layout={{
              paper_bgcolor: theme === "light" ? "#ffffff" : "#0f172a",
              plot_bgcolor: theme === "light" ? "#ffffff" : "#0f172a",
              font: { color: theme === "light" ? "#0f172a" : "white", size: 10 },
              autosize: true,
              margin: { l: 50, r: 20, t: 20, b: 50 },
              xaxis: { automargin: true },
              yaxis: { automargin: true }
            }}
            useResizeHandler={true}
            style={{ width: "100%", height: "100%" }}
            config={{ responsive: true, displaylogo: false }}
          />
        </div>
      );
    }

    // Normal charts mapping (scatter, line, bar, histogram, box)
    if (!xAxis || !yAxis.length) {
      return (
        <div className="text-slate-500 italic text-xs p-4 flex flex-col items-center justify-center h-full">
          <span>Configure chart parameters in top selector bars.</span>
        </div>
      );
    }

    const plotData = yAxis.map((yCol) => {
      let xData = [];
      const rawX = rows.map((r) => r[xAxis]);

      if (xAxis === "count") {
        xData = rows.map((_, i) => i);
      } else {
        const isSeconds = xAxis.toLowerCase().includes("second");
        const isDate = xAxis.toLowerCase().includes("time") || xAxis.toLowerCase().includes("date");
        if (isSeconds) {
          const base = Number(rawX[0]) || 0;
          xData = rawX.map((v) => {
            const num = Number(v);
            return isNaN(num) ? v : num - base;
          });
        } else if (isDate) {
          xData = rawX.map((v) => new Date(v));
        } else {
          xData = rawX;
        }
      }

      const rawY = rows.map((r) => {
        const num = toFiniteNumber(r[yCol]);
        return num === null ? null : num;
      });

      // Filter valid numeric pairs
      const pairs = rows
        .map((_, i) => ({ x: xData[i], y: rawY[i] }))
        .filter((p) => p.y !== null && p.y !== undefined);

      const finalX = pairs.map((p) => p.x);
      const finalY = pairs.map((p) => Number(p.y));

      return {
        x: chartType === "box" ? undefined : finalX,
        y: finalY,
        type:
          chartType === "histogram"
            ? "histogram"
            : chartType === "box"
            ? "box"
            : chartType === "line"
            ? "scatter"
            : chartType === "scatter"
            ? "scattergl"
            : chartType,
        mode: chartType === "line" ? "lines" : chartType === "scatter" ? "markers" : undefined,
        line: { width: 2 },
        marker: { size: 4 },
        name: yCol,
        yaxis: secondaryYAxis.includes(yCol) ? "y2" : "y"
      };
    });

    return (
      <div className="w-full h-full overflow-hidden">
        <Plot
          data={plotData}
          layout={{
            paper_bgcolor: theme === "light" ? "#ffffff" : "#0f172a",
            plot_bgcolor: theme === "light" ? "#ffffff" : "#0f172a",
            font: { color: theme === "light" ? "#0f172a" : "white", size: 10 },
            autosize: true,
            margin: { l: 50, r: secondaryYAxis.length ? 70 : 20, t: 25, b: 50 },
            hovermode: "closest",
            xaxis: {
              title: xAxis === "count" ? "Record Index (Count)" : xAxis,
              automargin: true,
              gridcolor: theme === "light" ? "#e2e8f0" : "#1e293b"
            },
            yaxis: {
              title: primaryYAxis.length === 1 ? primaryYAxis[0] : "Primary axis",
              visible: primaryYAxis.length > 0 || secondaryYAxis.length === 0,
              automargin: true,
              gridcolor: theme === "light" ? "#e2e8f0" : "#1e293b"
            },
            ...(secondaryYAxis.length > 0 && {
              yaxis2: {
                title: secondaryYAxis.length === 1 ? secondaryYAxis[0] : "Secondary axis",
                overlaying: "y",
                side: "right",
                automargin: true,
                showgrid: false,
                gridcolor: theme === "light" ? "#e2e8f0" : "#1e293b"
              }
            }),
            showlegend: true,
            legend: { orientation: "h", y: -0.2 }
          }}
          useResizeHandler={true}
          style={{ width: "100%", height: "100%" }}
          config={{ responsive: true, displaylogo: false }}
        />
      </div>
    );
  };

  return (
    <DashboardLayout>
      <div className="flex min-h-[calc(100vh-8rem)] w-full flex-col gap-6">
        <header className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-blue-400">
              Data exploration
            </p>
            <h1 className="text-3xl font-bold tracking-tight text-white">Visualization</h1>
            <p className="mt-2 max-w-xl text-sm text-slate-400">
              Build clear charts from your datasets. Choose the axes, chart type, and view size for each chart.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setShowLoadModal(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-slate-600 hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            >
              <FaFolderOpen /> Load dataset
            </button>
            <button
              onClick={handleAddChart}
              disabled={loadedDatasets.length === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <FaPlus /> Add chart
            </button>
          </div>
        </header>

        <section aria-label="Charts" className="grid flex-1 grid-cols-1 items-start gap-5 xl:grid-cols-2">
          {charts.length === 0 ? (
            <div className="flex min-h-[360px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-700 bg-slate-900/50 px-6 text-center xl:col-span-2">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-800 text-blue-400">
                <FaFolderOpen />
              </div>
              <h2 className="text-base font-semibold text-slate-200">Start with a dataset</h2>
              <p className="mt-2 max-w-sm text-sm leading-6 text-slate-400">
                Load a saved dataset to create your first chart. Charts will be arranged neatly here.
              </p>
              <button
                onClick={() => setShowLoadModal(true)}
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-500"
              >
                <FaFolderOpen /> Load dataset
              </button>
            </div>
          ) : charts.map((chart) => {
            const activeDs = loadedDatasets.find((d) => d._id === chart.datasetId);
            const numericColumns = activeDs
              ? getNumericColumns(activeDs.columns, activeDs.rows)
              : [];
            const isMatrix = chart.chartType === "correlation_matrix" || chart.chartType === "heatmap";

            return (
              <article
                key={chart.id}
                className={`relative w-full rounded-2xl border border-slate-800 bg-slate-900 shadow-sm ${
                  chart.isExpanded ? "xl:col-span-2" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-4 border-b border-slate-800 px-5 py-4">
                  <div className="min-w-0">
                    <h2 className="truncate text-sm font-semibold text-slate-100">
                      {activeDs?.name || "Chart"}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      {activeDs ? `${activeDs.totalRows?.toLocaleString() || activeDs.rows.length.toLocaleString()} rows` : "Choose a dataset"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => toggleChartSize(chart.id)}
                      aria-label={chart.isExpanded ? "Make chart smaller" : "Make chart larger"}
                      title={chart.isExpanded ? "Make chart smaller" : "Make chart larger"}
                      className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                    >
                      {chart.isExpanded ? <FaCompressAlt /> : <FaExpandAlt />}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveChart(chart.id)}
                      aria-label="Remove chart"
                      title="Remove chart"
                      className="rounded-lg p-2 text-slate-400 transition hover:bg-red-500/10 hover:text-red-400 focus:outline-none focus:ring-2 focus:ring-red-500/50"
                    >
                      <FaTimes />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 border-b border-slate-800 p-4 sm:grid-cols-2 xl:grid-cols-4">
                  <label className="min-w-0 text-[11px] font-semibold text-slate-400">
                    Dataset
                    <select
                      value={chart.datasetId}
                      onChange={(e) => updateChartConfig(chart.id, "datasetId", e.target.value)}
                      className="mt-1 block w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-normal text-slate-200 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                    >
                      {loadedDatasets.map((dataset) => (
                        <option key={dataset._id} value={dataset._id}>{dataset.name}</option>
                      ))}
                    </select>
                  </label>

                  <label className="min-w-0 text-[11px] font-semibold text-slate-400">
                    Chart type
                    <select
                      value={chart.chartType}
                      onChange={(e) => updateChartConfig(chart.id, "chartType", e.target.value)}
                      className="mt-1 block w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-normal text-slate-200 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                    >
                      <option value="line">Line</option>
                      <option value="scatter">Scatter</option>
                      <option value="bar">Bar</option>
                      <option value="histogram">Histogram</option>
                      <option value="box">Box plot</option>
                      <option value="heatmap">Heatmap</option>
                      <option value="correlation_matrix">Correlation matrix</option>
                    </select>
                  </label>

                  {chart.chartType === "correlation_matrix" && (
                    <label className="min-w-0 text-[11px] font-semibold text-slate-400">
                      Correlation method
                      <select
                        value={chart.correlationMethod || "pearson"}
                        onChange={(event) => updateChartConfig(chart.id, "correlationMethod", event.target.value)}
                        className="mt-1 block w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-normal text-slate-200 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                      >
                        <option value="pearson">Pearson (linear)</option>
                        <option value="spearman">Spearman (rank / monotonic)</option>
                        <option value="kendall">Kendall (rank agreement)</option>
                      </select>
                      <span className="mt-1 block font-normal leading-4 text-slate-500">
                        {chart.correlationMethod === "spearman"
                          ? "Compares ranked values; useful for monotonic trends."
                          : chart.correlationMethod === "kendall"
                          ? "Compares concordant and discordant value pairs."
                          : "Measures linear association between numeric columns."}
                      </span>
                    </label>
                  )}

                  {!isMatrix && (
                    <label className="min-w-0 text-[11px] font-semibold text-slate-400">
                      X axis
                      <select
                        value={chart.xAxis}
                        onChange={(e) => updateChartConfig(chart.id, "xAxis", e.target.value)}
                        className="mt-1 block w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-normal text-slate-200 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                      >
                        <option value="count">Record index</option>
                        {activeDs?.columns.map((column) => (
                          <option key={column} value={column}>{column}</option>
                        ))}
                      </select>
                    </label>
                  )}

                  <YAxisSelector
                    columns={numericColumns}
                    selected={chart.yAxis}
                    secondarySelected={chart.secondaryYAxis || []}
                    onChange={(value) => updateChartConfig(chart.id, "yAxis", value)}
                    onSecondaryChange={(value) => updateChartConfig(chart.id, "secondaryYAxis", value)}
                  />
                </div>

                <div className={`w-full overflow-hidden p-2 ${chart.isExpanded ? "h-[540px]" : "h-[380px]"}`}>
                  {renderChartPlot(chart)}
                </div>
              </article>
            );
          })}
        </section>
      </div>

      {/* COMPARISON DATASET LOADING MODAL */}
      {showLoadModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-xs flex items-center justify-center z-50 animate-in fade-in duration-200 p-4">
          <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl w-full max-w-lg shadow-2xl space-y-4 text-left font-sans text-slate-200">
            <div className="flex justify-between items-center border-b border-slate-850 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <FaFolderOpen className="text-blue-500" />
                Select File for Side-by-Side Comparison
              </h3>
              <button
                onClick={() => setShowLoadModal(false)}
                className="text-slate-400 hover:text-white transition"
              >
                <FaTimes />
              </button>
            </div>

            <p className="text-slate-400 text-xs leading-relaxed">
              Load files into the workspace to compare charts in real-time. Locked datasets will require passcode permission.
            </p>

            <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
              {loadingDb ? (
                <div className="text-slate-500 text-xs italic text-center p-4">Loading saved files...</div>
              ) : dbDatasets.length === 0 ? (
                <div className="text-slate-500 text-xs italic text-center p-4">No permanently saved datasets found.</div>
              ) : (
                dbDatasets.map((ds) => {
                  const isLoaded = loadedDatasets.some((ld) => ld._id === ds._id);
                  return (
                    <div
                      key={ds._id}
                      onClick={() => !isLoaded && handleSelectDbDataset(ds)}
                      className={`p-3 rounded-xl border flex justify-between items-center transition ${
                        isLoaded
                          ? "bg-blue-900/10 border-blue-500/30 cursor-not-allowed opacity-60"
                          : "bg-slate-950 border-slate-850 hover:border-slate-700 cursor-pointer"
                      }`}
                    >
                      <div>
                        <h4 className="font-semibold text-white text-xs">{ds.name}</h4>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          {ds.rows.toLocaleString()} rows • {ds.columns?.length || 0} columns
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {ds.isLocked && <FaLock className="text-blue-500 text-[10px]" />}
                        <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-400">
                          {isLoaded ? "Active" : "Load"}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* PASSWORD PERMISSION MODAL */}
      {passwordModalOpen && (
        <div className="fixed inset-0 bg-black/90 backdrop-blur-xs flex items-center justify-center z-[60] animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl w-80 shadow-2xl font-sans text-xs text-slate-200 space-y-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-white flex items-center gap-2">
              <FaLock className="text-blue-500 animate-bounce" />
              Dataset Permission Check
            </h3>

            <p className="text-slate-400 leading-relaxed text-[11px]">
              This dataset is locked for privacy. Enter the password passcode to fetch its details.
            </p>

            <form onSubmit={handlePasswordSubmit} className="space-y-3">
              <input
                type="password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                className="w-full p-3 bg-slate-950 border border-slate-850 rounded-xl text-slate-200 font-mono text-sm focus:outline-none focus:border-blue-500 placeholder:text-slate-700"
                placeholder="Enter password passcode"
                autoFocus
              />

              {passwordError && (
                <p className="text-red-400 text-[10px] font-mono leading-tight">{passwordError}</p>
              )}

              <div className="flex justify-end gap-2 font-mono text-[10px] uppercase font-bold pt-2">
                <button
                  type="button"
                  onClick={() => setPasswordModalOpen(false)}
                  className="px-4 py-2 bg-slate-950 hover:bg-slate-850 border border-slate-850 text-slate-400 rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl transition-colors"
                >
                  Verify Lock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}

export default VisualizationPage;