import { useState, useEffect } from "react";
import Plot from "react-plotly.js";

// Convert only non-empty finite values for use in numeric charts and correlations.
const toFiniteNumber = value => {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};
import axios from "axios";

// Fetch and render an interactive chart for a selected saved dataset.
function ChartWidget({ dataset, onRemove }) {
  const chartGroups = {
    visualization: {
      label: "General Visualization",
      charts: { scatter: "Scatter", bar: "Bar", line: "Line" }
    },
    distribution: {
      label: "Distribution Analysis",
      charts: { histogram: "Histogram", box: "Boxplot" }
    },
    heatmap_analysis: {
      label: "Heatmap & Relationship",
      charts: { heatmap: "Heatmap", heatmap_corr: "Correlation Heatmap" }
    },
    predictive: {
      label: "Predictive & Feature",
      charts: { correlation: "Correlation Matrix" }
    }
  };

  // -----------------------------
  // LOCAL STATES (ISOLATED)
  // -----------------------------
  const [category, setCategory] = useState("visualization");
  const [chartType, setChartType] = useState("line");
  const [xAxis, setXAxis] = useState(dataset.columns?.[0] || "");
  const [yAxis, setYAxis] = useState(dataset.columns?.[1] ? [dataset.columns[1]] : []);
  const [graphData, setGraphData] = useState([]);
  const [correlationMethod, setCorrelationMethod] = useState("pearson");
  const [yDropdownOpen, setYDropdownOpen] = useState(false);

  useEffect(() => {
    const loadGraphData = async () => {
      if (!dataset?._id) return;
      try {
        const res = await axios.get(
          `http://localhost:5000/datasets/${dataset._id}/graph?limit=50000`
        );
        setGraphData(res.data.rows || []);
      } catch (err) {
        console.error("Widget load exception:", err);
      }
    };
    loadGraphData();
  }, [dataset._id]);

  const numericColumns = dataset?.columns?.filter(col =>
    graphData.some(row => toFiniteNumber(row[col]) !== null)
  ) || [];

  // -----------------------------
  // MATH MATRIX CALCULATORS
  // -----------------------------
  const getValue = (row, col) => {
    const val = row[col];
    return toFiniteNumber(val);
  };

  const rankArray = (arr) => {
    return arr
      .map((v, i) => ({ v, i }))
      .sort((a, b) => a.v - b.v)
      .reduce((acc, cur, idx) => {
        acc[cur.i] = idx + 1;
        return acc;
      }, []);
  };

  const calculatePearson = (x, y) => {
    const n = x.length;
    const meanX = x.reduce((a, b) => a + b, 0) / n;
    const meanY = y.reduce((a, b) => a + b, 0) / n;
    let num = 0, dx = 0, dy = 0;
    for (let i = 0; i < n; i++) {
      num += (x[i] - meanX) * (y[i] - meanY);
      dx += (x[i] - meanX) ** 2;
      dy += (y[i] - meanY) ** 2;
    }
    return dx && dy ? num / Math.sqrt(dx * dy) : 0;
  };

  const calculateSpearman = (x, y) => {
    return calculatePearson(rankArray(x), rankArray(y));
  };

  const calculateKendall = (x, y) => {
    let concordant = 0, discordant = 0;
    for (let i = 0; i < x.length; i++) {
      for (let j = i + 1; j < x.length; j++) {
        const sign = (x[i] - x[j]) * (y[i] - y[j]);
        if (sign > 0) concordant++;
        else if (sign < 0) discordant++;
      }
    }
    const total = concordant + discordant;
    return total ? (concordant - discordant) / total : 0;
  };

  // -----------------------------
  // DYNAMIC PLOT GENERATOR
  // -----------------------------
  // Convert the selected rows and axes into the trace format expected by Plotly.
  const generatePlotData = () => {
    const isHeatmapMode = chartType === "heatmap" || chartType === "heatmap_corr";
    if (!isHeatmapMode && chartType !== "correlation" && (!xAxis || !yAxis.length)) return [];
    if ((chartType === "correlation" || chartType === "heatmap_corr" || chartType === "heatmap") && !yAxis.length) return [];

    const sortedData = [...graphData];
    if (xAxis && !isHeatmapMode && chartType !== "correlation") {
      sortedData.sort((a, b) => {
        const av = new Date(a[xAxis]).getTime();
        const bv = new Date(b[xAxis]).getTime();
        if (!isNaN(av) && !isNaN(bv)) return av - bv;
        return Number(a[xAxis]) - Number(b[xAxis]);
      });
    }

    if (chartType === "heatmap_corr") {
      const cols = yAxis.length > 0 ? yAxis : numericColumns;
      if (cols.length < 2) return [];

      const matrix = [];
      for (let i = 0; i < cols.length; i++) {
        const rowMatrix = [];
        for (let j = 0; j < cols.length; j++) {
          const validPairs = sortedData
            .map(r => ({ x: toFiniteNumber(r[cols[i]]), y: toFiniteNumber(r[cols[j]]) }))
            .filter(d => d.x !== null && d.y !== null);

          if (validPairs.length < 2) {
            rowMatrix.push(null);
            continue;
          }

          const x = validPairs.map(d => d.x);
          const y = validPairs.map(d => d.y);
          let corr = 0;

          if (correlationMethod === "pearson") corr = calculatePearson(x, y);
          else if (correlationMethod === "spearman") corr = calculateSpearman(x, y);
          else if (correlationMethod === "kendall") corr = calculateKendall(x, y);

          rowMatrix.push(Number(corr.toFixed(2)));
        }
        matrix.push(rowMatrix);
      }

      return [{
        z: matrix, x: cols, y: cols,
        type: "heatmap", colorscale: "RdBu", zmin: -1, zmax: 1, showscale: true
      }];
    }

    if (chartType === "heatmap") {
      const cols = yAxis.length > 0 ? yAxis : numericColumns;
      if (cols.length === 0) return [];

      const zMatrix = sortedData.map(row => cols.map(col => {
        return toFiniteNumber(row[col]);
      }));

      return [{
        z: zMatrix, x: cols, y: sortedData.map((_, i) => i),
        type: "heatmap", colorscale: "Viridis", showscale: true
      }];
    }

    return yAxis.map((y, index) => {
      let xData = [];
      const rawX = sortedData.map(r => r[xAxis]);
      const isSeconds = xAxis.toLowerCase().includes("second");
      const isDate = xAxis.toLowerCase().includes("time") || xAxis.toLowerCase().includes("date");

      if (isSeconds) {
        const base = Number(rawX[0]);
        xData = rawX.map(v => { const num = Number(v); return isNaN(num) ? v : num - base; });
      } else if (isDate) {
        xData = rawX.map(v => new Date(v));
      } else {
        xData = rawX.map((_, i) => i);
      }

      const rawY = sortedData.map(r => getValue(r, y));
      const cleanPairs = sortedData
        .map((r, i) => ({ x: xData[i], y: rawY[i] }))
        .filter(d => d.y !== null);

      return {
        x: chartType === "box" ? undefined : cleanPairs.map(d => d.x),
        y: cleanPairs.map(d => Number(d.y)),
        type: chartType === "histogram" ? "histogram" : chartType === "box" ? "box" : chartType === "line" ? "scatter" : chartType === "scatter" ? "scattergl" : chartType,
        mode: chartType === "line" ? "lines" : chartType === "scatter" ? "markers" : undefined,
        line: { width: 2, shape: "linear" },
        name: y,
        marker: { size: 3 },
        yaxis: index === 0 ? "y" : "y2"
      };
    });
  };

  // Calculate pairwise correlations for the selected numeric columns.
  const generateCorrelationMatrix = () => {
    const cols = yAxis.length ? yAxis : numericColumns;
    return cols.map(col1 => cols.map(col2 => {
      const validPairs = graphData
        .map(r => ({ x: toFiniteNumber(r[col1]), y: toFiniteNumber(r[col2]) }))
        .filter(d => d.x !== null && d.y !== null);
      if (validPairs.length < 2) return null;
      const x = validPairs.map(d => d.x);
      const y = validPairs.map(d => d.y);

      if (correlationMethod === "pearson") return calculatePearson(x, y);
      if (correlationMethod === "spearman") return calculateSpearman(x, y);
      if (correlationMethod === "kendall") return calculateKendall(x, y);
      return 0;
    }));
  };

  const isHeatmapMode = chartType === "heatmap" || chartType === "heatmap_corr";

// Replace your existing widget return with this cleaner, tighter layout
return (
  <div className="flex flex-col h-full bg-[#0B1120] border border-slate-800 rounded-xl overflow-hidden shadow-xl">
    {/* Clean, minimal header */}
    <div className="flex justify-between items-center px-4 py-2 bg-[#0F172A] border-b border-slate-800">
      <h3 className="text-[11px] font-bold text-slate-300 uppercase tracking-wider truncate">
        {dataset.name}
      </h3>
      <button 
        onClick={onRemove} 
        className="text-slate-500 hover:text-red-500 transition-colors"
      >
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 1l10 10M11 1L1 11"/></svg>
      </button>
    </div>

    {/* Compact control strip */}
    <div className="flex gap-1 p-2 bg-[#0B1120] border-b border-slate-800">
      <select className="bg-[#1E293B] text-white text-[10px] px-2 py-1 rounded border border-slate-700 outline-none">
        <option>Line</option>
        <option>Scatter</option>
      </select>
      <select className="bg-[#1E293B] text-white text-[10px] px-2 py-1 rounded border border-slate-700 outline-none flex-1">
        {dataset.columns.map(c => <option key={c}>{c}</option>)}
      </select>
    </div>

    {/* Plot Area */}
    <div className="flex-1 bg-transparent p-2">
      <Plot
        data={generatePlotData()}
        layout={{
          paper_bgcolor: "transparent",
          plot_bgcolor: "transparent",
          font: { color: "#94a3b8", size: 10 },
          margin: { l: 30, r: 10, t: 10, b: 30 },
          showlegend: false
        }}
        useResizeHandler={true}
        style={{ width: "100%", height: "100%" }}
        config={{ displaylogo: false }}
      />
    </div>
  </div>
);
}

export default ChartWidget;