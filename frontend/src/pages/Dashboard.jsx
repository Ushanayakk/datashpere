
import { useState, useEffect } from "react";
import axios from "axios";

import DashboardLayout from "../components/DashboardLayout";
import FileUpload from "../components/FileUpload";
import { useDataset } from "../context/DatasetContext";

// Show the active dataset's paged rows and provide upload/save controls.
function Dashboard() {
  const { rawDataset, setCleanDataset } = useDataset();
  const [zoom, setZoom] = useState(100);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [page, setPage] = useState(1);
  const [tableRows, setTableRows] = useState([]);
  const [totalPages, setTotalPages] = useState(1);

  const [showSaveModal, setShowSaveModal] = useState(false);
  const [datasetType, setDatasetType] = useState("A");
  const [fileNumber, setFileNumber] = useState("");

  // Load only the requested page so large datasets do not fill the browser at once.
  useEffect(() => {
    const loadPage = async () => {
      if (!rawDataset?._id) return;
      try {
        const res = await axios.get(
          `http://localhost:5000/datasets/${rawDataset._id}/page`,
          {
            params: {
              page,
              limit: 1000
            }
          }
        );
        setTableRows(res.data.rows || []);
        setTotalPages(res.data.totalPages || 1);
      } catch (err) {
        console.error(err);
        setTableRows([]);
      }
    };
    loadPage();
  }, [page, rawDataset]);

  /* RESET PAGE POINTER ON NEW DATASET LOAD */
  useEffect(() => {
    setPage(1);
  }, [rawDataset]);

  /* FLUSH OLD TRANSLATION CACHE FROM EXTRACTED CONTEXT */
  useEffect(() => {
    if (rawDataset) {
      setCleanDataset(null);
    }
  }, [rawDataset, setCleanDataset]);

  // Mark the current temporary upload as permanently saved in the database.
  const saveDataset = async () => {
    try {
      if (!fileNumber.trim()) {
        alert("Enter file number");
        return;
      }

      const finalName = `${datasetType}-${fileNumber}`;

      // VERIFY BLOCK DUPLICATIONS
      const existing = await axios.get("http://localhost:5000/datasets");
      const alreadyExists = existing.data.some((d) => d.name === finalName);

      if (alreadyExists) {
        alert("Dataset already exists");
        return;
      }

      // SAVE PERMANENT WORKSPACE REFERENCE
      await axios.post(
        `http://localhost:5000/datasets/${rawDataset._id}/permanent`,
        {
          type: datasetType,
          fileNumber: finalName,
          name: finalName
        }
      );

      alert("Initial dataset version saved permanently");
      setShowSaveModal(false);
      setDatasetType("A");
      setFileNumber("");
    } catch (err) {
      console.error(err);
      alert("Save failed");
    }
  };

  // Build a compact page-number list with ellipses for the table controls.
  const getPages = () => {
    const pages = [];
    let start = Math.max(page - 1, 1);
    let end = Math.min(page + 1, totalPages);

    if (start > 1) {
      pages.push(1);
      if (start > 2) pages.push("...");
    }

    for (let i = start; i <= end; i++) {
      pages.push(i);
    }

    if (end < totalPages) {
      if (end < totalPages - 1) pages.push("...");
      pages.push(totalPages);
    }

    return pages;
  };

  return (
    <DashboardLayout>
      {/* WRAPPER CONTAINER: Configured with precise outer padding layout definitions */}
      <div className="bg-slate-950 w-full h-[calc(100vh-48px)] text-slate-200 font-sans antialiased text-xs flex flex-col p-4 gap-4 overflow-hidden">
        
        {/* FILE INGESTION DROPZONE: Spans full width layout configuration */}
        <div className="w-full shrink-0">
          <FileUpload setLoading={setLoading} setError={setError} />
        </div>

        {/* LOADING PROGRESS BANNER */}
        {loading && (
          <div className="bg-blue-950/40 border border-blue-500/30 text-blue-400 px-3 py-2 rounded font-mono tracking-tight shrink-0 flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse"></span>
            Opening and structuring workspace dataset...
          </div>
        )}

        {/* ERROR BOUNDARY FEEDBACK BANNER */}
        {error && (
          <div className="bg-red-950/40 border border-red-500/30 text-red-400 px-3 py-2 rounded font-mono tracking-tight shrink-0 flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500"></span>
            {error}
          </div>
        )}

        {/* MASTER INTERFACE GRID METRIC LAYER */}
        {rawDataset && !loading && (
          <div className="flex flex-col flex-1 min-h-0 w-full bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-xl">
            
            {/* COMPACT DASHBOARD CONSOLE ACTION BAR */}
            <div className="flex items-center justify-between px-3 py-2 bg-slate-900 border-b border-slate-800 font-mono text-[11px] shrink-0">
              <div className="flex items-center gap-4">
                <span className="text-slate-400">
                  Rows: <span className="text-blue-400 font-bold">{rawDataset.rows || 0}</span>
                </span>
                <span className="text-slate-500 border-l border-slate-800 pl-4">
                  Columns: <span className="text-green-400 font-bold">{rawDataset?.columns?.length || 0}</span>
                </span>
              </div>
              
              {/* INTERACTION CONSOLE PACK: DB Action sits tight beside scaling controls */}
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setShowSaveModal(true)}
                  className="px-2.5 py-1 bg-blue-600 hover:bg-blue-500 font-medium text-white rounded transition-colors shadow-sm font-sans tracking-wide uppercase text-[10px]"
                >
                  Save to Database
                </button>

                <div className="flex items-center gap-1 bg-slate-950 border border-slate-850 rounded p-0.5">
                  <span className="text-slate-500 text-[10px] uppercase font-bold px-1.5 select-none">Scale: {zoom}%</span>
                  <button 
                    onClick={() => setZoom(z => Math.max(z - 10, 50))}
                    className="w-5 h-5 flex items-center justify-center bg-slate-900 hover:bg-slate-800 text-slate-300 rounded-sm transition-colors font-sans font-bold"
                    title="Zoom Out"
                  >
                    -
                  </button>
                  <button 
                    onClick={() => setZoom(z => Math.min(z + 10, 150))}
                    className="w-5 h-5 flex items-center justify-center bg-slate-900 hover:bg-slate-800 text-slate-300 rounded-sm transition-colors font-sans font-bold"
                    title="Zoom In"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            {/* SPREADSHEET VIEWER PANEL GRID - Free of intermediate line dividers */}
            <div className="flex-1 overflow-auto bg-slate-950 min-h-0">
              <table className="w-full text-[11px] font-mono border-collapse text-left" style={{ zoom: `${zoom}%` }}>
                <thead>
                  <tr className="bg-slate-900 sticky top-0 z-10 text-slate-400 border-b border-slate-800 shadow-sm">
                    {rawDataset?.columns?.map((col, i) => (
                      <th key={i} className="p-2 font-semibold whitespace-nowrap select-none">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Array.isArray(tableRows) && tableRows.length > 0 ? (
                    tableRows.map((row, rowIndex) => (
                      <tr key={rowIndex} className="border-b border-slate-900/60 transition-colors hover:bg-slate-900/30">
                        {rawDataset?.columns?.map((col, colIndex) => {
                          const val = row?.[col];
                          const isEmpty = val === null || val === undefined || String(val).trim() === "";
                          
                          return (
                            <td key={colIndex} className="p-2 max-w-xs truncate text-slate-300">
                              {isEmpty ? (
                                <span className="text-red-500/40 font-bold italic select-none">-</span>
                              ) : (
                                String(val)
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={rawDataset?.columns?.length || 1} className="p-8 text-center text-slate-500 italic">
                        No rows found to display in this view block.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* LOWER TERMINAL CONTROL PAGINATION STRIP */}
            <div className="flex justify-center items-center gap-1 px-3 py-2 bg-slate-900 border-t border-slate-800 font-mono text-[11px] shrink-0">
              <button
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
                className="px-2 py-0.5 bg-slate-950 hover:bg-slate-800 border border-slate-800 rounded text-slate-300 disabled:opacity-30 disabled:hover:bg-slate-950 transition-colors"
              >
                Prev
              </button>

              {getPages().map((p, i) => (
                <button
                  key={i}
                  disabled={p === "..."}
                  onClick={() => typeof p === "number" && setPage(p)}
                  className={`px-2 py-0.5 border transition-colors rounded ${
                    page === p 
                      ? "bg-blue-600 border-blue-500 font-bold text-white" 
                      : p === "..." 
                        ? "bg-transparent border-transparent text-slate-600 cursor-default" 
                        : "bg-slate-950 hover:bg-slate-800 border-slate-800 text-slate-400"
                  }`}
                >
                  {p}
                </button>
              ))}

              <button
                disabled={page === totalPages}
                onClick={() => setPage(page + 1)}
                className="px-2 py-0.5 bg-slate-950 hover:bg-slate-800 border border-slate-800 rounded text-slate-300 disabled:opacity-30 disabled:hover:bg-slate-950 transition-colors"
              >
                Next
              </button>
            </div>

          </div>
        )}

        {/* DIALOG POPUP COMMITTING CONSOLE WINDOW */}
        {showSaveModal && (
          <div className="fixed inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center z-50">
            <div className="bg-slate-900 border border-slate-800 p-5 rounded-lg w-80 shadow-2xl font-sans text-xs">
              
              <h2 className="text-[11px] uppercase tracking-wider font-bold text-slate-200 mb-3 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 bg-blue-500 rounded-full"></span>
                Save Initial Dataset Version to DB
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
                  onClick={saveDataset} 
                  className="px-3 py-1 bg-blue-600 hover:bg-blue-500 text-white rounded transition-colors"
                >
                  Confirm Commit
                </button>
              </div>

            </div>
          </div>
        )}

      </div>
    </DashboardLayout>
  );
}

export default Dashboard;