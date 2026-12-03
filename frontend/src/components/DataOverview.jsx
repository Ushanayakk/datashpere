
import { useState } from "react";

// Present the stored per-column type, missing-value, and statistical summaries.
function DataOverview({ dataset }) {
  const [showHelpModal, setShowHelpModal] = useState(false);

  if (!dataset) return null;

  const stats = dataset.statistics || {};
  const types = dataset.dataTypes || {};
  const missing = dataset.missingValues || {};
  const columns = dataset.columns || [];

  return (
    <div className="bg-slate-900 rounded-2xl border border-slate-800 overflow-hidden relative">

      {/* HEADER */}
      <div className="p-6 border-b border-slate-800 flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold text-white">
            Advanced Dataset Statistics
          </h2>
          <p className="text-slate-400 mt-2">
            Statistical summary and metadata analysis
          </p>
        </div>
        <button
          onClick={() => setShowHelpModal(true)}
          className="bg-blue-600 hover:bg-blue-500 text-white px-5 py-2.5 rounded-xl font-bold transition shadow-lg text-sm"
        >
          Help
        </button>
      </div>

      {/* TABLE */}
      <div className="overflow-auto max-h-[800px]">
        <table className="min-w-full text-sm text-white">

          {/* HEADER ROW */}
          <thead className="sticky top-0 bg-slate-900 z-10">
            <tr className="text-slate-300">
              <th className="p-4 text-left">Column</th>
              <th className="p-4 text-left">Datatype</th>
              <th className="p-4 text-left">Missing</th>
              <th className="p-4 text-left">Count</th>
              <th className="p-4 text-left">Mean</th>
              <th className="p-4 text-left">Min</th>
              <th className="p-4 text-left">25%</th>
              <th className="p-4 text-left">50%</th>
              <th className="p-4 text-left">75%</th>
              <th className="p-4 text-left">Max</th>
              <th className="p-4 text-left">Range</th>
              <th className="p-4 text-left">Variance</th>
              <th className="p-4 text-left">Std Dev</th>
              <th className="p-4 text-left">IQR</th>
              <th className="p-4 text-left">Skewness</th>
              <th className="p-4 text-left">Kurtosis</th>
            </tr>
          </thead>

          {/* BODY */}
          <tbody>
            {columns.map((col, index) => {
              const colStats = stats[col] || {};
              const colMissing = missing[col];
              const colType = types[col] || "-";

              return (
                <tr
                  key={index}
                  className="hover:bg-slate-800 transition"
                >

                  {/* Column name */}
                  <td className="p-4 border-b border-slate-800 font-medium">
                    {col}
                  </td>

                  {/* Datatype */}
                  <td className="p-4 border-b border-slate-800">
                    {colType}
                  </td>

                  {/* Missing */}
                  <td className="p-4 border-b border-slate-800">
                    {typeof colMissing === "number" ? colMissing : colMissing?.count ?? "-"}
                  </td>

                  {/* Count */}
                  <td className="p-4 border-b border-slate-800">
                    {colStats.count ?? "-"}
                  </td>

                  {/* Mean */}
                  <td className="p-4 border-b border-slate-800">
                    {colStats.mean ?? "-"}
                  </td>

                  {/* Min */}
                  <td className="p-4 border-b border-slate-800">
                    {colStats.min ?? "-"}
                  </td>

                  {/* Q1 */}
                  <td className="p-4 border-b border-slate-800">
                    {colStats.q1 ?? "-"}
                  </td>

                  {/* Median */}
                  <td className="p-4 border-b border-slate-800">
                    {colStats.median ?? "-"}
                  </td>

                  {/* Q3 */}
                  <td className="p-4 border-b border-slate-800">
                    {colStats.q3 ?? "-"}
                  </td>

                  {/* Max */}
                  <td className="p-4 border-b border-slate-800">
                    {colStats.max ?? "-"}
                  </td>

                  {/* Range */}
                  <td className="p-4 border-b border-slate-800">
                    {colStats.range ?? "-"}
                  </td>

                  {/* Variance */}
                  <td className="p-4 border-b border-slate-800">
                    {colStats.variance ?? "-"}
                  </td>

                  {/* Std Dev */}
                  <td className="p-4 border-b border-slate-800">
                    {colStats.std ?? "-"}
                  </td>

                  {/* IQR */}
                  <td className="p-4 border-b border-slate-800">
                    {colStats.iqr ?? "-"}
                  </td>

                  {/* Skewness */}
                  <td className="p-4 border-b border-slate-800">
                    {colStats.skewness ?? "-"}
                  </td>

                  {/* Kurtosis */}
                  <td className="p-4 border-b border-slate-800">
                    {colStats.kurtosis ?? "-"}
                  </td>

                </tr>
              );
            })}
          </tbody>

        </table>
      </div>

      {showHelpModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl w-full max-w-4xl max-h-[85vh] overflow-y-auto shadow-2xl space-y-6 text-left text-slate-200 font-sans">
            <div className="flex justify-between items-center border-b border-slate-850 pb-4">
              <div>
                <h3 className="text-2xl font-extrabold text-white">Statistical Formulas Guide</h3>
                <p className="text-slate-400 text-xs mt-1">Detailed mathematical definitions and utility values of dataset profiling metrics.</p>
              </div>
              <button 
                onClick={() => setShowHelpModal(false)}
                className="bg-slate-800 hover:bg-slate-700 text-white font-bold px-4 py-2 rounded-xl transition"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-850">
                <h4 className="font-bold text-blue-400 text-sm">Datatype</h4>
                <p className="text-slate-400 text-xs mt-1">Rule-based sample check (first 50 values):</p>
                <code className="block bg-slate-900 p-2 rounded text-[10px] text-slate-300 mt-2 whitespace-pre-wrap">Numeric: &gt;70% values are numbers
DateTime: &gt;70% parsed dates or HH:MM:SS
Boolean: &gt;70% "true"/"false"
Categorical: Fallback type</code>
                <p className="text-slate-300 text-xs mt-2"><strong>Why it is useful:</strong> Restricts operations and charts to compatible datatypes.</p>
              </div>

              <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-850">
                <h4 className="font-bold text-blue-400 text-sm">Missing Values</h4>
                <p className="text-slate-400 text-xs mt-1">Sum of null, undefined or empty cell values.</p>
                <code className="block bg-slate-900 p-2 rounded text-[10px] text-slate-300 mt-2">Missing = count(v === null || v === "")</code>
                <p className="text-slate-300 text-xs mt-2"><strong>Why it is useful:</strong> Highlights columns with incomplete data requiring cleaning or imputation.</p>
              </div>

              <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-850">
                <h4 className="font-bold text-blue-400 text-sm">Count</h4>
                <p className="text-slate-400 text-xs mt-1">Total number of non-null records.</p>
                <code className="block bg-slate-900 p-2 rounded text-[10px] text-slate-300 mt-2">Count = N (sample size)</code>
                <p className="text-slate-300 text-xs mt-2"><strong>Why it is useful:</strong> Confirms the sample size and volume of available records for the column.</p>
              </div>

              <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-850">
                <h4 className="font-bold text-blue-400 text-sm">Mean</h4>
                <p className="text-slate-400 text-xs mt-1">Arithmetic average of values in the column.</p>
                <code className="block bg-slate-900 p-2 rounded text-[10px] text-slate-300 mt-2">μ = (Σ x_i) / N</code>
                <p className="text-slate-300 text-xs mt-2"><strong>Why it is useful:</strong> Shows the central tendency or typical baseline value of numeric data.</p>
              </div>

              <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-850">
                <h4 className="font-bold text-blue-400 text-sm">Min / Max</h4>
                <p className="text-slate-400 text-xs mt-1">The lowest and highest boundary values observed.</p>
                <code className="block bg-slate-900 p-2 rounded text-[10px] text-slate-300 mt-2">Min = min(X) | Max = max(X)</code>
                <p className="text-slate-300 text-xs mt-2"><strong>Why it is useful:</strong> Establishes outer data boundaries and flags potential outliers.</p>
              </div>

              <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-850">
                <h4 className="font-bold text-blue-400 text-sm">25% (Q1), 50% (Median), 75% (Q3)</h4>
                <p className="text-slate-400 text-xs mt-1">Values below which 25%, 50%, or 75% of sorted observations fall.</p>
                <code className="block bg-slate-900 p-2 rounded text-[10px] text-slate-300 mt-2">Q1 = 25th percentile | Q2 = Median | Q3 = 75th percentile</code>
                <p className="text-slate-300 text-xs mt-2"><strong>Why it is useful:</strong> Helps analyze data dispersion; Median is robust against outliers unlike Mean.</p>
              </div>

              <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-850">
                <h4 className="font-bold text-blue-400 text-sm">Range</h4>
                <p className="text-slate-400 text-xs mt-1">The absolute spread interval of the variable.</p>
                <code className="block bg-slate-900 p-2 rounded text-[10px] text-slate-300 mt-2">Range = Max - Min</code>
                <p className="text-slate-300 text-xs mt-2"><strong>Why it is useful:</strong> Indicates the overall scale of variable variability.</p>
              </div>

              <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-850">
                <h4 className="font-bold text-blue-400 text-sm">Variance</h4>
                <p className="text-slate-400 text-xs mt-1">Average squared deviation from the mean.</p>
                <code className="block bg-slate-900 p-2 rounded text-[10px] text-slate-300 mt-2">σ² = Σ (x_i - μ)² / N</code>
                <p className="text-slate-300 text-xs mt-2"><strong>Why it is useful:</strong> Measures dispersion; higher values indicate wider spread of values.</p>
              </div>

              <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-850">
                <h4 className="font-bold text-blue-400 text-sm">Std Dev (Standard Deviation)</h4>
                <p className="text-slate-400 text-xs mt-1">Standard linear dispersion index in original data units.</p>
                <code className="block bg-slate-900 p-2 rounded text-[10px] text-slate-300 mt-2">σ = √Variance</code>
                <p className="text-slate-300 text-xs mt-2"><strong>Why it is useful:</strong> Quantifies average variability; used to detect abnormal deviations/outliers.</p>
              </div>

              <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-850">
                <h4 className="font-bold text-blue-400 text-sm">IQR (Interquartile Range)</h4>
                <p className="text-slate-400 text-xs mt-1">The range of the middle 50% of the dataset.</p>
                <code className="block bg-slate-900 p-2 rounded text-[10px] text-slate-300 mt-2">IQR = Q3 - Q1</code>
                <p className="text-slate-300 text-xs mt-2"><strong>Why it is useful:</strong> Robust spread measure unaffected by extreme outliers; baseline for box plots.</p>
              </div>

              <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-850">
                <h4 className="font-bold text-blue-400 text-sm">Skewness</h4>
                <p className="text-slate-400 text-xs mt-1">Measure of distribution asymmetry.</p>
                <code className="block bg-slate-900 p-2 rounded text-[10px] text-slate-300 mt-2">Skewness = [ Σ (x_i - μ)³ / N ] / σ³</code>
                <p className="text-slate-300 text-xs mt-2"><strong>Why it is useful:</strong> Indicates bias (positive = right tail, negative = left tail, 0 = symmetric).</p>
              </div>

              <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-850">
                <h4 className="font-bold text-blue-400 text-sm">Kurtosis</h4>
                <p className="text-slate-400 text-xs mt-1">Measure of tailedness (outlier vulnerability) compared to normal curve.</p>
                <code className="block bg-slate-900 p-2 rounded text-[10px] text-slate-300 mt-2">Kurtosis = ( [ Σ (x_i - μ)⁴ / N ] / σ⁴ ) - 3</code>
                <p className="text-slate-300 text-xs mt-2"><strong>Why it is useful:</strong> High kurtosis (&gt;0) indicates heavy outlier tails; low (&lt;0) indicates thin tails.</p>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

export default DataOverview;