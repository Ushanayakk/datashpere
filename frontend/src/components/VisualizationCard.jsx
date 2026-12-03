
import React, { useState, useEffect } from "react";
import Plot from "react-plotly.js";

// Groups available chart types by the analysis goal shown in the selector.
const chartGroups = {
  visualization: {
    label: "General Visualization",
    charts: { scatter: "Scatter", line: "Line", bar: "Bar" }
  },
  distribution: {
    label: "Distribution Analysis",
    charts: { histogram: "Histogram", box: "Box Plot" }
  },
  heatmap_analysis: {
    label: "Heatmap & Relationships",
    charts: { heatmap: "Heatmap" }
  },
  predictive: {
    label: "Predictive & Modeling",
    charts: { correlation: "Correlation Matrix" }
  }
};


const MAX_POINTS = 2000; // Optimal speed boundary for quick browser rendering

// Render chart controls and a Plotly visualization for one dashboard chart.
function VisualizationCard({
  chart,
  dataset,
  updateChart,
  removeChart,
  isFirst,
})

 {
  // Find which category the current chartType belongs to
  const initialCategory = Object.keys(chartGroups).find(cat => 
    Object.keys(chartGroups[cat].charts).includes(chart.chartType)
  ) || "visualization";

  const [category, setCategory] = useState(initialCategory);
  const [useLogScale, setUseLogScale] = useState(false); // Controls empty chart compression

  const handleYAxisChange = (e) => {
    const options = Array.from(e.target.selectedOptions);
    updateChart(chart.id, {
      yAxis: options.map((o) => o.value),
    });
  };

  // Helper converter for strict mathematical matching
  const getValue = (row, col) => {
    if (!row) return null;
    const val = row[col];
    if (val === null || val === undefined) return null;
    const num = Number(val);
    return isNaN(num) ? val : num;
  };

  // Performance Engine: Downsamples rows down to keep interactions fluent
  const safeSample = (data) => {
    if (!data || data.length <= MAX_POINTS) return data;
    const step = Math.ceil(data.length / MAX_POINTS);
    return data.filter((_, i) => i % step === 0);
  };

  // Process data for presentation
  const generatePlotData = () => {
    const rawData = dataset?.graphData || [];
    
    // Core data guards
    if (chart.chartType !== "correlation" && (!chart.xAxis || !chart.yAxis.length)) return [];
    if (chart.chartType === "correlation" && !chart.yAxis.length) return [];

    const sampledData = safeSample(rawData);
    const sortedData = [...sampledData];

    // Don't sort for matrices to prevent process freezing
    if (chart.chartType !== "correlation" && chart.chartType !== "heatmap" && chart.xAxis) {
      sortedData.sort((a, b) => {
        const av = Number(a[chart.xAxis]);
        const bv = Number(b[chart.xAxis]);
        return !isNaN(av) && !isNaN(bv) ? av - bv : 0;
      });
    }

    // ---------------- CORRELATION MATRIX ----------------
    if (chart.chartType === "correlation") {
  const cols =
  chart.yAxis.length > 0
    ? chart.yAxis
    : dataset.columns.filter(col =>
        dataset.dataTypes?.[col] &&
        (
          dataset.dataTypes[col].toLowerCase().includes("number") ||
          dataset.dataTypes[col].toLowerCase().includes("int")
        )
      );

  const matrix = cols.map(col1 =>
    cols.map(col2 => {
      const x = sortedData.map(r => Number(r[col1])).filter(v => !isNaN(v));
      const y = sortedData.map(r => Number(r[col2])).filter(v => !isNaN(v));

      const n = Math.min(x.length, y.length);
      if (n < 2) return 0;

      let sumX = 0, sumY = 0;
      for (let i = 0; i < n; i++) {
        sumX += x[i];
        sumY += y[i];
      }

      const meanX = sumX / n;
      const meanY = sumY / n;

      let num = 0, dx = 0, dy = 0;

      for (let i = 0; i < n; i++) {
        num += (x[i] - meanX) * (y[i] - meanY);
        dx += (x[i] - meanX) ** 2;
        dy += (y[i] - meanY) ** 2;
      }

      return dx && dy ? num / Math.sqrt(dx * dy) : 0;
    })
  );

  return [{
    z: matrix,
    x: cols,
    y: cols,
    type: "heatmap",
    colorscale: "RdBu",
    zmin: -1,
    zmax: 1,
    showscale: true
  }];
}

    // ---------------- 2D MATRIX HEATMAP ----------------
    if (chart.chartType === "heatmap") {
      return [{
        z: chart.yAxis.map(y => sortedData.map(row => {
          const val = Number(row[y]);
          return isNaN(val) ? 0 : val;
        })),
        x: chart.xAxis
  ? sortedData.map(r => r[chart.xAxis])
  : sortedData.map((_, i) => i),
        y: chart.yAxis,
        type: "heatmap",
        colorscale: "Viridis"
      }];
    }

    // ---------------- DEFAULT PLOTS ----------------
    return chart.yAxis.map((y, index) => {
      let xData;
      if (chart.xAxis.toLowerCase() === "seconds") {
        const rawX = sortedData.map(row => Number(row[chart.xAxis]));
        const firstValue = rawX[0] || 0;
        xData = rawX.map(v => Number((v - firstValue).toFixed(3)));
      } else {
        xData = sortedData.map(row => row[chart.xAxis]);
      }

      const yData = sortedData.map(row => {
        const num = Number(row[y]);
        return isNaN(num) ? null : num;
      });

      return {
        x: chart.chartType === "box" ? undefined : xData,
        y: yData,
        type: chart.chartType === "line" ? "scatter" : chart.chartType,
        mode: chart.chartType === "line" ? "lines" : chart.chartType === "scatter" ? "markers" : undefined,
        line: { width: 2, shape: "linear" },
        marker: { size: 3 },
        name: y,
        yaxis: index === 0 ? "y" : "y2"
      };
    });
  };

  const isCorrelation = chart.chartType === "correlation";

  useEffect(() => {
  if (chart.chartType !== "correlation") return;

  const numericCols = dataset.columns.filter(col =>
    typeof dataset.dataTypes?.[col] === "string"
      ? dataset.dataTypes[col].toLowerCase().includes("number") ||
        dataset.dataTypes[col].toLowerCase().includes("int")
      : false
  );

  // only update if different (IMPORTANT)
  if (JSON.stringify(numericCols) !== JSON.stringify(chart.yAxis)) {
    updateChart(chart.id, {
      yAxis: numericCols,
      xAxis: ""
    });
  }
}, [chart.chartType]);


  const renderCondition = isCorrelation ? chart.yAxis.length > 0 : (chart.xAxis && chart.yAxis.length > 0);

  return (
    <div className="h-full flex flex-col bg-slate-900 rounded-2xl border border-slate-800 overflow-hidden">
      {/* HEADER */}
      <div className="flex justify-between items-center px-4 py-3 border-b border-slate-800 bg-slate-950">
        <h2 className="text-sm font-semibold text-slate-300">
          {chart.chartType.toUpperCase()} Visualization
        </h2>
        {!isFirst && (
          <button
            onClick={() => removeChart(chart.id)}
            className="text-red-400 hover:text-red-300 text-sm"
          >
            Remove
          </button>
        )}
      </div>

      {/* CONTROLS */}
      <div className="flex flex-wrap gap-3 p-4 border-b border-slate-800 items-end">
        {/* X AXIS CONTAINER (HIDDEN FOR CORRELATION) */}
{!isCorrelation && (
  <div className="min-w-[160px] transition-opacity">
    <label className="text-xs text-slate-400 block mb-1">
      X Axis
    </label>

    <select
      value={chart.xAxis}
      onChange={(e) => updateChart(chart.id, { xAxis: e.target.value })}
      className="bg-slate-800 px-3 py-2 rounded-xl w-full text-sm text-white"
    >
      <option value="">Select</option>
      {dataset.columns.map((col) => (
        <option key={col} value={col}>
          {col}
        </option>
      ))}
    </select>
  </div>
)}
      {/* Y AXIS / COLUMN SELECTOR */}
<div className="min-w-[220px]">
  <label className="text-xs text-slate-400 block mb-1">
    {isCorrelation ? "Select Numeric Columns" : "Y Axis Columns"}
  </label>

  <select
    multiple
    value={chart.yAxis}
    onChange={handleYAxisChange} disabled={isCorrelation}
    className="bg-slate-800 px-3 py-2 rounded-xl w-full text-sm h-24 text-white"
  >
    {(isCorrelation
      ? dataset.columns.filter(col =>
          dataset.dataTypes?.[col] === "Number" ||
          dataset.dataTypes?.[col] === "Integer"
        )
      : dataset.columns
    ).map((col) => (
      <option key={col} value={col}>
        {col}
      </option>
    ))}
  </select>
</div>

        {/* 1. NEW ANALYTICAL CATEGORY */}
        <div className="min-w-[160px]">
          <label className="text-xs text-slate-400 block mb-1">Analytical Goal</label>
          <select
            value={category}
            onChange={(e) => {
              const nextCat = e.target.value;
              setCategory(nextCat);
              const firstChartInGroup = Object.keys(chartGroups[nextCat].charts)[0];
              updateChart(chart.id, { chartType: firstChartInGroup });
            }}
            className="bg-slate-800 px-3 py-2 rounded-xl w-full text-sm text-white"
          >
            {Object.entries(chartGroups).map(([key, group]) => (
              <option key={key} value={key}>{group.label}</option>
            ))}
          </select>
        </div>

        {/* 2. DYNAMIC CHART SELECTION */}
        <div className="min-w-[160px]">
          <label className="text-xs text-slate-400 block mb-1">Chart Type</label>
          <select
            value={chart.chartType}
            onChange={(e) => updateChart(chart.id, { chartType: e.target.value })}
            className="bg-slate-800 px-3 py-2 rounded-xl w-full text-sm text-white"
          >
            {Object.entries(chartGroups[category].charts).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>

        {/* OPTIONAL LOG SCALE TOGGLE FOR SKEWED RANGES */}
        {["scatter", "line", "bar"].includes(chart.chartType) && (
          <div className="flex items-center gap-2 mb-2 ml-2">
            <input 
              type="checkbox" 
              id={`log-${chart.id}`}
              checked={useLogScale} 
              onChange={(e) => setUseLogScale(e.target.checked)}
              className="rounded bg-slate-800 border-slate-700 text-blue-500 w-4 h-4"
            />
            <label htmlFor={`log-${chart.id}`} className="text-xs text-slate-300 cursor-pointer select-none">
              Logarithmic Axis
            </label>
          </div>
        )}
      </div>

            {/* PLOT PLATFORM */}
      <div className="flex-1 p-2 min-h-[340px]">
        {renderCondition ? (
          <Plot 
            data={generatePlotData()}
            layout={{
              paper_bgcolor: "#0f172a",
              plot_bgcolor: "#0f172a",
              font: { color: "white" },
              autosize: true,
              height: 320,
              margin: { l: 60, r: 60, t: 40, b: 40 },
              title: chart.chartType.toUpperCase(),
              xaxis: { title: isCorrelation ? "" : chart.xAxis },
              yaxis: {
                title: chart.yAxis[0] || "",
                side: "left",
                type: useLogScale ? "log" : "linear",
                autorange: true
              },
              yaxis2: {
                title: chart.yAxis[1] || "",
                overlaying: "y",
                side: "right",
                type: useLogScale ? "log" : "linear",
                autorange: true
              }
            }}
            style={{ width: "100%", height: "100%" }}
            config={{ responsive: true, displaylogo: false }}
          />
        ) : (
          /* FIX: Removed bad brackets and wrapped in a clean, styled text container */
          <div className="h-full min-h-[320px] flex items-center justify-center text-xs text-slate-500 italic">
            {isCorrelation 
              ? "Please select columns on the Y Axis." 
              : "Please select both X and Y Axes to draw canvas."
            }
          </div>
        )}
      </div>
    </div>
  );
}

export default VisualizationCard;
