import DashboardLayout from "../components/DashboardLayout";
import { useEffect, useState } from "react";
import axios from "axios";
import { useDataset } from "../context/DatasetContext";
import { useNavigate } from "react-router-dom";
import { FaLock, FaUnlock } from "react-icons/fa";

// Browse saved datasets, open them, manage password locks, or delete them.
function SavedDataPage() {
  const [datasets, setDatasets] = useState([]);
  const [filteredDatasets, setFilteredDatasets] = useState([]);

  const [loadingId, setLoadingId] = useState(null);
  const [error, setError] = useState("");

  const [type, setType] = useState("");
  const [fileNumber, setFileNumber] = useState("");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const navigate = useNavigate();

  const { setRawDataset, setCleanDataset } = useDataset();

  // State for the password dialog and the action awaiting verification.
  const [lockModalOpen, setLockModalOpen] = useState(false);
  const [lockAction, setLockAction] = useState(""); // "lock" | "unlock" | "open" | "delete"
  const [lockTargetId, setLockTargetId] = useState(null);
  const [passwordInput, setPasswordInput] = useState("");
  const [lockError, setLockError] = useState("");

  // Fetch permanent datasets displayed by this page.
  useEffect(() => {
    const fetchData = async () => {
      try {
        const res = await axios.get("http://localhost:5000/datasets");

        setDatasets(res.data || []);
      } catch (err) {
        console.log(err);
        setError("Failed to load saved datasets");
      }
    };

    fetchData();
  }, []);

  // Apply the selected type, file-number, and text filters to the dataset list.
  useEffect(() => {
    let result = [...datasets];

    if (type) {
      result = result.filter(d => d.type === type);
    }

    if (fileNumber) {
  result = result.filter( d => d.fileNumber === fileNumber
  );
}

    if (search) {
      result = result.filter(d =>
        d.name.toLowerCase().includes(search.toLowerCase())
      );
    }

    setFilteredDatasets(result);
  }, [datasets, type, fileNumber, search]);

  // =========================
  // FILE NUMBER OPTIONS (SECOND LEVEL FILTER FIX)
  // =========================
  const fileOptions = datasets.filter(
  d => !type || d.type === type
).filter(
  (d, index, self) =>
    index === self.findIndex(x =>
      x.fileNumber === d.fileNumber &&
      x.type === d.type
    )
);

  // Load dataset metadata and preview rows, then activate it in the workspace.
  const openDataset = async (datasetId, password = "") => {
    try {
      setLoadingId(datasetId);
      setError("");

      const headers = {};
      if (password) {
        headers["x-dataset-password"] = password;
      }

      const res = await axios.get(
        `http://localhost:5000/datasets/${datasetId}`,
        { 
          headers,
          timeout: 15000 
        }
      );

      if (!res.data) throw new Error("Dataset not found");

      const optimizedData = {
        _id: res.data._id,
        name: res.data.name,
        rows: res.data.rows,
        columns: res.data.columns,
        statistics: res.data.statistics,
        dataTypes: res.data.dataTypes,
        missingValues: res.data.missingValues,
        preview: (res.data.preview || []).slice(0, 100),
        password: password // Cache the password in context for future full loads
      };

      setRawDataset(optimizedData);
      setCleanDataset(optimizedData);

      navigate("/");

    } catch (err) {
      console.log(err);
      setError(
        err.response?.data?.message ||
        err.message ||
        "Failed to open dataset"
      );
    } finally {
      setLoadingId(null);
    }
  };

  // Ask for a password when needed, then delegate the actual deletion.
  const deleteDataset = (dataset) => {
    if (dataset.isLocked) {
      setLockAction("delete");
      setLockTargetId(dataset._id);
      setPasswordInput("");
      setLockError("");
      setLockModalOpen(true);
    } else {
      deleteDatasetDirect(dataset._id);
    }
  };

  // Delete a dataset after user confirmation and update the displayed list.
  const deleteDatasetDirect = async (id, password = "") => {
    const confirmDelete = window.confirm(
      "Are you sure you want to delete this dataset?"
    );

    if (!confirmDelete) return;

    try {
      const headers = {};
      if (password) {
        headers["x-dataset-password"] = password;
      }
      await axios.delete(`http://localhost:5000/datasets/${id}`, { headers });
      setDatasets(prev => prev.filter(d => d._id !== id));
      alert("Dataset deleted successfully");
    } catch (err) {
      console.log(err);
      alert(err.response?.data?.message || "Delete failed");
    }
  };

  // Open unlocked datasets immediately or request the password for locked ones.
  const handleOpenClick = (dataset) => {
    if (dataset.isLocked) {
      setLockAction("open");
      setLockTargetId(dataset._id);
      setPasswordInput("");
      setLockError("");
      setLockModalOpen(true);
    } else {
      openDataset(dataset._id);
    }
  };

  // Open the password dialog for locking or unlocking a dataset.
  const handleLockToggleClick = (dataset) => {
    setLockTargetId(dataset._id);
    setLockAction(dataset.isLocked ? "unlock" : "lock");
    setPasswordInput("");
    setLockError("");
    setLockModalOpen(true);
  };

  // Perform the requested lock, unlock, open, or delete action after verification.
  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setLockError("");
    
    if (!passwordInput) {
      setLockError("Password is required");
      return;
    }
    
    try {
      if (lockAction === "lock") {
        await axios.post(`http://localhost:5000/datasets/${lockTargetId}/lock`, {}, {
          headers: { "x-dataset-password": passwordInput }
        });
        alert("Dataset locked successfully");
        setDatasets(prev => prev.map(d => d._id === lockTargetId ? { ...d, isLocked: true } : d));
        setLockModalOpen(false);
      } else if (lockAction === "unlock") {
        await axios.post(`http://localhost:5000/datasets/${lockTargetId}/unlock`, {}, {
          headers: { "x-dataset-password": passwordInput }
        });
        alert("Dataset unlocked successfully");
        setDatasets(prev => prev.map(d => d._id === lockTargetId ? { ...d, isLocked: false } : d));
        setLockModalOpen(false);
      } else if (lockAction === "open") {
        const res = await axios.post(`http://localhost:5000/datasets/${lockTargetId}/verify-lock`, {}, {
          headers: { "x-dataset-password": passwordInput }
        });
        if (res.data.success) {
          setLockModalOpen(false);
          openDataset(lockTargetId, passwordInput);
        }
      } else if (lockAction === "delete") {
        const res = await axios.post(`http://localhost:5000/datasets/${lockTargetId}/verify-lock`, {}, {
          headers: { "x-dataset-password": passwordInput }
        });
        if (res.data.success) {
          setLockModalOpen(false);
          deleteDatasetDirect(lockTargetId, passwordInput);
        }
      }
    } catch (err) {
      setLockError(err.response?.data?.message || "Invalid password or operation failed");
    }
  };

  const selectDataset = (dataset) => {
    setSelectedId(dataset._id);
  };
  return (
    <DashboardLayout>
      <div className="max-w-7xl mx-auto p-6">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-extrabold text-white tracking-tight">Saved Datasets</h1>
          <p className="text-slate-400 mt-2">Manage and analyze your permanently stored data.</p>
        </div>

        {/* Control Bar */}
        <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl flex flex-wrap gap-4 mb-8 shadow-sm">
          <div className="flex-1 min-w-[200px]">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search datasets by name..."
              className="w-full bg-slate-950 border border-slate-700 text-white px-4 py-2.5 rounded-xl text-sm focus:border-blue-500 outline-none transition"
            />
          </div>
          
          <div className="flex gap-2">
            <select value={type} onChange={(e) => setType(e.target.value)} className="bg-slate-950 border border-slate-700 text-slate-300 px-4 py-2.5 rounded-xl text-sm">
              <option value="">All Types</option>
              <option value="A">Type A</option>
              <option value="B">Type B</option>
            </select>
            
            <select value={fileNumber} onChange={(e) => setFileNumber(e.target.value)} className="bg-slate-950 border border-slate-700 text-slate-300 px-4 py-2.5 rounded-xl text-sm">
              <option value="">All Files</option>
              {fileOptions.map(d => <option key={d._id} value={d.fileNumber}>{d.type}-{d.fileNumber}</option>)}
            </select>
          </div>
        </div>

        {/* Dataset Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredDatasets.map(dataset => (
            <div
              key={dataset._id}
              className={`group p-6 rounded-3xl border transition-all duration-300 relative ${
                selectedId === dataset._id 
                  ? "border-blue-500/50 bg-blue-900/10" 
                  : "border-slate-800 bg-slate-900 hover:border-slate-700"
              }`}
            >
              {/* Header Title with Lock Toggle Icon */}
              <div className="flex justify-between items-start mb-2">
                <h2 className="text-xl font-bold text-white truncate pr-2 flex-1">{dataset.name}</h2>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleLockToggleClick(dataset);
                  }}
                  className="text-slate-400 hover:text-white transition p-1.5 rounded-lg hover:bg-slate-800/50"
                  title={dataset.isLocked ? "Unlock file (Require Permission)" : "Lock file for privacy"}
                >
                  {dataset.isLocked ? (
                    <FaLock className="text-blue-500 text-sm animate-pulse" />
                  ) : (
                    <FaUnlock className="text-slate-500 hover:text-slate-300 text-sm" />
                  )}
                </button>
              </div>

              <div className="flex gap-4 mb-6 text-sm text-slate-400">
                <span>{dataset.rows.toLocaleString()} rows</span>
                <span>{dataset.columns?.length || 0} columns</span>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() => handleOpenClick(dataset)}
                  className="flex-1 bg-white hover:bg-slate-200 text-slate-950 font-semibold py-2.5 rounded-xl transition flex justify-center items-center gap-1.5"
                >
                  {dataset.isLocked && <FaLock className="text-xs" />}
                  {loadingId === dataset._id ? "Loading..." : "Open Analysis"}
                </button>
                <button
                  onClick={() => deleteDataset(dataset)}
                  className="px-4 py-2.5 border border-slate-700 hover:border-red-900 text-slate-400 hover:text-red-400 rounded-xl transition"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* PRIVACY LOCK PASSCODE DIALOG MODAL */}
      {lockModalOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center z-50 animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl w-80 shadow-2xl font-sans text-xs text-slate-200 space-y-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-white flex items-center gap-2">
              <FaLock className="text-blue-500" />
              {lockAction === "lock" && "Create Privacy Lock"}
              {lockAction === "unlock" && "Remove Privacy Lock"}
              {lockAction === "open" && "File Permission Check"}
              {lockAction === "delete" && "Authorize Deletion"}
            </h3>

            <p className="text-slate-400 leading-relaxed text-[11px]">
              {lockAction === "lock" && "Set a password to restrict opening or deleting this dataset."}
              {lockAction === "unlock" && "Enter the password to remove the privacy lock from this file."}
              {lockAction === "open" && "This dataset is locked. Enter password to start analysis."}
              {lockAction === "delete" && "Enter the password to authorize deleting this dataset."}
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

              {lockError && (
                <p className="text-red-400 text-[10px] font-mono leading-tight">{lockError}</p>
              )}

              <div className="flex justify-end gap-2 font-mono text-[10px] uppercase font-bold pt-2">
                <button
                  type="button"
                  onClick={() => setLockModalOpen(false)}
                  className="px-4 py-2 bg-slate-950 hover:bg-slate-850 border border-slate-850 text-slate-400 rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl transition-colors"
                >
                  Confirm
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
export default SavedDataPage;