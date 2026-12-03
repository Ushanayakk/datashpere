import DashboardLayout from "../components/DashboardLayout";
import DataOverview from "../components/DataOverview";
import { useDataset } from "../context/DatasetContext";
import { useState } from "react";

// Let the user switch between raw and cleaned metadata summaries.
function DataOverviewPage() {
  const { rawDataset, cleanDataset } = useDataset();
  const [mode, setMode] = useState("raw");

  const dataset = mode === "clean" ? cleanDataset : rawDataset;

  return (
    <DashboardLayout>
      <div className="flex justify-between items-end mb-8">
        <div>
          <h1 className="text-3xl font-bold text-white">Dataset Overview</h1>
          <p className="text-slate-400 mt-1">
            Monitor and analyze your {mode} data structure and metrics.
          </p>
        </div>

        {/* PROFESSIONAL SEGMENTED CONTROL */}
        <div className="bg-slate-900 p-1 rounded-xl border border-slate-800 flex">
          {["raw", "clean"].map((type) => (
            <button
              key={type}
              onClick={() => setMode(type)}
              className={`px-6 py-2 rounded-lg text-sm font-medium transition-all ${
                mode === type
                  ? "bg-blue-600 text-white shadow-lg"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {type.charAt(0).toUpperCase() + type.slice(1)} Dataset
            </button>
          ))}
        </div>
      </div>

      {/* DATA DISPLAY */}
      {dataset ? (
        <div className="animate-in fade-in duration-500">
          <DataOverview dataset={dataset} />
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center h-64 border-2 border-dashed border-slate-800 rounded-2xl bg-slate-900/50">
          <div className="text-slate-500 mb-2">No dataset loaded</div>
          <p className="text-slate-600 text-sm">Please upload or select a dataset to begin.</p>
        </div>
      )}
    </DashboardLayout>
  );
}

export default DataOverviewPage;