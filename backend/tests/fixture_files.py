"""Build small resume files in memory for tests. Only fictional people."""

from io import BytesIO

from docx import Document
from docx.oxml import parse_xml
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


def docx_blocks(blocks: list[str | list[list[str]]]) -> bytes:
    """Build a DOCX from blocks in order: a string is a paragraph, a list of rows is a table."""
    document = Document()
    for block in blocks:
        if isinstance(block, str):
            document.add_paragraph(block)
            continue
        table = document.add_table(rows=len(block), cols=len(block[0]))
        for row, values in zip(table.rows, block):
            for cell, value in zip(row.cells, values):
                cell.text = value
    buffer = BytesIO()
    document.save(buffer)
    return buffer.getvalue()


_TEXT_BOX_NAMESPACES = (
    'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
    'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" '
    'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" '
    'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
    'xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" '
    'xmlns:v="urn:schemas-microsoft-com:vml"'
)


def docx_with_text_box(paragraphs: list[str], box_lines: list[str]) -> bytes:
    """Build a DOCX whose box_lines sit in a text box, written the way Word writes one:
    the shape for new readers and a VML copy of the same text for old ones."""
    document = Document()
    for text in paragraphs:
        document.add_paragraph(text)
    box = "".join(f"<w:p><w:r><w:t>{line}</w:t></w:r></w:p>" for line in box_lines)
    run = parse_xml(
        f"<w:r {_TEXT_BOX_NAMESPACES}><mc:AlternateContent>"
        f'<mc:Choice Requires="wps"><w:drawing><wp:anchor><a:graphic><a:graphicData><wps:wsp>'
        f"<wps:txbx><w:txbxContent>{box}</w:txbxContent></wps:txbx>"
        f"</wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></mc:Choice>"
        f"<mc:Fallback><w:pict><v:shape><v:textbox><w:txbxContent>{box}</w:txbxContent>"
        f"</v:textbox></v:shape></w:pict></mc:Fallback>"
        f"</mc:AlternateContent></w:r>"
    )
    document.add_paragraph()._p.append(run)
    buffer = BytesIO()
    document.save(buffer)
    return buffer.getvalue()


def pdf_with_table(lines: list[str], rows: list[list[str]]) -> bytes:
    """A one-page PDF: the lines, then rows drawn as a ruled grid that pdfplumber reads as a table."""
    buffer = BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=A4)
    y = _TOP
    for line in lines:
        pdf.drawString(72, y, line)
        y -= _LINE
    cell_width, cell_height = 120, 20
    top = y - 20
    columns = len(rows[0])
    for index, values in enumerate(rows):
        for column, value in enumerate(values):
            pdf.drawString(76 + column * cell_width, top - (index + 1) * cell_height + 6, value)
    for index in range(len(rows) + 1):
        pdf.line(72, top - index * cell_height, 72 + columns * cell_width, top - index * cell_height)
    for column in range(columns + 1):
        x = 72 + column * cell_width
        pdf.line(x, top, x, top - len(rows) * cell_height)
    pdf.showPage()
    pdf.save()
    return buffer.getvalue()


def _png(size: tuple[int, int] = (40, 40)) -> BytesIO:
    image = BytesIO()
    Image.new("RGB", size, "navy").save(image, format="PNG")
    image.seek(0)
    return image


def pdf_with_image(lines: list[str]) -> bytes:
    """A one-page PDF: the lines, then one small picture."""
    from reportlab.lib.utils import ImageReader

    buffer = BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=A4)
    y = _TOP
    for line in lines:
        pdf.drawString(72, y, line)
        y -= _LINE
    pdf.drawImage(ImageReader(_png()), 72, y - 60, width=40, height=40)
    pdf.showPage()
    pdf.save()
    return buffer.getvalue()


def docx_with_picture(paragraphs: list[str]) -> bytes:
    document = Document()
    for text in paragraphs:
        document.add_paragraph(text)
    document.add_picture(_png())
    buffer = BytesIO()
    document.save(buffer)
    return buffer.getvalue()


def pdf_with_skill_bars(lines: list[str], bars: int = 6) -> bytes:
    """A one-page PDF: the lines, then two-tone skill bars (filled shapes, no text inside)."""
    buffer = BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=A4)
    y = _TOP
    for line in lines:
        pdf.drawString(72, y, line)
        y -= _LINE
    for index in range(bars):
        top = y - 20 - index * 18
        pdf.drawString(72, top, f"Skill {index + 1}")
        pdf.setFillGray(0.85)
        pdf.rect(160, top - 2, 200, 8, fill=1, stroke=0)
        pdf.setFillGray(0.2)
        pdf.rect(160, top - 2, 60 + index * 20, 8, fill=1, stroke=0)
        pdf.setFillGray(0)
    pdf.showPage()
    pdf.save()
    return buffer.getvalue()


def pdf_with_sidebar(lines: list[str]) -> bytes:
    """A one-page PDF laid out as a filled sidebar beside a filled main column."""
    buffer = BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=A4)
    pdf.setFillGray(0.9)
    pdf.rect(0, 0, 180, A4[1], fill=1, stroke=0)
    pdf.setFillGray(0.97)
    pdf.rect(180, 0, A4[0] - 180, A4[1], fill=1, stroke=0)
    pdf.setFillGray(0)
    y = _TOP
    for line in lines:
        pdf.drawString(200, y, line)
        y -= _LINE
    pdf.drawString(20, _TOP, "Contact")
    pdf.showPage()
    pdf.save()
    return buffer.getvalue()


def pdf_with_dense_grid(lines: list[str], size: int = 100) -> bytes:
    """A tiny one-page PDF with a size x size grid of lines: cheap to send, costly to scan for tables."""
    buffer = BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=A4)
    y = _TOP
    for line in lines:
        pdf.drawString(72, y, line)
        y -= _LINE
    step = 400 / size
    for index in range(size + 1):
        offset = index * step
        pdf.line(80 + offset, 100, 80 + offset, 500)
        pdf.line(80, 100 + offset, 480, 100 + offset)
    pdf.showPage()
    pdf.save()
    return buffer.getvalue()


def docx_with_floating_and_header_pictures(paragraphs: list[str]) -> bytes:
    """A DOCX whose photo floats (wp:anchor, as Word writes a moved picture) plus one picture in the header."""
    document = Document()
    for text in paragraphs:
        document.add_paragraph(text)
    run = document.add_paragraph().add_run()
    run.add_picture(_png())
    inline = run._r.xpath(".//wp:inline")[0]
    inline.tag = inline.tag.replace("inline", "anchor")
    document.sections[0].header.paragraphs[0].add_run().add_picture(_png())
    buffer = BytesIO()
    document.save(buffer)
    return buffer.getvalue()
