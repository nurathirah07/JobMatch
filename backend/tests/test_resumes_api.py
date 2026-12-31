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


# --- M4 Task 2: rename resume versions and choose the default (FR-06) ---


def patch_resume(client, user, resume_id, **body):
    return client.patch(f"/resumes/{resume_id}", json=body, headers=user["headers"])


def defaults(client, user):
    return [r["id"] for r in client.get("/resumes", headers=user["headers"]).json() if r["is_default"]]


def test_rename_resume(client, make_user):
    user = make_user()
    resume = upload(client, user).json()
    response = patch_resume(client, user, resume["id"], label="  CV for data roles ")
    assert response.status_code == 200, response.text
    assert response.json()["label"] == "CV for data roles"

    response = patch_resume(client, user, resume["id"], label="   ")
    assert response.status_code == 422
    error = response.json()["detail"][0]
    assert error["loc"][-1] == "label"
    assert error["msg"].endswith("Enter a name for this resume.")


def test_set_default_moves_it(client, make_user):
    user = make_user()
    first = upload(client, user).json()
    second = upload(client, user).json()
    assert defaults(client, user) == [first["id"]]

    response = patch_resume(client, user, second["id"], is_default=True)
    assert response.status_code == 200, response.text
    assert response.json()["is_default"] is True
    assert defaults(client, user) == [second["id"]]

    assert patch_resume(client, user, second["id"], is_default=True).status_code == 200
    assert defaults(client, user) == [second["id"]]


def test_is_default_false_is_refused(client, make_user):
    user = make_user()
    resume = upload(client, user).json()
    response = patch_resume(client, user, resume["id"], is_default=False)
    assert response.status_code == 422
    error = response.json()["detail"][0]
    assert error["loc"][-1] == "is_default"
    assert error["msg"].endswith("To change the default, set another resume as default.")


def test_cannot_change_another_users_resume(client, make_user):
    # Review Focus 4: another user's resume is not found, and their default stays.
    user = make_user()
    other = make_user(email="aina@example.com")
    theirs = upload(client, other).json()
    upload(client, other)
    for body in ({"label": "Mine now"}, {"is_default": True}):
        response = patch_resume(client, user, theirs["id"], **body)
        assert response.status_code == 404
        assert response.json() == {"detail": "Resume not found."}
    assert defaults(client, other) == [theirs["id"]]
    assert client.get(f"/resumes/{theirs['id']}", headers=other["headers"]).json()["label"] != "Mine now"


def test_deleting_the_default_promotes_the_newest(client, make_user):
    user = make_user()
    first = upload(client, user).json()
    second = upload(client, user).json()
    third = upload(client, user).json()
    assert defaults(client, user) == [first["id"]]

    assert client.delete(f"/resumes/{first['id']}", headers=user["headers"]).status_code == 204
    assert defaults(client, user) == [third["id"]]
    assert second["id"] not in defaults(client, user)

    # Deleting a resume that is not the default changes nothing.
    assert client.delete(f"/resumes/{second['id']}", headers=user["headers"]).status_code == 204
    assert defaults(client, user) == [third["id"]]


def test_one_default_index(client, make_user, db_session):
    from sqlalchemy.exc import IntegrityError

    from app.models import Resume

    user = make_user()
    upload(client, user)
    db_session.add(Resume(user_id=user["id"], label="Second", file_name="b.pdf", raw_text="x", is_default=True))
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()
