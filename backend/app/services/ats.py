"""Format check: how an applicant tracking system is likely to read a resume file.

The report holds facts, not sentences, so the page can change its wording without
touching stored rows. Personal details are found by their labels only, so a Languages
line listing "Malay, English, Chinese" is not mistaken for a race.
"""

import re
from datetime import date
from io import BytesIO

import docx
import pdfplumber

from app.services.scoring import SECTION_KEYS

# A resume longer than this already gets the page warning; scanning more pages for
# images and tables would only slow the upload.
MAX_SCANNED_PAGES = 10

_CGPA_AFTER = re.compile(r"\bC?GPA\b[^\d\n]{0,12}(\d+(?:\.\d+)?)", re.IGNORECASE)
_CGPA_BEFORE = re.compile(r"(?<![\d.])(\d(?:\.\d+)?)\s*(?:/\s*4(?:\.0+)?\s*)?C?GPA\b", re.IGNORECASE)
_MUET = re.compile(r"\bMUET\b", re.IGNORECASE)
_SPM_STPM = re.compile(
    r"\b(?:SPM|STPM)\b|Sijil Pelajaran Malaysia|Sijil Tinggi Persekolahan Malaysia", re.IGNORECASE
)


def _label(words: str) -> re.Pattern[str]:
    """A label at the start of a line, or after punctuation, followed by ':' or a dash."""
    return re.compile(rf"(?:^|[^\w\s])[ \t]*(?:{words})[ \t]*[:\-\u2013][ \t]*\S", re.IGNORECASE | re.MULTILINE)


_RACE = _label("race|bangsa")
_RELIGION = _label("religion|agama")
_AGE = _label(r"age|umur|date of birth|d\.?o\.?b\.?|tarikh lahir")
_IC_LABEL = re.compile(r"\b(?:N?RIC|I/C|MyKad)\b|\bIC\b", re.IGNORECASE)
_TWELVE_DIGITS = re.compile(r"(?<![\d-])(\d{6})-?(\d{2})-?(\d{4})(?![\d-])")


def _real_birth_date(yymmdd: str) -> bool:
    year, month, day = int(yymmdd[:2]), int(yymmdd[2:4]), int(yymmdd[4:])
    for century in (1900, 2000):
        try:
            date(century + year, month, day)
            return True
        except ValueError:
            continue
    return False


def _has_ic_number(text: str) -> bool:
    for line in text.splitlines():
        labelled = _IC_LABEL.search(line) is not None
        for match in _TWELVE_DIGITS.finditer(line):
            birth, place, _ = match.groups()
            if labelled or (_real_birth_date(birth) and place != "00"):
                return True
    return False


def _has_cgpa(text: str) -> bool:
    for pattern in (_CGPA_AFTER, _CGPA_BEFORE):
        for match in pattern.finditer(text):
            if 0 <= float(match.group(1)) <= 4:
                return True
    return False


def check_text(text: str, sections: dict[str, str]) -> dict:
    """The facts read from the text alone. File facts are left empty (None)."""
    personal = []
    if _has_ic_number(text):
        personal.append("ic_number")
    for kind, pattern in (("race", _RACE), ("religion", _RELIGION), ("age", _AGE)):
        if pattern.search(text):
            personal.append(kind)
    return {
        "file_type": None,
        "pages": None,
        "images": None,
        "tables": None,
        "missing_sections": [key for key in SECTION_KEYS if not (sections.get(key) or "").strip()],
        "has_cgpa": _has_cgpa(text),
        "has_muet": _MUET.search(text) is not None,
        "has_spm_stpm": _SPM_STPM.search(text) is not None,
        "personal": personal,
    }


def _pdf_facts(data: bytes) -> dict:
    with pdfplumber.open(BytesIO(data)) as pdf:
        scanned = pdf.pages[:MAX_SCANNED_PAGES]
        return {
            "pages": len(pdf.pages),
            "images": sum(len(page.images) for page in scanned),
            "tables": sum(len(page.find_tables()) for page in scanned),
        }


def _docx_facts(data: bytes) -> dict:
    document = docx.Document(BytesIO(data))
    return {"pages": None, "images": len(document.inline_shapes), "tables": len(document.tables)}


def check_resume(data: bytes, file_type: str, text: str, sections: dict[str, str]) -> dict:
    """The text facts plus what the file itself shows: pages, images and tables.

    If the file cannot be scanned, the file facts stay empty and the page shows
    "Not checked" for them; the upload itself still succeeds.
    """
    report = check_text(text, sections)
    try:
        # Third-party parsers raise many different exception types between versions.
        facts = _pdf_facts(data) if file_type == "pdf" else _docx_facts(data)
    except Exception:
        return report
    return {**report, "file_type": file_type, **facts}
