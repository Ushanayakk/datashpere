"""Dataset type detection and descriptive statistics."""

import math
from datetime import datetime
from typing import Any


def is_missing(value: Any) -> bool:
    """Match the API's missing-cell definition."""
    return value is None or (isinstance(value, str) and not value.strip())


def quantile(values: list[float], probability: float) -> float | None:
    """Compute a percentile with R-7 linear interpolation."""
    if not values:
        return None
    ordered = sorted(values)
    position = (len(ordered) - 1) * probability
    lower = math.floor(position)
    upper = math.ceil(position)
    weight = position - lower
    return ordered[lower] * (1 - weight) + ordered[upper] * weight


def compute_stats(values: list[float]) -> dict[str, float | int]:
    """Calculate the same population statistics returned by the Node API."""
    numbers = sorted(value for value in values if math.isfinite(value))
    count = len(numbers)
    if not count:
        return {"count": 0}
    mean = sum(numbers) / count
    variance = sum((value - mean) ** 2 for value in numbers) / count
    standard_deviation = math.sqrt(variance)
    q1 = quantile(numbers, 0.25)
    median = quantile(numbers, 0.5)
    q3 = quantile(numbers, 0.75)
    scale = standard_deviation or 1
    skewness = sum(((value - mean) / scale) ** 3 for value in numbers) / count
    kurtosis = sum(((value - mean) / scale) ** 4 for value in numbers) / count - 3
    return {
        "count": count,
        "mean": mean,
        "min": numbers[0],
        "max": numbers[-1],
        "range": numbers[-1] - numbers[0],
        "variance": variance,
        "std": standard_deviation,
        "q1": q1,
        "median": median,
        "q3": q3,
        "iqr": q3 - q1,
        "skewness": skewness,
        "kurtosis": kurtosis,
    }


def detect_type(values: list[Any]) -> str:
    """Infer a broad data type from the first 50 non-missing values."""
    sample = [value for value in values if not is_missing(value)][:50]
    if not sample:
        return "Categorical"
    numeric = boolean = date = 0
    for value in sample:
        text = str(value)
        try:
            number = float(text)
            if math.isfinite(number):
                numeric += 1
                continue
        except (TypeError, ValueError):
            pass
        if text in {"true", "false"}:
            boolean += 1
        else:
            try:
                datetime.fromisoformat(text.replace("Z", "+00:00"))
                date += 1
            except ValueError:
                if len(text) == 8 and text[2] == ":" and text[5] == ":":
                    date += 1
                elif len(text) == 10 and text[4] == "-" and text[7] == "-":
                    date += 1
                elif len(text) == 10 and text[2] == "/" and text[5] == "/":
                    date += 1
    if numeric > len(sample) * 0.7:
        return "Numeric"
    if date > len(sample) * 0.7:
        return "DateTime"
    if boolean > len(sample) * 0.7:
        return "Boolean"
    return "Categorical"


def summarize_dataset(
    rows: list[dict[str, Any]], columns: list[str]
) -> dict[str, dict[str, Any]]:
    """Build per-column statistics, datatype labels, and missing counts."""
    statistics: dict[str, Any] = {}
    data_types: dict[str, str] = {}
    missing_values: dict[str, int] = {}
    for column in columns:
        values = [row.get(column) for row in rows]
        present = [value for value in values if not is_missing(value)]
        numeric: list[float] = []
        for value in present:
            try:
                number = float(value)
            except (TypeError, ValueError):
                continue
            if math.isfinite(number):
                numeric.append(number)
        statistics[column] = compute_stats(numeric) if numeric else {"count": len(present)}
        lower = column.lower()
        data_types[column] = (
            "DateTime"
            if any(part in lower for part in ("time", "date", "timestamp")) or lower == "seconds"
            else detect_type(present)
        )
        missing_values[column] = sum(is_missing(value) for value in values)
    return {
        "statistics": statistics,
        "dataTypes": data_types,
        "missingValues": missing_values,
    }
