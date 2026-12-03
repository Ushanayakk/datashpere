
import DashboardLayout from "../components/DashboardLayout";
import { useEffect, useState } from "react";
import axios from "axios";
import { useDataset } from "../context/DatasetContext";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";

// Manage appearance, workspace reset, and dataset exports.
function SettingsPage() {
  const { setRawDataset, setCleanDataset, theme, setTheme } = useDataset();
  const [datasets, setDatasets] = useState([]);
  const [selectedId, setSelectedId] = useState("");

  // Load dataset choices used by the export controls.
  useEffect(() => {
    axios.get("http://localhost:5000/datasets")
      .then(res => setDatasets(res.data))
      .catch(console.error);
  }, []);

  // Download the selected dataset in CSV format.
  const exportCSV = async (dataset) => {
    if (!dataset) return;
    try {
      const res = await axios.get(`http://localhost:5000/datasets/${dataset._id}/full`);
      const rows = res.data.data || [];
      if (!rows.length) return alert("No data");
      const columns = Object.keys(rows[0]);
      const csv = [columns.join(","), ...rows.map(r => columns.map(c => r[c]).join(","))].join("\n");
      const blob = new Blob([csv], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${dataset.name}.csv`;
      a.click();
    } catch (err) { alert("CSV export failed"); }
  };

  // Download the selected dataset in Excel format.
  const exportExcel = async (dataset) => {
    if (!dataset) return;
    try {
      const res = await axios.get(`http://localhost:5000/datasets/${dataset._id}/full`);
      const worksheet = XLSX.utils.json_to_sheet(res.data.data || []);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Data");
      XLSX.writeFile(workbook, `${dataset.name}.xlsx`);
    } catch (err) { alert("Excel export failed"); }
  };

  // Export a compact PDF summary containing the dataset name and first 25 rows.
  const exportPDF = async (dataset) => {
    if (!dataset) return;
    try {
      const res = await axios.get(`http://localhost:5000/datasets/${dataset._id}/full`);
      const doc = new jsPDF();
      doc.text(dataset.name, 10, 10);
      (res.data.data || []).forEach((row, i) => {
        if (i < 25) doc.text(JSON.stringify(row).slice(0, 90), 10, 20 + (i * 10));
      });
      doc.save(`${dataset.name}.pdf`);
    } catch (err) { alert("PDF export failed"); }
  };

  // Clear the active dataset from React state and session storage.
  const resetDataset = () => {
    if (window.confirm("Reset active dataset?")) {
      setRawDataset(null);
      setCleanDataset(null);
      sessionStorage.removeItem("rawDataset");
    }
  };

  return (
    <DashboardLayout>
      <div className="w-full">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-2xl font-semibold text-white">System Settings</h1>
            <p className="text-slate-400 mt-1 max-w-xl text-sm">Manage datasets and workspace tools.</p>
          </div>

          {/* Compact theme toggle in header */}
          <div className="inline-flex bg-slate-900 border border-slate-800 rounded-md p-1">
            {['dark','light'].map(t => (
              <button
                key={t}
                onClick={() => setTheme(t)}
                className={`px-3 py-1 text-sm rounded ${theme===t ? 'bg-slate-800 text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white'}`}
              >
                {t.charAt(0).toUpperCase()+t.slice(1)}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left column: main settings */}
          <div className="lg:col-span-2 space-y-6">
            {/* Theme handled in header - compact */}

            {/* Export Card */}
            <div className="bg-slate-900 border border-slate-800 rounded-md p-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-medium text-white">Data Export</h3>
                  <p className="text-slate-400 text-sm mt-1">Export full datasets in CSV, Excel, or PDF formats.</p>
                </div>
                <div className="text-slate-400 text-sm">Datasets: <span className="text-white font-semibold">{datasets.length}</span></div>
              </div>

              <div className="mt-4">
                <label className="block text-slate-300 text-sm mb-2">Select dataset</label>
                <select
                  value={selectedId}
                  onChange={(e) => setSelectedId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 text-white p-2 rounded-md text-sm"
                >
                  <option value="">-- Choose dataset to export --</option>
                  {datasets.map(ds => <option key={ds._id} value={ds._id}>{ds.name}</option>)}
                </select>

                <div className="mt-4 flex flex-wrap gap-3">
                  <button
                    onClick={() => exportCSV(datasets.find(d => d._id === selectedId))}
                    disabled={!selectedId}
                    className="disabled:opacity-50 bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1 rounded-md text-sm transition"
                  >
                    CSV
                  </button>

                  <button
                    onClick={() => exportExcel(datasets.find(d => d._id === selectedId))}
                    disabled={!selectedId}
                    className="disabled:opacity-50 bg-blue-600 hover:bg-blue-500 text-white px-3 py-1 rounded-md text-sm transition"
                  >
                    Excel
                  </button>

                  <button
                    onClick={() => exportPDF(datasets.find(d => d._id === selectedId))}
                    disabled={!selectedId}
                    className="disabled:opacity-50 bg-slate-700 hover:bg-slate-600 text-white px-3 py-1 rounded-md text-sm transition"
                  >
                    PDF
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right column: utilities and actions */}
          <div className="space-y-4">
            <div className="bg-slate-900 border border-slate-800 rounded-md p-4">
              <h4 className="text-md font-medium text-white">Workspace</h4>
              <p className="text-slate-400 text-sm mt-2">Clear the current session and remove the active dataset from memory.</p>
              <div className="mt-3">
                <button
                  onClick={resetDataset}
                  className="w-full text-red-600 border border-red-600 hover:bg-red-600 hover:text-white px-3 py-1 rounded-md text-sm transition"
                >
                  Reset Session
                </button>
              </div>
            </div>

            {/* Quick Actions removed per request - keeping page minimal */}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}

export default SettingsPage;