// ===============================
// ADVANCED DATA CLEANING ENGINE
// ===============================
import numericStatistics from "./numericStatistics";

const { median, quantile } = numericStatistics;

// Check whether every value in a column can be interpreted as a finite number.
const isNumeric = (arr) =>
  arr.every((v) => !isNaN(parseFloat(v)) && isFinite(v));

// Calculate the arithmetic mean of numeric values.
const mean = (arr) =>
  arr.reduce((a, b) => a + b, 0) / arr.length;

// Return the most frequent value.
const mode = (arr) => {
  const freq = {};
  arr.forEach((v) => (freq[v] = (freq[v] || 0) + 1));
  return Object.keys(freq).reduce((a, b) =>
    freq[a] > freq[b] ? a : b
  );
};

// Calculate the population standard deviation.
const stdDev = (arr) => {
  const m = mean(arr);
  return Math.sqrt(
    arr.reduce((a, b) => a + Math.pow(b - m, 2), 0) /
      arr.length
  );
};

// Scale values into the 0-to-1 interval.
export const minMaxScale = (arr) => {
  const min = Math.min(...arr);
  const max = Math.max(...arr);
  return arr.map((v) => (v - min) / (max - min));
};

// Center values at zero and scale them by standard deviation.
export const zScore = (arr) => {
  const m = mean(arr);
  const sd = stdDev(arr);
  return arr.map((v) => (v - m) / sd);
};

// Remove values outside the 1.5-IQR fences.
export const removeOutliersIQR = (arr) => {
  const q1 = quantile(arr, 0.25);
  const q3 = quantile(arr, 0.75);
  const iqr = q3 - q1;

  const lower = q1 - 1.5 * iqr;
  const upper = q3 + 1.5 * iqr;

  return arr.filter((v) => v >= lower && v <= upper);
};

// Clean the dataset preview using the selected numeric cleaning method.
export const cleanDataset = (dataset, method = "mean") => {
  const cleaned = { ...dataset };

  const columns = dataset.columns;

  columns.forEach((col) => {
    let values = dataset.preview.map((r) => r[col]);

    // handle numeric columns only
    if (isNumeric(values)) {
      values = values.map(Number);

      // fill missing
      const filled = values.map((v) =>
        v === null || v === "" || isNaN(v) ? 0 : v
      );

      // outlier removal
      const noOutliers = removeOutliersIQR(filled);

      let finalValues;

      switch (method) {
        case "mean":
          const m = mean(noOutliers);
          finalValues = filled.map((v) =>
            v === 0 ? m : v
          );
          break;

        case "median":
          const med = median(noOutliers);
          finalValues = filled.map((v) =>
            v === 0 ? med : v
          );
          break;

        case "mode":
          const mo = mode(filled);
          finalValues = filled.map((v) =>
            v === 0 ? mo : v
          );
          break;

        case "minmax":
          finalValues = minMaxScale(filled);
          break;

        case "zscore":
          finalValues = zScore(filled);
          break;

        default:
          finalValues = filled;
      }

      // update dataset
      cleaned.preview = cleaned.preview.map(
        (row, i) => ({
          ...row,
          [col]: finalValues[i] ?? row[col],
        })
      );
    }
  });

  return cleaned;
};