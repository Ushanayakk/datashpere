import numericStatistics from "./numericStatistics";

const { median } = numericStatistics;

// Apply one legacy cleaning action to the dataset preview.
export function applyTransformation(data, action) {

  let updated = { ...data };

  const { type, columns, value, newName, formula } = action;

  const rows = updated.preview;

  switch (type) {

    case "fill_mean":
      columns.forEach(col => {
        const mean =
          rows.reduce((a, b) => a + Number(b[col] || 0), 0) /
          rows.length;

        updated.preview = rows.map(r => ({
          ...r,
          [col]: mean
        }));
      });
      break;

    case "fill_median":
      columns.forEach(col => {
        const values = rows
          .map(row => row[col])
          .filter(value => value !== null && value !== undefined && String(value).trim() !== "")
          .map(Number)
          .filter(Number.isFinite);
        const medianValue = median(values);

        updated.preview = rows.map(r => ({
          ...r,
          [col]: medianValue ?? ""
        }));
      });
      break;

    case "fill_mode":
      columns.forEach(col => {
        const freq = {};
        rows.forEach(r => {
          const v = r[col];
          freq[v] = (freq[v] || 0) + 1;
        });

        const mode = Object.keys(freq).reduce((a, b) =>
          freq[a] > freq[b] ? a : b
        );

        updated.preview = rows.map(r => ({
          ...r,
          [col]: mode
        }));
      });
      break;

    case "custom_fill":
      columns.forEach(col => {
        updated.preview = rows.map(r => ({
          ...r,
          [col]: value
        }));
      });
      break;

    case "drop_column":
      updated.columns = updated.columns.filter(c => !columns.includes(c));
      updated.preview = rows.map(r => {
        const newRow = { ...r };
        columns.forEach(c => delete newRow[c]);
        return newRow;
      });
      break;

    case "drop_row":
      updated.preview = rows.filter((_, i) => i !== value);
      break;

    case "minmax":
      columns.forEach(col => {
        const values = rows.map(r => Number(r[col]));
        const min = Math.min(...values);
        const max = Math.max(...values);

        updated.preview = rows.map(r => ({
          ...r,
          [col]: (r[col] - min) / (max - min)
        }));
      });
      break;

    case "zscore":
      columns.forEach(col => {
        const values = rows.map(r => Number(r[col]));
        const mean = values.reduce((a, b) => a + b) / values.length;
        const std = Math.sqrt(
          values.reduce((a, b) => a + Math.pow(b - mean, 2), 0) /
          values.length
        );

        updated.preview = rows.map(r => ({
          ...r,
          [col]: (r[col] - mean) / std
        }));
      });
      break;

    case "rename":
      updated.columns = updated.columns.map(c =>
        c === columns[0] ? newName : c
      );

      updated.preview = rows.map(r => {
        const newRow = { ...r };
        newRow[newName] = newRow[columns[0]];
        delete newRow[columns[0]];
        return newRow;
      });
      break;

    case "remove_duplicates":
      const seen = new Set();
      updated.preview = rows.filter(r => {
        const key = JSON.stringify(r);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      break;

  }

  return updated;
}