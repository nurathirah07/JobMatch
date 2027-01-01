from collections import Counter
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import func, select

import scripts.seed_demo as seed_demo_module
from app.clock import today
from app.models import Application, JobDescription, MatchResult, Resume, Stage, User
from scripts.seed_demo import DemoReport, seed_demo

EMAIL = "demo@example.com"
PASSWORD = "demo-password-2027"


def demo_user(db):
    return db.scalar(select(User).where(User.email == EMAIL))


def test_seed_demo_builds_the_account(db_session):
    report = seed_demo(db_session, EMAIL, PASSWORD)
    assert report == DemoReport(resumes=2, jobs=9, matches=9, applications=9)

    user = demo_user(db_session)
    assert user.name == "Aina Rahman"
    assert user.target_role == "Junior Software Developer"
    assert user.key_skills == ["Python", "SQL", "React", "Git"]

    resume = db_session.scalar(select(Resume).where(Resume.user_id == user.id, Resume.is_default.is_(True)))
    assert resume.label == "Software Developer"
    assert resume.file_name == "aina-rahman-resume.pdf"
    assert resume.is_default is True
    assert set(resume.sections) == {"skills", "education", "experience", "projects"}
    assert 10 <= len(resume.skills) <= 14

    applications = list(db_session.scalars(select(Application).where(Application.user_id == user.id)))
    assert Counter(app.stage for app in applications) == {
        Stage.saved: 2,
        Stage.applied: 3,
        Stage.interview: 2,
        Stage.offer: 1,
        Stage.rejected: 1,
    }
    rejected = next(app for app in applications if app.stage == Stage.rejected)
    assert rejected.responded is True
    for app in applications:
        assert (app.date_applied is None) == (app.stage == Stage.saved)
        assert app.match_id is not None
    scores = [match.total_score for match in db_session.scalars(select(MatchResult).where(MatchResult.user_id == user.id))]
    assert max(scores) - min(scores) >= 30


def test_seed_demo_twice_resets_instead_of_adding(db_session):
    seed_demo(db_session, EMAIL, PASSWORD)
    report = seed_demo(db_session, EMAIL, PASSWORD)
    assert report == DemoReport(resumes=2, jobs=9, matches=9, applications=9)
    assert db_session.scalar(select(func.count()).select_from(User).where(User.email == EMAIL)) == 1
    user = demo_user(db_session)
    assert db_session.scalar(select(func.count()).select_from(JobDescription).where(JobDescription.user_id == user.id)) == 9


def test_seed_demo_leaves_other_users_alone(client, db_session, make_user):
    other = make_user(email="siti@example.com")
    job = client.post(
        "/jobs",
        json={"title": "Data Analyst", "company": "Acme", "text": "We use SQL and Python every day."},
        headers=other["headers"],
    )
    assert job.status_code == 201, job.text
    seed_demo(db_session, EMAIL, PASSWORD)
    seed_demo(db_session, EMAIL, PASSWORD)
    assert db_session.scalar(select(func.count()).select_from(JobDescription).where(JobDescription.user_id == other["id"])) == 1


def test_seed_demo_password_works(client, db_session):
    seed_demo(db_session, EMAIL, PASSWORD)
    response = client.post("/auth/login", data={"username": EMAIL, "password": PASSWORD})
    assert response.status_code == 200, response.text


@pytest.mark.parametrize("email, password", [("", PASSWORD), (EMAIL, ""), ("", "")])
def test_main_refuses_without_settings(monkeypatch, capsys, email, password):
    monkeypatch.setenv("DEMO_EMAIL", email)
    monkeypatch.setenv("DEMO_PASSWORD", password)
    seed_demo_module.get_settings.cache_clear()
    with pytest.raises(SystemExit) as exit_info:
        seed_demo_module.main()
    seed_demo_module.get_settings.cache_clear()
    assert exit_info.value.code == 1
    assert capsys.readouterr().out.strip() == "Set DEMO_EMAIL and DEMO_PASSWORD first."


def test_seed_demo_fills_every_dashboard_section(db_session):
    seed_demo(db_session, EMAIL, PASSWORD)
    user = demo_user(db_session)
    resumes = {r.label: r for r in db_session.scalars(select(Resume).where(Resume.user_id == user.id))}
    assert set(resumes) == {"Software Developer", "CV v2, projects first"}
    second = resumes["CV v2, projects first"]
    assert second.is_default is False
    assert second.raw_text.index("Projects") < second.raw_text.index("Skills")
    assert sorted(second.raw_text.split()) == sorted(resumes["Software Developer"].raw_text.split())

    applications = list(db_session.scalars(select(Application).where(Application.user_id == user.id)))
    used = [app for app in applications if app.resume_id == second.id]
    assert len(used) == 4
    for app in used:
        match = db_session.get(MatchResult, app.match_id)
        assert match.resume_id == second.id

    day = today()
    follow_ups = {app.follow_up_date: app.stage for app in applications if app.follow_up_date}
    assert set(follow_ups) == {day + timedelta(days=1), day + timedelta(days=3), day - timedelta(days=1)}
    assert set(follow_ups.values()) <= {Stage.applied, Stage.interview}

    twenty_days_ago = datetime.now(timezone.utc) - timedelta(days=20)
    def as_utc(moment):
        return moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc)
    assert any(
        app.stage == Stage.applied and abs(as_utc(app.updated_at) - twenty_days_ago) < timedelta(hours=1)
        for app in applications
    )
    offer = next(app for app in applications if app.stage == Stage.offer)
    assert offer.offered is True
    assert all(app.offered is False for app in applications if app.stage != Stage.offer)


def test_demo_dashboard_has_every_section(client, db_session):
    seed_demo(db_session, EMAIL, PASSWORD)
    token = client.post("/auth/login", data={"username": EMAIL, "password": PASSWORD}).json()["access_token"]
    stats = client.get("/stats", headers={"Authorization": f"Bearer {token}"})
    assert stats.status_code == 200, stats.text
    body = stats.json()
    assert body["follow_ups_due"] and body["overdue"] and body["stale"]
    assert len(body["by_resume"]) == 2
    assert body["offer_rate"] is not None and body["offer_rate"] > 0


def test_seed_demo_resumes_have_a_text_format_check(db_session):
    seed_demo(db_session, EMAIL, PASSWORD)
    resumes = list(db_session.scalars(select(Resume).where(Resume.user_id == demo_user(db_session).id)))
    assert len(resumes) == 2
    for resume in resumes:
        assert resume.ats is not None
        assert (resume.ats["file_type"], resume.ats["pages"], resume.ats["images"], resume.ats["tables"]) == (
            None,
            None,
            None,
            None,
        )
        assert resume.ats["missing_sections"] == []
