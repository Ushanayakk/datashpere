const evaluateArithmetic = require("./evaluateArithmetic");
const { median, quantile } = require("./numericStatistics");

const isEmpty = value => value === null || value === undefined || String(value).trim() === "";

// Collect finite numeric cells while excluding blanks and invalid values.
const getNumericValues = (rows, column) =>
  rows.filter(row => !isEmpty(row[column])).map(row => Number(row[column])).filter(Number.isFinite);

// Apply saved transformation steps in order; shared by browser cleaning and backend runs.
function applyPipeline(rows, steps) {
  let result = rows.map(row => ({ ...row }));

  for (const step of steps) {
    const columns = Array.isArray(step.columns)
      ? step.columns
      : step.column
        ? [step.column]
        : [];
    const type = step.type;
    const requiredColumns = [...columns];
    if (type === "feature" && step.extra?.mode !== "formula") {
      requiredColumns.push(step.extra?.col1, step.extra?.col2);
    }
    if (result.length) {
      const availableColumns = new Set(Object.keys(result[0]));
      const missingColumns = [...new Set(requiredColumns.filter(Boolean))]
        .filter(column => !availableColumns.has(column));
      if (missingColumns.length) {
        throw new Error(`Pipeline step "${type}" requires missing column(s): ${missingColumns.join(", ")}.`);
      }
    }

    if (["mean", "median", "mode"].includes(type)) {
      for (const column of columns) {
        const currentRows = result;
        const values = currentRows.filter(row => !isEmpty(row[column])).map(row => row[column]);
        let replacement = "";
        if (type === "mean" || type === "median") {
          const numeric = values.map(Number).filter(Number.isFinite);
          if (numeric.length) {
            replacement = type === "mean"
              ? numeric.reduce((sum, value) => sum + value, 0) / numeric.length
              : median(numeric);
          }
        } else if (values.length) {
          const counts = new Map();
          values.forEach(value => counts.set(value, (counts.get(value) || 0) + 1));
          replacement = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
        }
        result = currentRows.map(row => isEmpty(row[column]) ? { ...row, [column]: replacement } : row);
      }
    } else if (type === "removenull") {
      result = result.filter(row => columns.every(column => !isEmpty(row[column])));
    } else if (type === "duplicates") {
      const seen = new Set();
      result = result.filter(row => {
        const signature = JSON.stringify(row);
        if (seen.has(signature)) return false;
        seen.add(signature);
        return true;
      });
    } else if (type === "dropcolumn") {
      result = result.map(row => {
        const updated = { ...row };
        columns.forEach(column => delete updated[column]);
        return updated;
      });
    } else if (type === "rename") {
      const source = columns[0];
      const newName = String(step.extra?.newName || "").trim();
      if (!source || !newName) throw new Error("Rename step is missing its source or new name.");
      if (result.some(row => Object.prototype.hasOwnProperty.call(row, newName))) {
        throw new Error(`Cannot rename "${source}": "${newName}" already exists.`);
      }
      result = result.map(row => {
        const updated = { ...row, [newName]: row[source] };
        delete updated[source];
        return updated;
      });
    } else if (type === "datatype") {
      const target = columns[0];
      result = result.map(row => {
        if (isEmpty(row[target])) return row;
        let value = row[target];
        if (step.extra?.type === "int") value = Number.parseInt(value, 10);
        else if (step.extra?.type === "float") value = Number.parseFloat(value);
        else if (step.extra?.type === "datetime") {
          const timestamp = Date.parse(value);
          value = Number.isNaN(timestamp) ? value : new Date(timestamp).toISOString();
        } else if (step.extra?.type === "string") value = String(value);
        else throw new Error("Data type step has an unsupported target type.");
        if ((step.extra?.type === "int" || step.extra?.type === "float") && !Number.isFinite(value)) value = null;
        return { ...row, [target]: value };
      });
    } else if (type === "remove_outliers") {
      const method = step.extra?.method || "iqr";
      const threshold = Number(step.extra?.threshold ?? (method === "iqr" ? 1.5 : 3));
      if (!Number.isFinite(threshold) || threshold <= 0) throw new Error("Outlier step requires a positive threshold.");
      if (!["iqr", "zscore"].includes(method)) throw new Error(`Unsupported outlier method: ${method}`);
      const remove = new Set();
      const currentRows = result;
      columns.forEach(column => {
        const values = getNumericValues(currentRows, column);
        if (values.length < 2) return;
        if (method === "zscore") {
          const meanValue = values.reduce((sum, value) => sum + value, 0) / values.length;
          const deviation = Math.sqrt(values.reduce((sum, value) => sum + (value - meanValue) ** 2, 0) / values.length);
          currentRows.forEach((row, index) => {
            const value = Number(row[column]);
            if (deviation && !isEmpty(row[column]) && Number.isFinite(value) && Math.abs((value - meanValue) / deviation) > threshold) remove.add(index);
          });
        } else {
          const q1 = quantile(values, 0.25);
          const q3 = quantile(values, 0.75);
          const spread = q3 - q1;
          const lower = q1 - threshold * spread;
          const upper = q3 + threshold * spread;
          currentRows.forEach((row, index) => {
            const value = Number(row[column]);
            if (!isEmpty(row[column]) && Number.isFinite(value) && (value < lower || value > upper)) remove.add(index);
          });
        }
      });
      if (remove.size >= result.length && result.length) throw new Error("Outlier settings would remove every row.");
      result = result.filter((_, index) => !remove.has(index));
    } else if (type === "filter_rows") {
      const target = columns[0];
      const value = Number(step.extra?.filterTarget);
      const operator = step.extra?.filterOp;
      if (!Number.isFinite(value)) throw new Error("Filter step requires a numeric threshold.");
      result = result.filter(row => {
        const current = Number(row[target]);
        if (!Number.isFinite(current)) return false;
        if (operator === ">") return current > value;
        if (operator === "<") return current < value;
        if (operator === "==") return current === value;
        if (operator === ">=") return current >= value;
        if (operator === "<=") return current <= value;
        throw new Error(`Unsupported row filter operator: ${String(operator)}`);
      });
    } else if (type === "feature") {
      if (!step.extra?.newColumn) throw new Error("Calculated-column step is missing its output name.");
      const { col1, col2, operation, mode, formula } = step.extra;
      if (result.some(row => Object.prototype.hasOwnProperty.call(row, step.extra.newColumn))) {
        throw new Error(`Calculated column "${step.extra.newColumn}" already exists.`);
      }
      result = result.map(row => {
        let value;
        if (mode === "formula") {
          let expression = String(formula || "");
          Object.keys(row).sort((a, b) => b.length - a.length).forEach(column => {
            const escaped = column.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            expression = expression.replace(new RegExp(`\\b${escaped}\\b`, "g"), String(Number(row[column]) || 0));
          });
          value = evaluateArithmetic(expression);
          if (!Number.isFinite(value)) value = null;
        } else {
          const first = Number(row[col1]) || 0;
          const second = Number(row[col2]) || 0;
          if (operation === "+") value = first + second;
          else if (operation === "-") value = first - second;
          else if (operation === "*") value = first * second;
          else if (operation === "/") value = second ? first / second : 0;
          else throw new Error("Calculated-column step has an invalid operation.");
        }
        return { ...row, [step.extra.newColumn]: value };
      });
    } else {
      throw new Error(`Unsupported pipeline step: ${String(type)}`);
    }
  }

  return result;
}

module.exports = applyPipeline;
