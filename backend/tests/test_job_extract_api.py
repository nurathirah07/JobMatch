import json
from datetime import date

import pytest

import app.routers.jobs as jobs_router
from app.main import app
from app.models import JobDescription
from app.services.job_extract import get_gemini
from app.services.job_page import FetchedPage, PageRefused, PageUnreadable, get_page_fetcher

POST = "Junior Backend Developer\nKedai Data Sdn Bhd, Kuala Lumpur\nWe use Python and FastAPI."
FIELDS = {
    "title": "Junior Backend Developer",
    "company": "Kedai Data Sdn Bhd",
    "location": "Kuala Lumpur",
    "url": "",
    "description": "We use Python and FastAPI.",
}
POSTING_PAGE = (
    '<html><head><script type="application/ld+json">'
    + json.dumps({"@type": "JobPosting", "title": "QA Engineer", "hiringOrganization": {"name": "Ujian Pintar"}, "description": "Test apps."})
    + "</script></head><body>QA Engineer</body></html>"
)
PLAIN_PAGE = "<html><body><nav>Menu</nav><main><h1>Data Analyst</h1><p>SQL and Python.</p></main></body></html>"


class FakeGemini:
    def __init__(self, reply=json.dumps(FIELDS), error: Exception | None = None):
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
    app.dependency_overrides[get_gemini] = lambda: fake
    return fake


@pytest.fixture
def pages():
    served: dict[str, object] = {}

    def fetch(url: str) -> FetchedPage:
        result = served[url]
        if isinstance(result, Exception):
            raise result
        return FetchedPage(url=url, html=result)

    app.dependency_overrides[get_page_fetcher] = lambda: fetch
    return served


def extract(client, user, **body):
    return client.post("/jobs/extract", json=body, headers=user["headers"])


def test_pasted_post_is_filled_in_by_gemini_and_nothing_is_saved(client, make_user, db_session, gemini):
    user = make_user()
    response = extract(client, user, text=POST)
    assert response.status_code == 200, response.text
    assert response.json() == {**FIELDS, "source": "ai"}
    assert POST in gemini.prompts[0]
    assert db_session.query(JobDescription).count() == 0


def test_a_detail_the_post_does_not_give_comes_back_empty(client, make_user, gemini):
    gemini.reply = json.dumps({"title": "Junior Backend Developer", "company": None, "description": "Python."})
    response = extract(client, make_user(), text=POST)
    assert response.status_code == 200, response.text
    assert response.json()["company"] == ""
    assert response.json()["location"] == ""


def test_link_with_job_posting_data_needs_no_gemini_call(client, make_user, gemini, pages):
    pages["https://careers.example.com/qa"] = POSTING_PAGE
    response = extract(client, make_user(), url="https://careers.example.com/qa")
    assert response.status_code == 200, response.text
    assert response.json() == {
        "title": "QA Engineer",
        "company": "Ujian Pintar",
        "location": "",
        "url": "https://careers.example.com/qa",
        "description": "Test apps.",
        "source": "page",
    }
    assert gemini.prompts == []


def test_link_without_job_posting_data_sends_the_page_text_to_gemini(client, make_user, gemini, pages):
    pages["https://jobs.example.com/data"] = PLAIN_PAGE
    response = extract(client, make_user(), url="https://jobs.example.com/data")
    assert response.status_code == 200, response.text
    assert response.json()["source"] == "ai"
    assert response.json()["url"] == "https://jobs.example.com/data"
    assert "Data Analyst\nSQL and Python." in gemini.prompts[0]
    assert "Menu" not in gemini.prompts[0]


def test_private_link_is_refused(client, make_user, gemini, pages):
    pages["http://10.0.0.5/"] = PageRefused()
    response = extract(client, make_user(), url="http://10.0.0.5/")
    assert response.status_code == 422
    assert response.json()["detail"] == "That link points to a private address. Use the job post's public link."


def test_unreadable_page_says_to_paste_instead(client, make_user, gemini, pages):
    pages["https://www.linkedin.com/jobs/view/1"] = PageUnreadable()
    response = extract(client, make_user(), url="https://www.linkedin.com/jobs/view/1")
    assert response.status_code == 422
    assert response.json()["detail"] == (
        "Could not read that page. Some sites, such as LinkedIn and JobStreet, block this. "
        "Copy the job post and paste it instead."
    )


@pytest.mark.parametrize("reply, error", [(None, TimeoutError("15 s")), ("not json", None), (json.dumps(["a"]), None)])
def test_gemini_failure_is_a_friendly_502(client, make_user, gemini, reply, error):
    gemini.reply, gemini.error = reply, error
    response = extract(client, make_user(), text=POST)
    assert response.status_code == 502
    assert response.json()["detail"] == "Could not fill in the details just now. Type them in, or try again in a minute."


def test_without_a_gemini_key_the_server_says_so(client, make_user):
    # conftest blanks GEMINI_API_KEY, so the real get_gemini returns None here.
    response = extract(client, make_user(), text=POST)
    assert response.status_code == 503
    assert response.json()["detail"] == "Filling in the details is not set up on this server. Type them in instead."


@pytest.mark.parametrize(
    "body, message",
    [
        ({}, "Paste the job post or its link."),
        ({"text": "   "}, "Paste the job post or its link."),
        ({"text": POST, "url": "https://a.example"}, "Paste the job post or its link."),
        ({"text": "x" * 50_001}, "Paste at most 50,000 characters."),
        ({"url": "careers.example.com/jobs"}, "Enter a link that starts with http:// or https://."),
    ],
)
def test_bad_input_is_a_422_with_a_message(client, make_user, gemini, body, message):
    response = extract(client, make_user(), **body)
    assert response.status_code == 422
    assert message in json.dumps(response.json())
    assert gemini.prompts == []


def test_a_long_description_is_cut_to_what_a_job_can_hold(client, make_user, gemini):
    gemini.reply = json.dumps({**FIELDS, "description": "y" * 25_000})
    response = extract(client, make_user(), text=POST)
    assert response.status_code == 200
    assert len(response.json()["description"]) == 20_000


def test_thirty_calls_a_day_then_429_until_tomorrow(client, make_user, gemini, monkeypatch):
    user = make_user()
    monkeypatch.setattr(jobs_router, "today", lambda: date(2027, 1, 11))
    for _ in range(30):
        assert extract(client, user, text=POST).status_code == 200
    blocked = extract(client, user, text=POST)
    assert blocked.status_code == 429
    assert blocked.json()["detail"] == "You have filled in 30 jobs today. Type the details in, or try again tomorrow."
    monkeypatch.setattr(jobs_router, "today", lambda: date(2027, 1, 12))
    assert extract(client, user, text=POST).status_code == 200


def test_the_daily_cap_is_per_user(client, make_user, gemini, monkeypatch):
    monkeypatch.setattr(jobs_router, "today", lambda: date(2027, 1, 11))
    first = make_user()
    for _ in range(30):
        extract(client, first, text=POST)
    other = make_user(email="aina@example.com")
    assert extract(client, other, text=POST).status_code == 200


def test_extract_needs_a_login(client):
    assert client.post("/jobs/extract", json={"text": POST}).status_code == 401


def test_two_calls_that_read_the_same_count_both_count(tmp_path, monkeypatch):  # Final review, Important 3
    from sqlalchemy import select
    from sqlalchemy.orm import sessionmaker

    from app.db import Base, make_engine
    from app.models import ExtractUsage, User

    engine = make_engine(f"sqlite:///{tmp_path / 'cap.db'}")
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine)
    day = date(2026, 12, 23)
    monkeypatch.setattr(jobs_router, "today", lambda: day)
    with Session() as setup:
        user = User(name="Siti", email="siti@example.com", password_hash="x")
        setup.add(user)
        setup.flush()
        setup.add(ExtractUsage(user_id=user.id, day=day, count=5))
        setup.commit()
        user_id = user.id
    first, second = Session(), Session()
    try:
        # Both requests have read today's count, 5, before either of them writes. Keep the rows:
        # a session holds loaded rows only while something refers to them.
        read = [session.scalar(select(ExtractUsage).where(ExtractUsage.user_id == user_id)) for session in (first, second)]
        assert [row.count for row in read] == [5, 5]
        jobs_router._count_extract(first, first.get(User, user_id))
        jobs_router._count_extract(second, second.get(User, user_id))
        with Session() as check:
            assert check.scalar(select(ExtractUsage.count).where(ExtractUsage.user_id == user_id)) == 7
    finally:
        first.close()
        second.close()
        engine.dispose()
