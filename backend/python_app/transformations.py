"""Safe arithmetic evaluation and shared saved-pipeline transformations."""

import json
import math
import re
from datetime import datetime, timezone
from typing import Any

from .statistics import is_missing, quantile

_TOKEN = re.compile(r"\d*\.?\d+(?:e[+-]?\d+)?|[()+\-*/]", re.IGNORECASE)


def evaluate_arithmetic(expression: str) -> float:
    """Evaluate numeric arithmetic without evaluating arbitrary Python or JavaScript."""
    tokens = _TOKEN.findall(expression)
    if "".join(tokens) != re.sub(r"\s+", "", expression):
        raise ValueError("Calculated-column formula contains unsupported characters.")
    position = 0

    def primary() -> float:
        nonlocal position
        if position < len(tokens) and tokens[position] in {"+", "-"}:
            operator = tokens[position]
            position += 1
            value = primary()
            return value if operator == "+" else -value
        if position < len(tokens) and tokens[position] == "(":
            position += 1
            value = sum_expression()
            if position >= len(tokens) or tokens[position] != ")":
                raise ValueError("Calculated-column formula has unbalanced parentheses.")
            position += 1
            return value
        if position >= len(tokens):
            raise ValueError("Calculated-column formula is invalid.")
        token = tokens[position]
        position += 1
        value = float(token)
        if not math.isfinite(value):
            raise ValueError("Calculated-column formula is invalid.")
        return value

    def product() -> float:
        nonlocal position
        value = primary()
        while position < len(tokens) and tokens[position] in {"*", "/"}:
            operator = tokens[position]
            position += 1
            next_value = primary()
            value = value * next_value if operator == "*" else value / next_value
        return value

    def sum_expression() -> float:
        nonlocal position
        value = product()
        while position < len(tokens) and tokens[position] in {"+", "-"}:
            operator = tokens[position]
            position += 1
            next_value = product()
            value = value + next_value if operator == "+" else value - next_value
        return value

    result = sum_expression()
    if position != len(tokens):
        raise ValueError("Calculated-column formula is invalid.")
    return result


def _number(value: Any) -> float:
    try:
        if value is None or (isinstance(value, str) and not value.strip()):
            return 0.0
        result = float(value)
        return result if math.isfinite(result) else 0.0
    except (TypeError, ValueError):
        return 0.0


def _numeric_values(rows: list[dict[str, Any]], column: str) -> list[float]:
    values = []
    for row in rows:
        value = row.get(column)
        if is_missing(value):
            continue
        try:
            number = float(value)
        except (TypeError, ValueError):
            continue
        if math.isfinite(number):
            values.append(number)
    return values


def _parse_int(value: Any) -> int | None:
    match = re.match(r"^[\s]*([+-]?\d+)", str(value))
    return int(match.group(1)) if match else None


def _parse_float(value: Any) -> float | None:
    match = re.match(r"^[\s]*[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?", str(value), re.I)
    if not match:
        return None
    number = float(match.group(0))
    return number if math.isfinite(number) else None


def _to_iso(value: Any) -> str | Any:
    if isinstance(value, datetime):
        parsed = value
    else:
        text = str(value).strip()
        try:
            parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
        except ValueError:
            for pattern in ("%m/%d/%Y", "%d/%m/%Y", "%Y-%m-%d %H:%M:%S"):
                try:
                    parsed = datetime.strptime(text, pattern)
                    break
                except ValueError:
                    continue
            else:
                return value
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def apply_pipeline(rows: list[dict[str, Any]], steps: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Apply supported transformations in order and raise on invalid steps."""
    result = [dict(row) for row in rows]
    for step in steps:
        columns = step.get("columns") if isinstance(step.get("columns"), list) else (
            [step["column"]] if step.get("column") else []
        )
        kind = step.get("type")
        extra = step.get("extra") or {}
        required = list(columns)
        if kind == "feature" and extra.get("mode") != "formula":
            required.extend([extra.get("col1"), extra.get("col2")])
        if result:
            missing = sorted({col for col in required if col and col not in result[0]})
            if missing:
                raise ValueError(
                    f'Pipeline step "{kind}" requires missing column(s): {", ".join(missing)}.'
                )

        if kind in {"mean", "median", "mode"}:
            for column in columns:
                values = [row[column] for row in result if column in row and not is_missing(row[column])]
                replacement: Any = ""
                if kind in {"mean", "median"}:
                    numeric = _numeric_values(result, column)
                    if numeric:
                        replacement = (
                            sum(numeric) / len(numeric)
                            if kind == "mean"
                            else quantile(numeric, 0.5)
                        )
                elif values:
                    counts: dict[str, int] = {}
                    for value in values:
                        key = json.dumps(value, sort_keys=True, default=str)
                        counts[key] = counts.get(key, 0) + 1
                    winning = max(counts, key=counts.get)
                    replacement = next(
                        value for value in values
                        if json.dumps(value, sort_keys=True, default=str) == winning
                    )
                result = [
                    {**row, column: replacement} if is_missing(row.get(column)) else row
                    for row in result
                ]
        elif kind == "removenull":
            result = [row for row in result if all(not is_missing(row.get(column)) for column in columns)]
        elif kind == "duplicates":
            seen: set[str] = set()
            unique = []
            for row in result:
                signature = json.dumps(row, separators=(",", ":"), default=str)
                if signature not in seen:
                    seen.add(signature)
                    unique.append(row)
            result = unique
        elif kind == "dropcolumn":
            result = [{key: value for key, value in row.items() if key not in columns} for row in result]
        elif kind == "rename":
            source = columns[0] if columns else None
            new_name = str(extra.get("newName") or "").strip()
            if not source or not new_name:
                raise ValueError("Rename step is missing its source or new name.")
            if any(new_name in row for row in result):
                raise ValueError(f'Cannot rename "{source}": "{new_name}" already exists.')
            result = [
                {**{key: value for key, value in row.items() if key != source}, new_name: row.get(source)}
                for row in result
            ]
        elif kind == "datatype":
            target = columns[0] if columns else None
            target_type = extra.get("type")
            for row in result:
                if is_missing(row.get(target)):
                    continue
                if target_type == "int":
                    row[target] = _parse_int(row[target])
                elif target_type == "float":
                    row[target] = _parse_float(row[target])
                elif target_type == "datetime":
                    row[target] = _to_iso(row[target])
                elif target_type == "string":
                    row[target] = str(row[target])
                else:
                    raise ValueError("Data type step has an unsupported target type.")
        elif kind == "remove_outliers":
            method = extra.get("method") or "iqr"
            try:
                threshold = float(extra.get("threshold", 1.5 if method == "iqr" else 3))
            except (TypeError, ValueError):
                threshold = math.nan
            if not math.isfinite(threshold) or threshold <= 0:
                raise ValueError("Outlier step requires a positive threshold.")
            if method not in {"iqr", "zscore"}:
                raise ValueError(f"Unsupported outlier method: {method}")
            remove: set[int] = set()
            for column in columns:
                numeric = _numeric_values(result, column)
                if len(numeric) < 2:
                    continue
                if method == "iqr":
                    q1, q3 = quantile(numeric, 0.25), quantile(numeric, 0.75)
                    lower, upper = q1 - threshold * (q3 - q1), q3 + threshold * (q3 - q1)
                    for index, row in enumerate(result):
                        value = row.get(column)
                        if not is_missing(value):
                            try:
                                number = float(value)
                                if number < lower or number > upper:
                                    remove.add(index)
                            except (TypeError, ValueError):
                                pass
                else:
                    mean = sum(numeric) / len(numeric)
                    deviation = math.sqrt(sum((value - mean) ** 2 for value in numeric) / len(numeric))
                    if deviation:
                        for index, row in enumerate(result):
                            value = row.get(column)
                            if not is_missing(value):
                                try:
                                    if abs((float(value) - mean) / deviation) > threshold:
                                        remove.add(index)
                                except (TypeError, ValueError):
                                    pass
            if len(remove) >= len(result) and result:
                raise ValueError("Outlier settings would remove every row.")
            result = [row for index, row in enumerate(result) if index not in remove]
        elif kind == "filter_rows":
            target = columns[0] if columns else None
            try:
                threshold = float(extra.get("filterTarget"))
            except (TypeError, ValueError):
                raise ValueError("Filter step requires a numeric threshold.")
            operator = extra.get("filterOp")
            operations = {
                ">": lambda value: value > threshold,
                "<": lambda value: value < threshold,
                "==": lambda value: value == threshold,
                ">=": lambda value: value >= threshold,
                "<=": lambda value: value <= threshold,
            }
            if operator not in operations:
                raise ValueError(f"Unsupported row filter operator: {operator}")
            filtered = []
            for row in result:
                if target not in row:
                    continue
                try:
                    raw_value = row.get(target)
                    value = 0.0 if raw_value is None or raw_value == "" else float(raw_value)
                    if math.isfinite(value) and operations[operator](value):
                        filtered.append(row)
                except (TypeError, ValueError):
                    continue
            result = filtered
        elif kind == "feature":
            output = extra.get("newColumn")
            if not output:
                raise ValueError("Calculated-column step is missing its output name.")
            if any(output in row for row in result):
                raise ValueError(f'Calculated column "{output}" already exists.')
            col1, col2 = extra.get("col1"), extra.get("col2")
            operation = extra.get("operation")
            if extra.get("mode") == "formula":
                # Each row gets its own formula substitution; column names are identifiers, not code.
                for row in result:
                    expression = str(extra.get("formula") or "")
                    for column in sorted(row, key=len, reverse=True):
                        expression = re.sub(
                            rf"\b{re.escape(column)}\b",
                            str(_number(row.get(column))),
                            expression,
                        )
                    try:
                        value = evaluate_arithmetic(expression)
                        row[output] = value if math.isfinite(value) else None
                    except (ZeroDivisionError, OverflowError):
                        row[output] = None
            else:
                for row in result:
                    first, second = _number(row.get(col1)), _number(row.get(col2))
                    if operation == "+":
                        value = first + second
                    elif operation == "-":
                        value = first - second
                    elif operation == "*":
                        value = first * second
                    elif operation == "/":
                        value = first / second if second else 0
                    else:
                        raise ValueError("Calculated-column step has an invalid operation.")
                    row[output] = value
        else:
            raise ValueError(f"Unsupported pipeline step: {kind}")
    return result
