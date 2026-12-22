import pytest

from app.services.extract import (
    ScannedDocument, UnreadableFile, UnsupportedFileType, extract_text, normalise_text,
)
from tests.fixture_files import docx_file, encrypted_pdf, image_only_pdf, text_pdf, two_column_pdf

PAGE_1 = [
    "EDUCATION",
    "Bachelor of Computer Science, Universiti Malaya, 2022 - 2026",
    "SKILLS",
    "Python, JavaScript, React, PostgreSQL, Docker, Git",
]
PAGE_2 = [
    "PROJECTS",
    "JobMatch: resume matcher built with FastAPI, spaCy and Next.js",
    "Campus Market: React Native marketplace used by 300 students",
]
LEFT = ["EDUCATION", "BSc Computer Science", "Universiti Malaya", "SKILLS", "Python, PostgreSQL, Docker"]
RIGHT = ["PROJECTS", "JobMatch with FastAPI", "Campus Market app", "EXPERIENCE", "Intern, Acme Sdn Bhd"]


def test_pdf_text_from_every_page():
    text = extract_text(text_pdf([PAGE_1, PAGE_2]), "cv.pdf")
    assert "Universiti Malaya" in text
    assert "Campus Market" in text


def test_uppercase_extension_is_accepted():
    assert "PostgreSQL" in extract_text(text_pdf([PAGE_1]), "CV.PDF")


def test_docx_reads_paragraphs_and_table_cells():
    data = docx_file(PAGE_1, table_rows=[["Languages", "Python, Java"], ["Tools", "Docker, Git"]])
    text = extract_text(data, "cv.docx")
    assert "Universiti Malaya" in text
    assert "Python, Java" in text
    assert "Docker, Git" in text


def test_two_column_pdf_keeps_both_columns():
    text = extract_text(two_column_pdf(LEFT, RIGHT), "two-col.pdf")
    for word in ("Universiti", "PostgreSQL", "FastAPI", "Acme"):
        assert word in text


def test_image_only_pdf_is_reported_as_scanned():
    with pytest.raises(ScannedDocument):
        extract_text(image_only_pdf(), "scan.pdf")


@pytest.mark.parametrize(
    "data,name",
    [
        (b"plain text pretending to be a pdf", "cv.pdf"),
        (b"", "cv.pdf"),
        (b"%PDF-1.7 rest", "cv.doc"),
        (text_pdf([PAGE_1]), "cv.txt"),
    ],
)
def test_wrong_type_is_rejected(data, name):
    with pytest.raises(UnsupportedFileType):
        extract_text(data, name)


def test_password_protected_pdf_is_unreadable():
    with pytest.raises(UnreadableFile):
        extract_text(encrypted_pdf(PAGE_1), "locked.pdf")


def test_corrupt_pdf_is_unreadable():
    with pytest.raises(UnreadableFile):
        extract_text(b"%PDF-1.7\nthis is not a real pdf body", "broken.pdf")


def test_normalise_text_fixes_ligatures_and_nul():
    assert normalise_text("ﬁle\x00 name") == "file name"
