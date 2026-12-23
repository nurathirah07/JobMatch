import pytest

from app.models import Application, JobDescription
from tests.fixture_files import image_only_pdf, text_pdf

CV_PAGE = [
    "EDUCATION",
    "Bachelor of Computer Science, Universiti Malaya, 2022 - 2026",
    "SKILLS",
    "Python, JavaScript, React, PostgreSQL, Docker, Git",
]


def upload(client, user, data=None, name="cv.pdf", label=None):
    data = text_pdf([CV_PAGE]) if data is None else data
    form = {"label": label} if label else {}
    return client.post(
        "/resumes", files={"file": (name, data, "application/octet-stream")}, data=form, headers=user["headers"]
    )


def test_upload_pdf_returns_sections(client, make_user):
    response = upload(client, make_user())
    assert response.status_code == 201
    body = response.json()
    assert body["label"] == "cv"
    assert body["file_name"] == "cv.pdf"
    assert set(body["sections"]) == {"education", "skills"}
    assert body["skills"] == ["Docker", "Git", "JavaScript", "PostgreSQL", "Python", "React"]
    assert body["is_default"] is True


def test_second_upload_is_not_default(client, make_user):
    user = make_user()
    upload(client, user)
    assert upload(client, user, label="v2").json()["is_default"] is False


def test_file_name_is_stored_without_path(client, make_user):
    body = upload(client, make_user(), name="C:\\Users\\siti\\My CV.PDF").json()
    assert body["file_name"] == "My CV.PDF"
    assert body["label"] == "My CV"


def test_file_over_5_mb_is_413(client, make_user):
    big = b"%PDF-1.7\n" + b"0" * (5 * 1024 * 1024)
    response = upload(client, make_user(), data=big)
    assert response.status_code == 413
    assert response.json()["detail"] == "The file is larger than 5 MB."


@pytest.mark.parametrize("data,name", [(b"hello", "cv.pdf"), (b"", "cv.pdf"), (b"%PDF-1.7", "cv.exe")])
def test_wrong_type_is_415(client, make_user, data, name):
    response = upload(client, make_user(), data=data, name=name)
    assert response.status_code == 415
    assert response.json()["detail"] == "Only PDF and DOCX files are accepted."


def test_scanned_pdf_is_422_and_not_stored(client, make_user):
    user = make_user()
    response = upload(client, user, data=image_only_pdf(), name="scan.pdf")
    assert response.status_code == 422
    assert "text-based PDF" in response.json()["detail"]
    assert client.get("/resumes", headers=user["headers"]).json() == []


def test_list_shows_only_own_resumes_newest_first(client, make_user):
    a = make_user("a@example.com")
    b = make_user("b@example.com")
    upload(client, a, label="first")
    upload(client, a, label="second")
    upload(client, b, label="not mine")
    labels = [r["label"] for r in client.get("/resumes", headers=a["headers"]).json()]
    assert labels == ["second", "first"]


def test_delete_own_resume(client, make_user):
    user = make_user()
    resume_id = upload(client, user).json()["id"]
    assert client.delete(f"/resumes/{resume_id}", headers=user["headers"]).status_code == 204
    assert client.get("/resumes", headers=user["headers"]).json() == []


def test_cannot_delete_other_users_resume(client, make_user):
    a = make_user("a@example.com")
    b = make_user("b@example.com")
    resume_id = upload(client, a).json()["id"]
    response = client.delete(f"/resumes/{resume_id}", headers=b["headers"])
    assert response.status_code == 404
    assert response.json()["detail"] == "Resume not found."
    assert len(client.get("/resumes", headers=a["headers"]).json()) == 1


def test_deleting_resume_unlinks_application(client, make_user, db_session):
    user = make_user()
    resume_id = upload(client, user).json()["id"]
    job = JobDescription(user_id=user["id"], title="Dev", company="Acme", raw_text="jd", skills=[])
    db_session.add(job)
    db_session.flush()
    application = Application(user_id=user["id"], job_id=job.id, resume_id=resume_id)
    db_session.add(application)
    db_session.commit()
    assert client.delete(f"/resumes/{resume_id}", headers=user["headers"]).status_code == 204
    db_session.refresh(application)
    assert application.resume_id is None


def test_resume_routes_need_token(client):
    files = {"file": ("cv.pdf", text_pdf([CV_PAGE]), "application/pdf")}
    assert client.get("/resumes").status_code == 401
    assert client.post("/resumes", files=files).status_code == 401
    assert client.delete("/resumes/1").status_code == 401


def test_timestamps_are_utc(client, make_user):
    body = upload(client, make_user()).json()
    assert body["uploaded_at"].endswith("Z")



def test_get_resume_returns_text_and_sections(client, make_user):
    user = make_user()
    resume_id = upload(client, user).json()["id"]
    response = client.get(f"/resumes/{resume_id}", headers=user["headers"])
    assert response.status_code == 200
    body = response.json()
    assert "Universiti Malaya" in body["raw_text"]
    assert set(body["sections"]) == {"education", "skills"}
    assert body["label"] == "cv"


def test_get_other_users_resume_is_404(client, make_user):
    owner = make_user()
    resume_id = upload(client, owner).json()["id"]
    other = make_user(email="aina@example.com", name="Aina")
    response = client.get(f"/resumes/{resume_id}", headers=other["headers"])
    assert response.status_code == 404
    assert response.json()["detail"] == "Resume not found."


def test_get_missing_resume_is_404(client, make_user):
    response = client.get("/resumes/999", headers=make_user()["headers"])
    assert response.status_code == 404
    assert response.json()["detail"] == "Resume not found."
