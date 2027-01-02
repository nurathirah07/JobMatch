import time

import pytest

from app.models import Resume
from app.services import ats
from app.services.ats import check_resume, check_text
from app.services.extract import extract_text
from app.services.sections import detect_sections
from tests.fixture_files import (
    docx_file,
    docx_with_floating_and_header_pictures,
    docx_with_picture,
    pdf_with_dense_grid,
    pdf_with_image,
    pdf_with_sidebar,
    pdf_with_skill_bars,
    pdf_with_table,
    text_pdf,
)
from tests.test_resumes_api import upload

CV = [
    "EDUCATION",
    "Bachelor of Computer Science, Universiti Malaya, 2022 - 2026",
    "SKILLS",
    "Python, JavaScript, React, PostgreSQL, Docker, Git",
]
ALL_SECTIONS = {key: "something" for key in ("skills", "education", "experience", "projects")}


def report_for(data: bytes, name: str) -> dict:
    text = extract_text(data, name)
    return check_resume(data, name.rsplit(".", 1)[1], text, detect_sections(text))


def test_text_pdf_has_no_images_or_tables():
    report = report_for(text_pdf([CV]), "cv.pdf")
    assert (report["file_type"], report["pages"], report["images"], report["tables"]) == ("pdf", 1, 0, 0)


def test_three_page_pdf_counts_pages():
    assert report_for(text_pdf([CV, CV, CV]), "cv.pdf")["pages"] == 3


def test_pdf_image_and_table_are_counted():
    assert report_for(pdf_with_image(CV), "cv.pdf")["images"] == 1
    table = pdf_with_table(CV, [["Year", "Award"], ["2025", "Dean's list"]])
    assert report_for(table, "cv.pdf")["tables"] == 1


def test_docx_tables_pictures_and_no_page_count():
    with_table = report_for(docx_file(CV, table_rows=[["Year", "Award"], ["2025", "Dean's list"]]), "cv.docx")
    assert (with_table["file_type"], with_table["tables"], with_table["pages"]) == ("docx", 1, None)
    assert report_for(docx_with_picture(CV), "cv.docx")["images"] == 1


def test_missing_sections_in_order():
    report = check_text("text", {"skills": "Python", "education": "BSc"})
    assert report["missing_sections"] == ["experience", "projects"]


def test_check_text_leaves_file_facts_empty():
    report = check_text("text", ALL_SECTIONS)
    assert (report["file_type"], report["pages"], report["images"], report["tables"]) == (None, None, None, None)
    assert report["missing_sections"] == []


@pytest.mark.parametrize(
    "text, field",
    [
        ("CGPA: 3.62", "has_cgpa"),
        ("GPA 3.5/4.00", "has_cgpa"),
        ("MUET Band 4", "has_muet"),
        ("SPM (2019): 8A", "has_spm_stpm"),
        ("STPM", "has_spm_stpm"),
        ("Sijil Pelajaran Malaysia", "has_spm_stpm"),
    ],
)
def test_malaysian_details_found(text, field):
    report = check_text(f"EDUCATION\n{text}", ALL_SECTIONS)
    assert report[field] is True
    assert [key for key in ("has_cgpa", "has_muet", "has_spm_stpm") if report[key]] == [field]


def test_cgpa_needs_a_number_up_to_4():
    assert check_text("CGPA club president", ALL_SECTIONS)["has_cgpa"] is False
    assert check_text("GPA 4.5", ALL_SECTIONS)["has_cgpa"] is False


@pytest.mark.parametrize(
    "text, kind",
    [
        ("Race: Malay", "race"),
        ("Bangsa: Cina", "race"),
        ("Religion: Islam", "religion"),
        ("Agama - Islam", "religion"),
        ("Age: 23", "age"),
        ("Date of birth: 1 May 2003", "age"),
        ("IC No: 030501-14-5678", "ic_number"),
        ("030501145678", "ic_number"),
    ],
)
def test_personal_details_found(text, kind):
    assert check_text(f"Siti binti Ahmad\n{text}", ALL_SECTIONS)["personal"] == [kind]


def test_personal_details_keep_their_order():
    text = "Age: 23\nReligion: Islam\nRace: Malay\nNRIC 030501-14-5678"
    assert check_text(text, ALL_SECTIONS)["personal"] == ["ic_number", "race", "religion", "age"]


def test_languages_line_and_order_numbers_are_not_personal():
    text = "Languages: Malay, English, Chinese\nShipped order 202612345678 on time\nWon the Hackathon Race - 1st place"
    assert check_text(text, ALL_SECTIONS)["personal"] == []


def test_upload_stores_the_report(client, make_user):
    user = make_user()
    created = upload(client, user, data=pdf_with_table(CV, [["Year", "Award"], ["2025", "Dean's list"]]))
    assert created.status_code == 201, created.text
    report = client.get(f"/resumes/{created.json()['id']}", headers=user["headers"]).json()["ats"]
    assert report["file_type"] == "pdf"
    assert (report["pages"], report["images"], report["tables"]) == (1, 0, 1)
    assert report["missing_sections"] == ["experience", "projects"]


def test_upload_still_works_when_the_file_scan_fails(client, make_user, monkeypatch):
    def broken(data):
        raise ValueError("odd PDF")

    monkeypatch.setattr(ats, "_pdf_facts", broken)
    user = make_user()
    created = upload(client, user)
    assert created.status_code == 201, created.text
    report = client.get(f"/resumes/{created.json()['id']}", headers=user["headers"]).json()["ats"]
    assert (report["file_type"], report["pages"], report["images"], report["tables"]) == (None, None, None, None)


def test_list_does_not_return_the_report(client, make_user):
    user = make_user()
    upload(client, user)
    items = client.get("/resumes", headers=user["headers"]).json()
    assert items and all("ats" not in item for item in items)


def test_old_resume_has_no_report(client, make_user, db_session):
    user = make_user()
    resume = Resume(user_id=user["id"], label="Old", file_name="old.pdf", raw_text="text", sections={}, skills=[])
    db_session.add(resume)
    db_session.commit()
    body = client.get(f"/resumes/{resume.id}", headers=user["headers"]).json()
    assert body["ats"] is None


# Final review fixes (M5 ledger "Final: fixed ...")


def test_hyphenated_words_are_not_personal_labels():
    text = "- Race-condition fixes in Go\n- Age-based ranking for search\n- Real-time, age-friendly UI"
    assert check_text(text, ALL_SECTIONS)["personal"] == []


def test_spaced_dashes_and_colons_still_mark_labels():
    assert check_text("Agama - Islam\nRace \u2014 Malay\nAge : 23", ALL_SECTIONS)["personal"] == ["race", "religion", "age"]


def test_docx_floating_and_header_pictures_are_counted():
    assert report_for(docx_with_floating_and_header_pictures(CV), "cv.docx")["images"] == 2


def test_docx_text_box_copy_is_not_a_second_picture():
    assert report_for(docx_with_picture(CV), "cv.docx")["images"] == 1


def test_skill_bars_and_sidebars_are_not_tables():
    assert report_for(pdf_with_skill_bars(CV), "cv.pdf")["tables"] == 0
    assert report_for(pdf_with_sidebar(CV), "cv.pdf")["tables"] == 0


def test_a_dense_grid_is_not_scanned_for_tables():
    started = time.perf_counter()
    report = report_for(pdf_with_dense_grid(CV), "cv.pdf")
    assert time.perf_counter() - started < 3
    assert report["tables"] is None
    assert (report["file_type"], report["pages"], report["images"]) == ("pdf", 1, 0)
