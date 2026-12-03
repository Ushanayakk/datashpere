from python_app.statistics import compute_stats, summarize_dataset


def test_statistics_use_even_median_and_count_missing_values() -> None:
    assert compute_stats([1, 4])["median"] == 2.5
    result = summarize_dataset(
        [{"amount": "1"}, {"amount": ""}, {"amount": "4"}],
        ["amount"],
    )
    assert result["statistics"]["amount"]["median"] == 2.5
    assert result["missingValues"] == {"amount": 1}
