"""Read plain text out of PDF and DOCX resumes."""

import unicodedata
from io import BytesIO

import docx
import pdfplumber

MIN_CHARS_PER_PAGE = 50
_SIGNATURES = {"pdf": b"%PDF-", "docx": b"PK\x03\x04"}
_W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
_W_P, _W_T, _W_TAB, _W_BR, _W_CR = (f"{_W}{name}" for name in ("p", "t", "tab", "br", "cr"))
_MC_FALLBACK = "{http://schemas.openxmlformats.org/markup-compatibility/2006}Fallback"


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


def file_type(data: bytes, filename: str) -> str:
    """"pdf" or "docx", from the extension and the file's first bytes, which must agree."""
    extension = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    signature = _SIGNATURES.get(extension)
    if signature is None or not data.startswith(signature):
        raise UnsupportedFileType()
    return extension


def _pdf_pages(data: bytes) -> list[str]:
    with pdfplumber.open(BytesIO(data)) as pdf:
        return [page.extract_text() or "" for page in pdf.pages]


def _inside(element, tag: str) -> bool:
    """True when an ancestor of element has this tag."""
    parent = element.getparent()
    while parent is not None:
        if parent.tag == tag:
            return True
        parent = parent.getparent()
    return False


def _paragraph_text(paragraph) -> str:
    """The paragraph's own text: text-box paragraphs nested inside it are read on their own."""
    parts = []
    for node in paragraph.iter(_W_T, _W_TAB, _W_BR, _W_CR):
        owner = node.getparent()
        while owner is not None and owner.tag != _W_P:
            owner = owner.getparent()
        if owner is not paragraph:
            continue
        if node.tag == _W_T:
            parts.append(node.text or "")
        else:
            parts.append("\t" if node.tag == _W_TAB else "\n")
    return "".join(parts)


def _docx_text(data: bytes) -> str:
    """Every paragraph in document order: body text, table cells and text boxes.

    Word stores a text box twice, as a shape and as an old-style copy under mc:Fallback;
    only the shape is read, so the text appears once.
    """
    document = docx.Document(BytesIO(data))
    body = document.element.body
    return "\n".join(
        _paragraph_text(paragraph)
        for paragraph in body.iter(_W_P)
        if not _inside(paragraph, _MC_FALLBACK)
    )


def extract_text(data: bytes, filename: str) -> str:
    kind = file_type(data, filename)
    try:
        # Third-party parsers raise many different exception types between versions.
        if kind == "pdf":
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
