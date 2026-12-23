import time

from app.models import Resume
from tests.fixture_files import text_pdf
from tests.test_resumes_api import upload

WORDS = (
    "developed maintained tested deployed web services and dashboards using Python React Docker "
    "PostgreSQL for students and staff across the university with weekly releases"
).split()


def filler_lines(count: int) -> list[str]:
    return [" ".join(WORDS[(line * 12 + word) % len(WORDS)] for word in range(12)) for line in range(count)]


def make_job(client, user, text="Python, React, Kubernetes"):
    response = client.post(
        "/jobs", json={"title": "Junior Developer", "company": "Acme", "text": text}, headers=user["headers"]
    )
    assert response.status_code == 201, response.text
    return response.json()


def make_match(client, user, resume_id, job_id):
    return client.post("/match", json={"resume_id": resume_id, "job_id": job_id}, headers=user["headers"])


def test_match_scores_and_lists_skills(client, make_user):
    user = make_user()
    resume = upload(client, user).json()
    job = make_job(client, user)
    response = make_match(client, user, resume["id"], job["id"])
    assert response.status_code == 201
    body = response.json()
    assert body["matched"] == ["Python", "React"]
    assert body["missing"] == ["Kubernetes"]
    assert round(body["keyword_score"], 4) == 0.6667
    assert 0 <= body["total_score"] <= 100
    assert body["sections_found"] == ["skills", "education"]
    assert body["warning"] is None
    assert body["resume"] == {"id": resume["id"], "label": "cv"}
    assert body["job"]["title"] == "Junior Developer"
    assert body["job"]["company"] == "Acme"


def test_match_without_known_skills_warns(client, make_user):
    user = make_user()
    resume_id = upload(client, user).json()["id"]
    job_id = make_job(client, user, text="Friendly barista for a busy cafe.")["id"]
    body = make_match(client, user, resume_id, job_id).json()
    assert body["keyword_score"] is None
    assert body["matched"] == body["missing"] == []
    assert body["warning"]


def test_get_match_round_trips(client, make_user):
    user = make_user()
    created = make_match(client, user, upload(client, user).json()["id"], make_job(client, user)["id"]).json()
    response = client.get(f"/match/{created['id']}", headers=user["headers"])
    assert response.status_code == 200
    assert response.json() == created


def test_match_with_other_users_resume_is_404(client, make_user):
    owner = make_user()
    resume_id = upload(client, owner).json()["id"]
    other = make_user(email="aina@example.com", name="Aina")
    response = make_match(client, other, resume_id, make_job(client, other)["id"])
    assert response.status_code == 404
    assert response.json()["detail"] == "Resume not found."


def test_match_with_other_users_job_is_404(client, make_user):
    owner = make_user()
    job_id = make_job(client, owner)["id"]
    other = make_user(email="aina@example.com", name="Aina")
    response = make_match(client, other, upload(client, other).json()["id"], job_id)
    assert response.status_code == 404
    assert response.json()["detail"] == "Job not found."


def test_other_users_match_is_404(client, make_user):
    owner = make_user()
    match_id = make_match(client, owner, upload(client, owner).json()["id"], make_job(client, owner)["id"]).json()["id"]
    other = make_user(email="aina@example.com", name="Aina")
    response = client.get(f"/match/{match_id}", headers=other["headers"])
    assert response.status_code == 404
    assert response.json()["detail"] == "Match not found."


def test_deleting_resume_deletes_its_matches(client, make_user):
    user = make_user()
    resume_id = upload(client, user).json()["id"]
    match_id = make_match(client, user, resume_id, make_job(client, user)["id"]).json()["id"]
    assert client.delete(f"/resumes/{resume_id}", headers=user["headers"]).status_code == 204
    assert client.get(f"/match/{match_id}", headers=user["headers"]).status_code == 404


def test_match_routes_need_token(client):
    assert client.post("/match", json={"resume_id": 1, "job_id": 1}).status_code == 401
    assert client.get("/match/1").status_code == 401


def test_match_on_two_page_resume_is_under_3_seconds(client, make_user):
    user = make_user()
    page_one = ["SKILLS", "Python, React, Docker, PostgreSQL, Git", "EDUCATION",
                "BSc Computer Science, Universiti Malaya", "EXPERIENCE", *filler_lines(34)]
    page_two = ["PROJECTS", *filler_lines(37)]
    resume_id = upload(client, user, data=text_pdf([page_one, page_two])).json()["id"]
    job_id = make_job(client, user, text=" ".join(" ".join(filler_lines(34)).split()[:400]) + " Kubernetes")["id"]

    started = time.perf_counter()
    response = make_match(client, user, resume_id, job_id)
    elapsed = time.perf_counter() - started

    assert response.status_code == 201
    assert response.json()["sections_found"] == ["skills", "education", "experience", "projects"]
    assert elapsed < 3.0


def test_match_works_for_a_resume_stored_without_skills(client, make_user, db_session):
    # A resume uploaded before M2 has skills = []; matching extracts them again (plan R4).
    user = make_user()
    resume_id = upload(client, user).json()["id"]
    db_session.get(Resume, resume_id).skills = []
    db_session.commit()
    job_id = make_job(client, user)["id"]

    response = make_match(client, user, resume_id, job_id)

    assert response.status_code == 201
    assert "Python" in response.json()["matched"]
    assert "Kubernetes" in response.json()["missing"]
