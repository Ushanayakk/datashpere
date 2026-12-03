import numericStatistics from "./numericStatistics";

const { quantile } = numericStatistics;

// Convert a non-empty value to a finite number; blanks and invalid values are missing.
const toFiniteNumber = (value) => {
  if (value === null || value === undefined || String(value).trim() === "") {
    return null;
  }

  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

// Compute Pearson correlation from already paired numeric values.
const pearsonFromPairs = (pairs) => {
  if (pairs.length < 2) return 0;

  const meanX = pairs.reduce((sum, pair) => sum + pair[0], 0) / pairs.length;
  const meanY = pairs.reduce((sum, pair) => sum + pair[1], 0) / pairs.length;
  let numerator = 0;
  let sumSquaredX = 0;
  let sumSquaredY = 0;

  pairs.forEach(([x, y]) => {
    const differenceX = x - meanX;
    const differenceY = y - meanY;
    numerator += differenceX * differenceY;
    sumSquaredX += differenceX ** 2;
    sumSquaredY += differenceY ** 2;
  });

  const denominator = Math.sqrt(sumSquaredX * sumSquaredY);
  return denominator ? numerator / denominator : 0;
};

// Assign average ranks to tied values for Spearman correlation.
const averageRanks = (values) => {
  const sorted = values
    .map((value, index) => ({ value, index }))
    .sort((left, right) => left.value - right.value);
  const ranks = new Array(values.length);

  for (let start = 0; start < sorted.length;) {
    let end = start;
    while (end + 1 < sorted.length && sorted[end + 1].value === sorted[start].value) {
      end++;
    }

    const averageRank = (start + 1 + end + 1) / 2;
    for (let index = start; index <= end; index++) {
      ranks[sorted[index].index] = averageRank;
    }
    start = end + 1;
  }

  return ranks;
};

// Compute Kendall's tau-b, accounting for ties in either input column.
const kendallTauB = (pairs) => {
  let concordant = 0;
  let discordant = 0;
  let tiesX = 0;
  let tiesY = 0;

  for (let left = 0; left < pairs.length; left++) {
    for (let right = left + 1; right < pairs.length; right++) {
      const differenceX = Math.sign(pairs[left][0] - pairs[right][0]);
      const differenceY = Math.sign(pairs[left][1] - pairs[right][1]);

      if (differenceX === 0 && differenceY === 0) continue;
      if (differenceX === 0) {
        tiesX++;
      } else if (differenceY === 0) {
        tiesY++;
      } else if (differenceX === differenceY) {
        concordant++;
      } else {
        discordant++;
      }
    }
  }

  const denominator = Math.sqrt(
    (concordant + discordant + tiesX) *
    (concordant + discordant + tiesY)
  );
  return denominator ? (concordant - discordant) / denominator : 0;
};

// Calculate Pearson, Spearman, or Kendall correlation from pairwise valid cells.
export const calculateCorrelation = (valuesX, valuesY, method = "pearson") => {
  if (!["pearson", "spearman", "kendall"].includes(method)) {
    throw new RangeError(`Unsupported correlation method: ${method}`);
  }

  const pairCount = Math.min(valuesX.length, valuesY.length);
  const pairs = [];
  for (let index = 0; index < pairCount; index++) {
    const x = toFiniteNumber(valuesX[index]);
    const y = toFiniteNumber(valuesY[index]);
    if (x !== null && y !== null) pairs.push([x, y]);
  }

  if (method === "kendall") return kendallTauB(pairs);
  if (method === "spearman") {
    const ranksX = averageRanks(pairs.map((pair) => pair[0]));
    const ranksY = averageRanks(pairs.map((pair) => pair[1]));
    const rankedPairs = ranksX.map((rank, index) => [rank, ranksY[index]]);
    return pearsonFromPairs(rankedPairs);
  }

  return pearsonFromPairs(pairs);
};

// Return row indices outside the chosen IQR or z-score threshold.
export const findOutlierRowIndices = (
  rows,
  columns,
  method = "iqr",
  threshold = method === "iqr" ? 1.5 : 3
) => {
  if (!["iqr", "zscore"].includes(method)) {
    throw new RangeError(`Unsupported outlier method: ${method}`);
  }

  const cutoff = Number(threshold);
  if (!Number.isFinite(cutoff) || cutoff <= 0) {
    throw new RangeError("Outlier threshold must be a positive finite number.");
  }

  const outlierIndices = new Set();

  columns.forEach((column) => {
    const numericRows = rows
      .map((row, index) => ({ index, value: toFiniteNumber(row[column]) }))
      .filter((entry) => entry.value !== null);
    const values = numericRows.map((entry) => entry.value);

    if (values.length < 2) return;

    if (method === "iqr") {
      const sorted = [...values].sort((left, right) => left - right);
      const q1 = quantile(sorted, 0.25);
      const q3 = quantile(sorted, 0.75);
      const iqr = q3 - q1;
      const lowerFence = q1 - cutoff * iqr;
      const upperFence = q3 + cutoff * iqr;

      numericRows.forEach(({ index, value }) => {
        if (value < lowerFence || value > upperFence) outlierIndices.add(index);
      });
      return;
    }

    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    const variance = values.reduce(
      (sum, value) => sum + (value - mean) ** 2,
      0
    ) / values.length;
    const standardDeviation = Math.sqrt(variance);
    if (standardDeviation === 0) return;

    numericRows.forEach(({ index, value }) => {
      if (Math.abs((value - mean) / standardDeviation) > cutoff) {
        outlierIndices.add(index);
      }
    });
  });

  return outlierIndices;
};

export { toFiniteNumber };
