from pathlib import Path

from python_app.file_io import is_supported_upload, parse_upload, read_upload_headers


def test_excel_csv_extension_and_excel_style_csv_headers(tmp_path: Path) -> None:
    source = tmp_path / "excel-export.csv"
    source.write_text("account,total\nA,10\n", encoding="utf-8")
    assert is_supported_upload("legacy.xls")
    assert is_supported_upload("excel-export.csv")
    assert read_upload_headers(source, "excel-export.csv") == ["account", "total"]
    assert parse_upload(source, "excel-export.csv")[1] == [{"account": "A", "total": "10"}]


def test_pdf_header_contract_does_not_depend_on_upload_content(tmp_path: Path) -> None:
    path = tmp_path / "sample.pdf"
    path.write_bytes(b"not parsed by the header route")
    assert read_upload_headers(path, "sample.pdf") == ["content"]
