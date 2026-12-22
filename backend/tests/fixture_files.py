"""Build small resume files in memory for tests. Only fictional people."""

from io import BytesIO

from docx import Document
from PIL import Image
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

_TOP = A4[1] - 60
_LINE = 14


def _draw_pages(pdf: canvas.Canvas, pages: list[list[str]]) -> None:
    for lines in pages:
        y = _TOP
        for line in lines:
            pdf.drawString(72, y, line)
            y -= _LINE
        pdf.showPage()


def text_pdf(pages: list[list[str]]) -> bytes:
    buffer = BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=A4)
    _draw_pages(pdf, pages)
    pdf.save()
    return buffer.getvalue()


def two_column_pdf(left: list[str], right: list[str]) -> bytes:
    buffer = BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=A4)
    pdf.setFont("Helvetica", 9)
    for x, lines in ((40, left), (310, right)):
        y = _TOP
        for line in lines:
            pdf.drawString(x, y, line)
            y -= _LINE
    pdf.showPage()
    pdf.save()
    return buffer.getvalue()


def image_only_pdf() -> bytes:
    buffer = BytesIO()
    Image.new("RGB", (600, 800), "white").save(buffer, format="PDF")
    return buffer.getvalue()


def encrypted_pdf(lines: list[str], password: str = "secret") -> bytes:
    buffer = BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=A4, encrypt=password)
    _draw_pages(pdf, [lines])
    pdf.save()
    return buffer.getvalue()


def docx_file(paragraphs: list[str], table_rows: list[list[str]] | None = None) -> bytes:
    document = Document()
    for text in paragraphs:
        document.add_paragraph(text)
    if table_rows:
        table = document.add_table(rows=len(table_rows), cols=len(table_rows[0]))
        for row, values in zip(table.rows, table_rows):
            for cell, value in zip(row.cells, values):
                cell.text = value
    buffer = BytesIO()
    document.save(buffer)
    return buffer.getvalue()
