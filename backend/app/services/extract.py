"""Read plain text out of PDF and DOCX resumes."""

import unicodedata
from io import BytesIO

import docx
import pdfplumber

MIN_CHARS_PER_PAGE = 50
_SIGNATURES = {"pdf": b"%PDF-", "docx": b"PK\x03\x04"}


class ExtractionError(Exception):
    message = "This file could not be read."


class UnsupportedFileType(ExtractionError):
    message = "Only PDF and DOCX files are accepted."


class ScannedDocument(ExtractionError):
    message = (
        "We could not find readable text in this file. "
        "If it is a scanned image, upload a text-based PDF or a DOCX file."
    )


class UnreadableFile(ExtractionError):
    message = "This file could not be opened. If it is password-protected, remove the password and upload it again."


def normalise_text(text: str) -> str:
    return unicodedata.normalize("NFKC", text).replace("\x00", "")


def _file_type(data: bytes, filename: str) -> str:
    extension = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    signature = _SIGNATURES.get(extension)
    if signature is None or not data.startswith(signature):
        raise UnsupportedFileType()
    return extension


def _pdf_pages(data: bytes) -> list[str]:
    with pdfplumber.open(BytesIO(data)) as pdf:
        return [page.extract_text() or "" for page in pdf.pages]


def _docx_text(data: bytes) -> str:
    document = docx.Document(BytesIO(data))
    parts = [paragraph.text for paragraph in document.paragraphs]
    for table in document.tables:
        for row in table.rows:
            parts.extend(cell.text for cell in row.cells)
    return "\n".join(parts)


def extract_text(data: bytes, filename: str) -> str:
    file_type = _file_type(data, filename)
    try:
        # Third-party parsers raise many different exception types between versions.
        if file_type == "pdf":
            pages = _pdf_pages(data)
            text, page_count = "\n".join(pages), len(pages)
        else:
            text, page_count = _docx_text(data), 1
    except Exception as exc:
        raise UnreadableFile() from exc
    if page_count == 0:
        raise UnreadableFile()
    text = normalise_text(text)
    visible_chars = sum(1 for char in text if not char.isspace())
    if visible_chars / page_count < MIN_CHARS_PER_PAGE:
        raise ScannedDocument()
    return text
