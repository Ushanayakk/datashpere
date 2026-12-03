import {
  calculateCorrelation,
  findOutlierRowIndices,
} from "./statisticalMethods";

describe("calculateCorrelation", () => {
  test("calculates Pearson correlation from row-aligned numeric pairs", () => {
    expect(calculateCorrelation([1, null, 3], [2, 100, 6], "pearson")).toBeCloseTo(1);
  });

  test("calculates Spearman correlation for a monotonic nonlinear relationship", () => {
    expect(calculateCorrelation([1, 2, 3, 4], [1, 4, 9, 16], "spearman")).toBeCloseTo(1);
  });

  test("assigns average ranks to tied values for Spearman", () => {
    expect(calculateCorrelation([1, 1, 2], [1, 1, 2], "spearman")).toBeCloseTo(1);
  });

  test("calculates tie-adjusted Kendall tau-b", () => {
    expect(calculateCorrelation([1, 1, 2], [1, 2, 2], "kendall")).toBeCloseTo(0.5);
  });

  test("returns zero for constant values and rejects unknown methods", () => {
    expect(calculateCorrelation([4, 4, 4], [1, 2, 3], "pearson")).toBe(0);
    expect(() => calculateCorrelation([1], [1], "unknown")).toThrow(RangeError);
  });
});

describe("findOutlierRowIndices", () => {
  const rows = [1, 2, 3, 4, 100].map((value) => ({ value }));

  test("uses the IQR fences and ignores missing or nonnumeric cells", () => {
    expect(findOutlierRowIndices(rows, ["value"], "iqr")).toEqual(new Set([4]));
    expect(findOutlierRowIndices([{ value: null }, { value: "bad" }], ["value"], "iqr"))
      .toEqual(new Set());
  });

  test("uses the selected z-score threshold", () => {
    const zRows = [0, 0, 0, 0, 10].map((value) => ({ value }));
    expect(findOutlierRowIndices(zRows, ["value"], "zscore", 1.5)).toEqual(new Set([4]));
  });

  test("unions rows flagged by any selected column", () => {
    const multiColumnRows = [
      { first: 1, second: 1 },
      { first: 2, second: 2 },
      { first: 3, second: 3 },
      { first: 4, second: 100 },
      { first: 100, second: 4 },
    ];
    expect(findOutlierRowIndices(multiColumnRows, ["first", "second"], "iqr"))
      .toEqual(new Set([3, 4]));
  });

  test("rejects invalid thresholds", () => {
    expect(() => findOutlierRowIndices(rows, ["value"], "iqr", 0)).toThrow(RangeError);
  });
});
