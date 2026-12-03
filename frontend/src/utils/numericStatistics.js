// Calculate a percentile using the R-7 linear interpolation convention.
function quantile(values, probability) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * probability;
  const lowerIndex = Math.floor(position);
  const upperIndex = Math.ceil(position);
  const weight = position - lowerIndex;
  return sorted[lowerIndex] * (1 - weight) + sorted[upperIndex] * weight;
}

// Return the 50th percentile using the shared quantile convention.
function median(values) {
  return quantile(values, 0.5);
}

module.exports = { quantile, median };
