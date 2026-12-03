import { createContext, useContext, useState, useEffect } from "react";

const DatasetContext = createContext();

// Shares the active datasets, undo history, comparison list, and theme across pages.
export function DatasetProvider({ children }) {
  const [rawDataset, setRawDataset] = useState(() => {
    return JSON.parse(sessionStorage.getItem("rawDataset")) || null;
  });
  const [cleanDataset, setCleanDataset] = useState(null);
  const [activeDatasetType, setActiveDatasetType] = useState("temp");
  const [history, setHistory] = useState([]);
  const [comparisonDatasets, setComparisonDatasets] = useState([]);
  const [redoStack, setRedoStack] = useState([]);
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem("theme") || "dark";
  });

  // Add a dataset to comparison only once.
  const addDatasetToComparison = (dataset) => {
    if (!comparisonDatasets.find(d => d._id === dataset._id)) {
      setComparisonDatasets(prev => [...prev, dataset]);
    }
  };

  // Remove a dataset from the comparison workspace.
  const removeDatasetFromComparison = (id) => {
    setComparisonDatasets(prev => prev.filter(d => d._id !== id));
  };

  // Save the current dataset before a cleaning operation so it can be undone.
  const saveHistory = dataset => {
   setHistory(previous => [...previous, dataset]);
   setRedoStack([]);
  };

  // Restore the last saved dataset and place the current one on the redo stack.
  const undo = () => {
   if (history.length > 0) {
     const previous = history[history.length - 1];
     setRedoStack(current => [cleanDataset, ...current]);
     setCleanDataset(previous);
     setHistory(current => current.slice(0, -1));
   }
  };

  // Reapply the most recently undone dataset state.
  const redo = () => {
   if (redoStack.length > 0) {
     const next = redoStack[0];
     setHistory(previous => [...previous, cleanDataset]);
     setCleanDataset(next);
     setRedoStack(current => current.slice(1));
   }
  };

  useEffect(() => {
    localStorage.setItem("theme", theme);
    const root = window.document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
      root.classList.remove("light");
    } else {
      root.classList.add("light");
      root.classList.remove("dark");
    }
  }, [theme]);

  useEffect(() => {
    sessionStorage.setItem("rawDataset", JSON.stringify(rawDataset));
  }, [rawDataset]);

  // Keep the raw and cleaned views in sync when the active dataset is renamed.
  const updateActiveDatasetName = (newName) => {
    const updatedRaw = { ...rawDataset, name: newName };
    const updatedClean = { ...cleanDataset, name: newName };
    setRawDataset(updatedRaw);
    setCleanDataset(updatedClean);
  };

  return (
    <DatasetContext.Provider
      value={{
        rawDataset,
        setRawDataset,
        cleanDataset,
        setCleanDataset,
        activeDatasetType,
        setActiveDatasetType,
        updateActiveDatasetName, // Expose this to any page
        theme,
        setTheme,
        comparisonDatasets,
        setComparisonDatasets,
        addDatasetToComparison,
        removeDatasetFromComparison,
        saveHistory,
        undo,
        redo,
        history,
        redoStack
      }}
    >
      {children}
    </DatasetContext.Provider>
  );
}

export function useDataset() {
  // Read the shared dataset state from any child of DatasetProvider.
  return useContext(DatasetContext);
}