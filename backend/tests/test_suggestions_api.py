import json

import pytest
from sqlalchemy import select

from app.main import app
from app.models import AiUsage, MatchResult, Resume
from app.services.suggestions import get_suggest_ask
from tests.test_match_api import make_job, make_match
from tests.test_resumes_api import upload

FLASK = "Built a web app for students using Flask"
REPLY = [{"original": FLASK, "rewritten": f"{FLASK}, packaged with Docker", "added_keywords": ["Docker"]}]


class FakeGemini:
    def __init__(self, reply=json.dumps(REPLY), error: Exception | None = None):
        self.reply = reply
        self.error = error
        self.prompts: list[str] = []

    def __call__(self, prompt: str) -> str:
        self.prompts.append(prompt)
        if self.error:
            raise self.error
        return self.reply


@pytest.fixture
def gemini():
    fake = FakeGemini()
    app.dependency_overrides[get_suggest_ask] = lambda: fake
    return fake


def saved_match(client, user, db_session, experience=f"- {FLASK}", missing=("Docker", "PostgreSQL")):
    """A match whose resume has `experience` and whose missing skills are `missing`."""
    resume_id = upload(client, user).json()["id"]
    resume = db_session.get(Resume, resume_id)
    resume.sections = {**resume.sections, "experience": experience}
    job_id = make_job(client, user)["id"]
    match_id = make_match(client, user, resume_id, job_id).json()["id"]
    db_session.get(MatchResult, match_id).missing = list(missing)
    db_session.commit()
    return match_id


def ask_for(client, user, match_id, skills):
    return client.post(f"/match/{match_id}/suggestions", json={"skills": skills}, headers=user["headers"])


def uses(db_session, user):
    return db_session.scalar(select(AiUsage.count).where(AiUsage.user_id == user["id"], AiUsage.kind == "suggest"))


def test_suggestions_saved_on_the_match(client, make_user, db_session, gemini):
    user = make_user()
    match_id = saved_match(client, user, db_session)

    response = ask_for(client, user, match_id, ["docker"])

    assert response.status_code == 200, response.text
    assert response.json() == REPLY
    assert client.get(f"/match/{match_id}", headers=user["headers"]).json()["suggestions"] == REPLY
    prompt = gemini.prompts[0]
    assert "SKILLS THE USER HAS:\nDocker\n" in prompt
    assert f"- {FLASK}" in prompt
    assert "PostgreSQL" not in prompt
    assert "Siti" not in prompt
    assert "siti@example.com" not in prompt
    assert uses(db_session, user) == 1


def test_a_new_match_has_no_suggestions_yet(client, make_user, db_session):
    user = make_user()
    match_id = saved_match(client, user, db_session)

    assert client.get(f"/match/{match_id}", headers=user["headers"]).json()["suggestions"] is None


@pytest.mark.parametrize(
    "skills, message",
    [([], "Choose at least one missing skill you have."), (["Kubernetes"], "Choose only skills this match is missing.")],
)
def test_skills_checks(client, make_user, db_session, gemini, skills, message):
    user = make_user()
    match_id = saved_match(client, user, db_session)

    response = ask_for(client, user, match_id, skills)

    assert response.status_code == 422
    error = response.json()["detail"][0]
    assert error["loc"][-1] == "skills"
    assert error["msg"] == message
    assert gemini.prompts == []
    assert uses(db_session, user) is None


def test_no_bullets(client, make_user, db_session, gemini):
    user = make_user()
    match_id = saved_match(client, user, db_session, experience="")

    response = ask_for(client, user, match_id, ["Docker"])

    assert response.status_code == 422
    assert response.json()["detail"] == "Your resume has no experience or project bullets to rewrite."
    assert uses(db_session, user) is None


def test_not_set_up(client, make_user, db_session):
    # conftest blanks GEMINI_API_KEY, so the real dependency returns None here.
    user = make_user()
    match_id = saved_match(client, user, db_session)

    response = ask_for(client, user, match_id, ["Docker"])

    assert response.status_code == 503
    assert response.json()["detail"] == "Suggestions are not set up on this server."
    assert uses(db_session, user) is None


def test_gemini_fails(client, make_user, db_session, gemini):
    gemini.error = TimeoutError("25 s")
    user = make_user()
    match_id = saved_match(client, user, db_session)

    response = ask_for(client, user, match_id, ["Docker"])

    assert response.status_code == 502
    assert response.json()["detail"] == "Could not get suggestions just now. Try again in a minute."
    loaded = client.get(f"/match/{match_id}", headers=user["headers"])
    assert loaded.status_code == 200
    assert loaded.json()["suggestions"] is None
    assert uses(db_session, user) == 1


def test_daily_limit(client, make_user, db_session, gemini):
    user = make_user()
    match_id = saved_match(client, user, db_session)

    for _ in range(10):
        assert ask_for(client, user, match_id, ["Docker"]).status_code == 200
    response = ask_for(client, user, match_id, ["Docker"])

    assert response.status_code == 429
    assert response.json()["detail"] == "You have used today's 10 suggestion requests. Try again tomorrow."
    assert len(gemini.prompts) == 10


def test_another_users_match(client, make_user, db_session, gemini):
    owner = make_user()
    match_id = saved_match(client, owner, db_session)
    other = make_user(email="aiman@example.com", name="Aiman")

    response = ask_for(client, other, match_id, ["Docker"])

    assert response.status_code == 404
    assert response.json()["detail"] == "Match not found."
    assert gemini.prompts == []


def test_empty_answer_is_fine(client, make_user, db_session, gemini):
    gemini.reply = "[]"
    user = make_user()
    match_id = saved_match(client, user, db_session)

    response = ask_for(client, user, match_id, ["Docker"])

    assert response.status_code == 200
    assert response.json() == []
    assert client.get(f"/match/{match_id}", headers=user["headers"]).json()["suggestions"] == []


def test_suggestions_need_a_login(client):
    assert client.post("/match/1/suggestions", json={"skills": ["Docker"]}).status_code == 401
