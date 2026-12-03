"""Read supported upload formats into the API's row-object representation."""

import csv
import re
from pathlib import Path
from typing import Any

import openpyxl
import pymupdf

SUPPORTED_EXTENSIONS = {".csv", ".xls", ".xlsx", ".txt", ".pdf"}


def is_supported_upload(filename: str) -> bool:
    """Validate uploads by extension because browser MIME types are unreliable."""
    return Path(filename).suffix.lower() in SUPPORTED_EXTENSIONS


def _read_txt(path: Path) -> tuple[list[str], list[dict[str, Any]]]:
    text = path.read_text(encoding="utf-8-sig")
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    if not lines:
        return [], []
    delimiter: str | re.Pattern[str] = "," if "," in lines[0] else re.compile(r"\s+")
    columns = [cell.strip() for cell in re.split(delimiter, lines[0]) if cell.strip()]
    rows = []
    for line in lines[1:]:
        values = re.split(delimiter, line)
        rows.append({column: values[index] if index < len(values) else "" for index, column in enumerate(columns)})
    return columns, rows


def _read_excel(path: Path, extension: str) -> tuple[list[str], list[dict[str, Any]]]:
    if extension == ".xls":
        import xlrd

        workbook = xlrd.open_workbook(path)
        if not workbook.nsheets:
            return [], []
        sheet = workbook.sheet_by_index(0)
        source = [
            [sheet.cell_value(row, column) for column in range(sheet.ncols)]
            for row in range(sheet.nrows)
        ]
    else:
        workbook = openpyxl.load_workbook(path, read_only=True, data_only=True)
        if not workbook.worksheets:
            return [], []
        sheet = workbook.worksheets[0]
        source = [list(row) for row in sheet.iter_rows(values_only=True)]
        workbook.close()
    if not source:
        return [], []
    columns = [str(value if value is not None else "") for value in source[0]]
    rows: list[dict[str, Any]] = []
    for cells in source[1:]:
        if not any(value is not None and str(value).strip() for value in cells):
            continue
        rows.append({
            column: cells[index] if index < len(cells) and cells[index] is not None else ""
            for index, column in enumerate(columns)
        })
    return columns, rows


def read_data_file(filepath: str | Path, original_name: str | None = None) -> list[dict[str, Any]]:
    """Read CSV, TXT, XLS, XLSX, or PDF content as a list of row dictionaries."""
    path = Path(filepath)
    extension = Path(original_name or path.name).suffix.lower()
    if extension == ".csv":
        with path.open("r", encoding="utf-8-sig", newline="") as source:
            return [dict(row) for row in csv.DictReader(source)]
    if extension == ".txt":
        return _read_txt(path)[1]
    if extension in {".xls", ".xlsx"}:
        return _read_excel(path, extension)[1]
    if extension == ".pdf":
        with pymupdf.open(path) as document:
            text = "\n".join(page.get_text() for page in document).strip()
        return [{"content": line.strip()} for line in text.splitlines() if line.strip()]
    raise ValueError("Supported file formats are CSV, TXT, XLS, XLSX, and PDF.")


def read_upload_headers(filepath: str | Path, original_name: str) -> list[str]:
    """Read the first row of a supported file for the upload column selector."""
    path = Path(filepath)
    extension = Path(original_name).suffix.lower()
    if extension == ".pdf":
        return ["content"]
    if extension == ".csv":
        with path.open("r", encoding="utf-8-sig", newline="") as source:
            return next(csv.reader(source), [])
    if extension == ".txt":
        return _read_txt(path)[0]
    if extension in {".xls", ".xlsx"}:
        return _read_excel(path, extension)[0]
    raise ValueError("Unsupported file type.")


def parse_upload(filepath: str | Path, original_name: str) -> tuple[list[str], list[dict[str, Any]]]:
    """Read upload rows and their source columns using the same format rules."""
    path = Path(filepath)
    extension = Path(original_name).suffix.lower()
    if extension == ".csv":
        with path.open("r", encoding="utf-8-sig", newline="") as source:
            reader = csv.DictReader(source)
            return list(reader.fieldnames or []), [dict(row) for row in reader]
    if extension == ".txt":
        return _read_txt(path)
    if extension in {".xls", ".xlsx"}:
        return _read_excel(path, extension)
    if extension == ".pdf":
        rows = read_data_file(path, original_name)
        return ["content"], rows
    raise ValueError("Unsupported file type.")
