
import { useDataset } from "../context/DatasetContext";

// Show the application title and currently active dataset name.
function Navbar() {
  const { rawDataset } = useDataset();

  return (
    <div className="sticky top-0 z-50 h-16 bg-slate-900 border-b border-slate-800 flex items-center justify-between px-6">
      
      {/* Dashboard Title */}
      <h2 className="text-xl font-semibold text-white">
        Analytics Dashboard
      </h2>

      {/* Dynamic Active File Name */}
      <div className="flex items-center gap-3">
        {rawDataset ? (
          <div className="flex items-center gap-2 bg-slate-950 border border-slate-700 px-4 py-1.5 rounded-full">
            <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-xs font-medium text-slate-300">
              Active: <span className="text-white font-bold">{rawDataset.name}</span>
            </span>
          </div>
        ) : (
          <span className="text-sm text-slate-500 italic">No dataset loaded</span>
        )}
      </div>

    </div>
  );
}

export default Navbar;