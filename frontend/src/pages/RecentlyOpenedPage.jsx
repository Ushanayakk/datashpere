
import DashboardLayout from "../components/DashboardLayout";
import { useEffect, useState } from "react";
import axios from "axios";
import { useDataset } from "../context/DatasetContext";
import { useNavigate } from "react-router-dom";

// List temporary uploads and restore one to the active workspace.
function RecentlyOpenedPage() {
  const [datasets, setDatasets] = useState([]);
  const [loadingId, setLoadingId] = useState(null);
  const [error, setError] = useState("");

  const navigate = useNavigate();

  const {
    setRawDataset,
    setCleanDataset,
    setActiveDatasetType   // ✅ ADD THIS
  } = useDataset();

  // Load temporary datasets that have not yet expired.
  useEffect(() => {
    const fetchData = async () => {
      try {
        const res = await axios.get(
          "http://localhost:5000/datasets/recent"
        );

        setDatasets(res.data);
      } catch (err) {
        console.log(err);
        setError("Failed to load recently opened datasets");
      }
    };

    fetchData();
  }, []);

  // Restore a selected temporary dataset and return to the dashboard.
  const openDataset = (dataset) => {
    setLoadingId(dataset._id);

    try {
      // lightweight safety object
      const optimized = {
        _id: dataset._id,
        name: dataset.name,
        rows: dataset.rows,
        columns: dataset.columns,
        statistics: dataset.statistics,
        dataTypes: dataset.dataTypes,
        missingValues: dataset.missingValues,
        preview: dataset.preview || []
      };

      setRawDataset(optimized);
      setCleanDataset(optimized);

      // 🔥 IMPORTANT: mark as TEMP dataset
      setActiveDatasetType("raw");

      navigate("/");
    } catch (err) {
      console.log(err);
      setError("Failed to open dataset");
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <DashboardLayout>
      <h1 className="text-3xl font-bold mb-6 text-white">
        Recently Opened Datasets
      </h1>

      {error && (
        <div className="mb-4 bg-red-500/20 border border-red-500 text-red-300 p-4 rounded-xl">
          {error}
        </div>
      )}

      {datasets.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-slate-700 bg-slate-950 p-10 text-center text-slate-400">
          <div className="mb-6 inline-flex h-40 w-40 items-center justify-center rounded-3xl bg-slate-900 shadow-inner">
            <svg viewBox="0 0 120 120" className="h-24 w-24 text-slate-500" fill="none" xmlns="http://www.w3.org/2000/svg">
              <rect x="20" y="20" width="80" height="80" rx="20" stroke="currentColor" strokeWidth="6" />
              <circle cx="60" cy="60" r="18" fill="currentColor" opacity="0.2">
                <animate attributeName="opacity" values="0.2;0.6;0.2" dur="2s" repeatCount="indefinite" />
              </circle>
              <path d="M40 70L52 58L68 74L80 62" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" opacity="0.4">
                <animate attributeName="opacity" values="0.4;1;0.4" dur="2s" repeatCount="indefinite" />
              </path>
            </svg>
          </div>
          <h2 className="text-xl font-semibold text-white mb-2">Nothing to show yet</h2>
          <p className="max-w-md text-sm text-slate-400">You haven't opened any datasets recently. Once you do, they will appear here for quick access.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">

          {datasets.map((ds) => (
            <div
              key={ds._id}
              className="bg-slate-900 p-5 rounded-2xl border border-slate-800"
            >
              <h2 className="text-lg font-semibold text-white">
                {ds.name}
              </h2>

              <p className="text-sm text-slate-400">
                Rows: {ds.rows}
              </p>

              <p className="text-sm text-slate-400">
                Columns: {ds.columns?.length || 0}
              </p>

              <p className="text-xs text-yellow-400 mt-1">
                Temporary dataset (expires in 24h)
              </p>

              <button
                onClick={() => openDataset(ds)}
                disabled={loadingId === ds._id}
                className="mt-4 bg-blue-600 hover:bg-blue-700 px-4 py-2 rounded-lg disabled:opacity-50"
              >
                {loadingId === ds._id ? "Opening..." : "Open"}
              </button>
            </div>
          ))}

        </div>
      )}
    </DashboardLayout>
  );
}

export default RecentlyOpenedPage;