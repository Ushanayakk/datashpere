import { useMemo, useState } from "react";
import { findOutlierRowIndices } from "../utils/statisticalMethods";

// Searchable single-column picker used by cleaning operation controls.
function SearchableColumnSelect({ columns, value, onChange, placeholder }) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const matches = columns.filter((column) =>
    column.toLowerCase().includes(query.trim().toLowerCase())
  );

  const chooseColumn = (column) => {
    onChange(column);
    setQuery("");
    setIsOpen(false);
  };

  return (
    <div>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
        className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-left text-sm text-slate-200 transition hover:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
      >
        <span className={value ? "truncate" : "truncate text-slate-500"}>{value || placeholder}</span>
        <span className="shrink-0 text-slate-500">{isOpen ? "−" : "+"}</span>
      </button>
      {isOpen && (
        <div className="mt-2 rounded-lg border border-slate-700 bg-slate-950 p-2">
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search columns"
            aria-label="Search columns"
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
          />
          {value && (
            <button
              type="button"
              onClick={() => chooseColumn("")}
              className="mt-1 w-full rounded-md px-2 py-1.5 text-left text-[11px] text-slate-400 transition hover:bg-slate-800 hover:text-white"
            >
              Clear selection
            </button>
          )}
          <div className="mt-1 max-h-40 overflow-y-auto">
            {matches.map((column) => (
              <button
                type="button"
                key={column}
                aria-pressed={value === column}
                onClick={() => chooseColumn(column)}
                className={`w-full rounded-md px-2 py-2 text-left text-xs transition hover:bg-slate-800 ${
                  value === column ? "bg-blue-500/10 text-blue-300" : "text-slate-300"
                }`}
              >
                {column}
              </button>
            ))}
            {matches.length === 0 && (
              <p className="px-2 py-3 text-center text-xs text-slate-500">No matching columns.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// Render operation-specific controls and validate input before applying a change.
function CleaningOperation({ title, columns, onApply, type, meta, rows = [] }) {
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [toastType, setToastType] = useState("success");
  
  const [selected, setSelected] = useState([]);
  const [newName, setNewName] = useState("");
  const [dataType, setDataType] = useState("int");
  const [columnSearch, setColumnSearch] = useState("");
  const [aggregateType, setAggregateType] = useState("max");
  const [filterOperator, setFilterOperator] = useState(">");
  const [filterTarget, setFilterTarget] = useState("");
  const [outlierMethod, setOutlierMethod] = useState("iqr");
  const [outlierThreshold, setOutlierThreshold] = useState("1.5");

  // Feature structures parameters
  const [featureCol1, setFeatureCol1] = useState("");
  const [featureCol2, setFeatureCol2] = useState("");
  const [operation, setOperation] = useState("formula");
  const [newColumn, setNewColumn] = useState("");

  const toggleColumn = (col) => {
    setSelected((current) =>
      current.includes(col)
        ? current.filter((item) => item !== col)
        : [...current, col]
    );
  };

  const triggerFeedback = (msg, status = "success") => {
    setToastType(status);
    setToast(msg);
    setTimeout(() => setToast(""), 3500);
  };

  const numericOutlierThreshold = Number(outlierThreshold);
  const hasValidOutlierThreshold =
    Number.isFinite(numericOutlierThreshold) && numericOutlierThreshold > 0;
  const outlierRowIndices = useMemo(() => {
    if (type !== "outliers" || !rows.length || !selected.length || !hasValidOutlierThreshold) {
      return new Set();
    }

    return findOutlierRowIndices(rows, selected, outlierMethod, numericOutlierThreshold);
  }, [type, rows, selected, outlierMethod, numericOutlierThreshold, hasValidOutlierThreshold]);
  const wouldRemoveAllRows = rows.length > 0 && outlierRowIndices.size >= rows.length;

  // Validate the chosen operation's inputs, then notify the parent page to run it.
  const handleApply = () => {
    if (type === "duplicates") {
      if (meta?.duplicateRowIndices?.length === 0) {
        triggerFeedback("No redundancy located. Execution dropped.", "error");
        return;
      }
      onApply([], {}, triggerFeedback);
      setOpen(false);
      return;
    }

    if (type === "outliers") {
      if (selected.length === 0) {
        triggerFeedback("Select at least one numeric column.", "error");
        return;
      }
      if (!hasValidOutlierThreshold) {
        triggerFeedback("Threshold must be a positive number.", "error");
        return;
      }
      if (outlierRowIndices.size === 0) {
        triggerFeedback("No outlier rows were found for this selection.", "error");
        return;
      }
      if (wouldRemoveAllRows) {
        triggerFeedback("This threshold would remove every row. Adjust the method or threshold.", "error");
        return;
      }

      onApply(
        selected,
        { method: outlierMethod, threshold: numericOutlierThreshold },
        triggerFeedback
      );
      setOpen(false);
      return;
    }

    if (type === "feature") {
      if (!newColumn.trim()) return triggerFeedback("Specify an output destination name.", "error");
      
      if (operation === "formula") {
        if (!featureCol1.trim()) return triggerFeedback("Empty custom expression input.", "error");
        onApply([], { mode: "formula", formula: featureCol1, newColumn: newColumn.trim() }, triggerFeedback);
      } else {
        if (!featureCol1 || !featureCol2) return triggerFeedback("Both targets must be assigned.", "error");
        onApply([], { mode: "basic", col1: featureCol1, col2: featureCol2, operation, newColumn: newColumn.trim() }, triggerFeedback);
      }
      setOpen(false);
      return;
    }

    if (selected.length === 0) {
      triggerFeedback("Configuration rejected: No targets selected.", "error");
      return;
    }

    if (type === "rename") {
      if (!newName.trim()) return triggerFeedback("New moniker cannot be blank.", "error");
      onApply(selected, { newName: newName.trim() }, triggerFeedback);
      setOpen(false);
      return;
    }

    if (type === "datatype") {
      onApply(selected, { type: dataType }, triggerFeedback);
      setOpen(false);
      return;
    }

     if (type === "aggregate") {
       if (selected.length === 0) return triggerFeedback("Please select a target column.", "error");
       onApply(selected, { agType: aggregateType }, triggerFeedback);
       setOpen(false);
       return;
     }

     if (type === "filter_rows") {
       if (selected.length === 0) return triggerFeedback("Please select a filtering target.", "error");
       if (!filterTarget.trim()) return triggerFeedback("Threshold cannot be empty.", "error");
       onApply(selected, { filterOp: filterOperator, filterTarget }, triggerFeedback);
       setOpen(false);
       return;
     }
    onApply(selected, {}, triggerFeedback);
    setOpen(false);
  };

  const searchableColumns = columns.filter((column) =>
     column.toLowerCase().includes(columnSearch.trim().toLowerCase())
  );
  const multiColumnOperation = ["mean", "median", "mode", "removenull", "dropcolumn", "outliers"].includes(type);
  const selectableColumns = ["aggregate", "filter_rows", "mean", "median", "outliers"].includes(type)
     ? columns.filter((column) => meta?.columnStats?.[column]?.type === "number")
     : columns;
  const visibleColumns = searchableColumns.filter((column) => selectableColumns.includes(column));
  const allVisibleSelected = visibleColumns.length > 0 &&
     visibleColumns.every((column) => selected.includes(column));

  const selectVisibleColumns = () => {
     if (allVisibleSelected) {
       setSelected((current) => current.filter((column) => !visibleColumns.includes(column)));
     } else {
       setSelected((current) => [...new Set([...current, ...visibleColumns])]);
     }
  };

  const columnSearchInput = (
     <input
       type="search"
       value={columnSearch}
       onChange={(event) => setColumnSearch(event.target.value)}
       placeholder="Search columns"
       aria-label="Search columns"
       className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
     />
  );

  return (
    <>
       <div className="rounded-xl border border-slate-800 bg-slate-900 transition-colors hover:border-slate-700">
         <button
           type="button"
           aria-expanded={open}
           onClick={() => setOpen(!open)}
           className="flex w-full items-center justify-between gap-3 p-3 text-left"
         >
           <span className="min-w-0">
             <span className="block truncate text-sm font-medium text-slate-100">{title}</span>
             {selected.length > 0 && type !== "feature" && (
               <span className="mt-1 block text-xs text-slate-500">{selected.length} selected</span>
             )}
           </span>
           <span className="shrink-0 rounded-md bg-slate-800 px-2 py-1 text-[10px] text-slate-400">
             {open ? "Close" : "Configure"}
           </span>
        </button>

        {open && (
           <div className="space-y-3 border-t border-slate-800 p-3">
            
            {multiColumnOperation && (
               <div className="space-y-2">
                 <div className="flex items-center justify-between gap-3">
                   <span className="text-xs font-medium text-slate-300">
                     Choose columns{["mean", "median", "outliers"].includes(type) ? " (numeric)" : ""}
                   </span>
                   <span className="text-[11px] text-slate-500">{selected.length} selected</span>
                 </div>
                 {columnSearchInput}
                 <div className="flex gap-2">
                   <button
                     type="button"
                     onClick={selectVisibleColumns}
                     className="rounded-md border border-slate-700 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 transition hover:border-blue-500 hover:text-white"
                   >
                     {allVisibleSelected ? "Deselect shown" : "Select shown"}
                   </button>
                   <button
                     type="button"
                     onClick={() => setSelected([])}
                     disabled={selected.length === 0}
                     className="rounded-md px-2.5 py-1.5 text-[11px] font-medium text-slate-400 transition hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                   >
                     Clear
                   </button>
                 </div>
                 <div className="max-h-64 space-y-1 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950 p-2">
                 {visibleColumns.map(col => {
                  const stat = meta?.columnStats[col];
                  return (
                     <label
                       key={col}
                       className="flex cursor-pointer items-start gap-3 rounded-lg border border-transparent p-2.5 text-slate-200 transition hover:border-slate-700 hover:bg-slate-900"
                     >
                        <input
                          type="checkbox"
                           className="mt-0.5 h-4 w-4 shrink-0 rounded accent-blue-500"
                          checked={selected.includes(col)}
                          onChange={() => toggleColumn(col)}
                        />
                         <div className="min-w-0 flex-1">
                           <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                             <span className="break-all text-xs font-medium text-slate-100">{col}</span>
                             <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">{stat?.type || "unknown"}</span>
                           </div>
                           <p className="mt-1 text-[11px] text-slate-500">
                             {stat?.nullCount || 0} missing value{stat?.nullCount === 1 ? "" : "s"}
                           </p>
                           {stat?.recommendation && (
                             <p className="mt-1 text-[11px] leading-4 text-slate-400">{stat.recommendation}</p>
                           )}
                        </div>
                     </label>
                  );
                })}
                 {visibleColumns.length === 0 && (
                   <p className="p-3 text-center text-xs text-slate-500">No matching columns.</p>
                 )}
                 </div>
              </div>
            )}

            {type === "duplicates" && (
              <p className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs leading-5 text-slate-300">
                Found <span className="font-semibold text-rose-400">{meta?.duplicateRowIndices?.length || 0}</span> duplicate rows. Applying this operation removes identical rows.
              </p>
            )}

            {type === "outliers" && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-medium text-slate-300">
                    Detection method
                    <select
                      value={outlierMethod}
                      onChange={(event) => {
                        const method = event.target.value;
                        setOutlierMethod(method);
                        setOutlierThreshold(method === "iqr" ? "1.5" : "3");
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-slate-200 focus:border-blue-500 focus:outline-none"
                    >
                      <option value="iqr">IQR fences</option>
                      <option value="zscore">Z-score</option>
                    </select>
                  </label>
                  <label className="block text-xs font-medium text-slate-300">
                    {outlierMethod === "iqr" ? "IQR multiplier" : "Z-score cutoff"}
                    <input
                      type="number"
                      min="0.1"
                      step="0.1"
                      value={outlierThreshold}
                      onChange={(event) => setOutlierThreshold(event.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-slate-200 focus:border-blue-500 focus:outline-none"
                    />
                  </label>
                </div>
                <p className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs leading-5 text-slate-400">
                  {outlierMethod === "iqr"
                    ? "Flags values outside Q1 - multiplier x IQR or Q3 + multiplier x IQR. Default multiplier: 1.5."
                    : "Flags values whose absolute population Z-score exceeds the cutoff. Default cutoff: 3."}
                  {" "}Rows with an outlier in any selected column are removed; missing and nonnumeric cells are ignored.
                  {" "}Undo is available after applying.
                </p>
                <p className="text-xs text-slate-300" aria-live="polite">
                  Rows matching this rule:{" "}
                  <span className="font-semibold text-amber-300">{outlierRowIndices.size}</span>
                  {wouldRemoveAllRows && (
                    <span className="ml-2 text-rose-300">This would remove every row.</span>
                  )}
                </p>
              </div>
            )}

            {(type === "rename" || type === "datatype") && (
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-300">Target column</label>
                <SearchableColumnSelect
                  columns={columns}
                  value={selected[0] || ""}
                  onChange={(value) => setSelected(value ? [value] : [])}
                  placeholder="Choose a column"
                />
              </div>
            )}

            {type === "datatype" && (
              <label className="block text-xs font-medium text-slate-300">
                Convert to
                <select
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-slate-200 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  value={dataType}
                  onChange={(e) => setDataType(e.target.value)}
                >
                  <option value="int">Integer</option>
                  <option value="float">Decimal number</option>
                  <option value="string">Text</option>
                  <option value="datetime">Date and time</option>
                </select>
              </label>
            )}

            {type === "rename" && (
              <label className="block text-xs font-medium text-slate-300">
                New column name
                <input
                  type="text"
                  placeholder="Enter a name"
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-slate-200 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
              </label>
            )}

            {type === "feature" && (
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-300">
                  Operation
                  <select
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-slate-200 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  value={operation}
                  onChange={(e) => setOperation(e.target.value)}
                >
                  <option value="formula">Custom formula</option>
                  <option value="+">Add (+)</option>
                  <option value="-">Subtract (-)</option>
                  <option value="*">Multiply (*)</option>
                  <option value="/">Divide (/)</option>
                </select>
                </label>

                {operation !== "formula" ? (
                  <>
                    <SearchableColumnSelect
                      columns={columns}
                      value={featureCol1}
                      onChange={setFeatureCol1}
                      placeholder="Choose first column"
                    />
                    <SearchableColumnSelect
                      columns={columns}
                      value={featureCol2}
                      onChange={setFeatureCol2}
                      placeholder="Choose second column"
                    />
                  </>
                ) : (
                  <label className="block text-xs font-medium text-slate-300">
                    Expression
                    <input
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-sm text-slate-200 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                      placeholder="Example: ColA * 1.15"
                      value={featureCol1}
                      onChange={(e) => setFeatureCol1(e.target.value)}
                    />
                  </label>
                )}
                <label className="block text-xs font-medium text-slate-300">
                  New column name
                  <input
                    type="text"
                    placeholder="Enter a name"
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-slate-200 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                    value={newColumn}
                    onChange={(e) => setNewColumn(e.target.value)}
                  />
                </label>
              </div>
            )}

            {type === "aggregate" && (
              <div className="space-y-3">
                <SearchableColumnSelect
                  columns={selectableColumns}
                  value={selected[0] || ""}
                  onChange={(value) => setSelected(value ? [value] : [])}
                  placeholder="Choose a numeric column"
                />
                <label className="block text-xs font-medium text-slate-300">
                  Calculation
                  <select
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-slate-200 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                    value={aggregateType}
                    onChange={(event) => setAggregateType(event.target.value)}
                  >
                    <option value="max">Maximum</option>
                    <option value="min">Minimum</option>
                    <option value="avg">Average</option>
                  </select>
                </label>
              </div>
            )}

            {type === "filter_rows" && (
              <div className="space-y-3">
                <SearchableColumnSelect
                  columns={selectableColumns}
                  value={selected[0] || ""}
                  onChange={(value) => setSelected(value ? [value] : [])}
                  placeholder="Choose a numeric column"
                />
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-2">
                  <label className="text-xs font-medium text-slate-300">
                    Condition
                    <select
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-2.5 text-sm text-slate-200 focus:border-blue-500 focus:outline-none"
                      value={filterOperator}
                      onChange={(event) => setFilterOperator(event.target.value)}
                    >
                      <option value=">">Greater than</option>
                      <option value="<">Less than</option>
                      <option value=">=">At least</option>
                      <option value="==">Equals</option>
                    </select>
                  </label>
                  <label className="text-xs font-medium text-slate-300">
                    Value
                    <input
                      type="number"
                      value={filterTarget}
                      onChange={(event) => setFilterTarget(event.target.value)}
                      placeholder="Enter threshold"
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-slate-200 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                    />
                  </label>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleApply}
              disabled={
                type === "outliers" &&
                (selected.length === 0 || !hasValidOutlierThreshold || outlierRowIndices.size === 0 || wouldRemoveAllRows)
              }
              className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {type === "aggregate"
                ? "Calculate"
                : type === "filter_rows"
                ? "Apply filter"
                : type === "duplicates"
                ? "Remove duplicates"
                : type === "outliers"
                ? wouldRemoveAllRows
                  ? "Adjust threshold to keep rows"
                  : `Remove ${outlierRowIndices.size} outlier ${outlierRowIndices.size === 1 ? "row" : "rows"}`
                : "Apply changes"}
            </button>
          </div>
        )}
      </div>

      {toast && (
        <div className={`fixed bottom-6 right-6 px-5 py-3 rounded-xl shadow-xl z-50 text-white text-xs font-mono border transition-all ${
          toastType === "success" ? "bg-emerald-950 border-emerald-500 text-emerald-200" : "bg-red-950 border-red-500 text-red-200"
        }`}>
          {toast}
        </div>
      )}
    </>
  );
}

export default CleaningOperation;