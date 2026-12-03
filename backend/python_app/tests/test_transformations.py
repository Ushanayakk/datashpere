from __future__ import annotations

import pytest

from python_app.transformations import apply_pipeline, evaluate_arithmetic


def test_mean_and_even_median_ignore_empty_cells() -> None:
    rows = [{"value": "1"}, {"value": ""}, {"value": "4"}]
    assert apply_pipeline(rows, [{"type": "mean", "columns": ["value"]}]) == [
        {"value": "1"},
        {"value": 2.5},
        {"value": "4"},
    ]
    assert apply_pipeline(
        [{"value": "1"}, {"value": "4"}, {"value": None}],
        [{"type": "median", "columns": ["value"]}],
    ) == [{"value": "1"}, {"value": "4"}, {"value": 2.5}]


def test_formula_is_arithmetic_only_and_uses_each_rows_values() -> None:
    rows = apply_pipeline(
        [{"left": 2, "right": 3}, {"left": 4, "right": 5}],
        [{
            "type": "feature",
            "columns": [],
            "extra": {"mode": "formula", "formula": "left * (right + 1)", "newColumn": "total"},
        }],
    )
    assert [row["total"] for row in rows] == [8, 24]
    assert evaluate_arithmetic("-(2 + 3) * 4 + 1e1") == -10
    with pytest.raises(ValueError, match="unsupported characters"):
        evaluate_arithmetic("1 + __import__('os')")


def test_pipeline_validates_required_columns_and_datatypes() -> None:
    with pytest.raises(ValueError, match="missing column"):
        apply_pipeline([{"other": 1}], [{"type": "mean", "columns": ["value"]}])
    assert apply_pipeline(
        [{"value": "not-an-int"}],
        [{"type": "datatype", "columns": ["value"], "extra": {"type": "int"}}],
    ) == [{"value": None}]
