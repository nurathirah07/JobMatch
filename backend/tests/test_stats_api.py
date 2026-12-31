from datetime import date, datetime, timedelta, timezone

import pytest

import app.routers.stats as stats_router
from app.models import Application, JobDescription, MatchResult, Resume, Stage

TODAY = date(2027, 1, 11)


@pytest.fixture(autouse=True)
def fixed_today(monkeypatch):
    monkeypatch.setattr(stats_router, "today", lambda: TODAY)


def add_resume(db, user_id, label="CV 2027"):
    resume = Resume(user_id=user_id, label=label, file_name=f"{label}.pdf", raw_text="text")
    db.add(resume)
    db.flush()
    return resume


def add_application(db, user_id, resume=None, stage=Stage.saved, score=None, **fields):
    job = JobDescription(user_id=user_id, title=f"Job {stage.value}", company="Acme", raw_text="Python")
    db.add(job)
    db.flush()
    match_id = None
    if score is not None:
        match = MatchResult(
            user_id=user_id, resume_id=resume.id, job_id=job.id, total_score=score, keyword_score=0.5,
            similarity_score=0.2, section_score=1.0,
        )
        db.add(match)
        db.flush()
        match_id = match.id
    application = Application(
        user_id=user_id, job_id=job.id, resume_id=resume.id if resume else None, match_id=match_id, stage=stage, **fields
    )
    db.add(application)
    db.flush()
    return application


def apply_set(db, user_id):
    """10 applications: 2 saved, 8 sent; 4 responded, 2 offered (one later rejected); scores 40, 60, 80."""
    cv = add_resume(db, user_id, "CV 2027")
    v2 = add_resume(db, user_id, "CV v2")
    sent = {"date_applied": TODAY - timedelta(days=5)}
    made = {
        "saved_a": add_application(db, user_id, cv, Stage.saved, score=40),
        "saved_b": add_application(db, user_id, cv, Stage.saved),
        "applied_a": add_application(db, user_id, cv, Stage.applied, score=60, follow_up_date=TODAY - timedelta(days=1), **sent),
        "applied_b": add_application(db, user_id, cv, Stage.applied, follow_up_date=TODAY, **sent),
        "applied_stale": add_application(
            db, user_id, v2, Stage.applied, updated_at=datetime.now(timezone.utc) - timedelta(days=40), **sent
        ),
        "applied_c": add_application(db, user_id, v2, Stage.applied, follow_up_date=TODAY + timedelta(days=4), **sent),
        "interview": add_application(
            db, user_id, cv, Stage.interview, score=80, responded=True, follow_up_date=TODAY + timedelta(days=3), **sent
        ),
        "offer": add_application(db, user_id, v2, Stage.offer, responded=True, offered=True, **sent),
        "rejected_after_offer": add_application(
            db, user_id, cv, Stage.rejected, responded=True, offered=True, follow_up_date=TODAY + timedelta(days=1), **sent
        ),
        "rejected_after_interview": add_application(db, user_id, v2, Stage.rejected, responded=True, **sent),
    }
    db.commit()
    return made


def stats(client, user):
    response = client.get("/stats", headers=user["headers"])
    assert response.status_code == 200, response.text
    return response.json()


def ids(items):
    return [item["id"] for item in items]


def test_stats_counts_and_rates(client, make_user, db_session):
    user = make_user()
    apply_set(db_session, user["id"])
    body = stats(client, user)
    assert body["total"] == 10
    assert body["by_stage"] == {"saved": 2, "applied": 4, "interview": 1, "offer": 1, "rejected": 2}
    assert body["response_rate"] == 0.5
    assert body["offer_rate"] == 0.25
    assert body["interview_to_offer"] == 0.5
    assert body["average_score"] == 60


def test_attention_lists(client, make_user, db_session):
    user = make_user()
    made = apply_set(db_session, user["id"])
    body = stats(client, user)
    assert ids(body["follow_ups_due"]) == [made["applied_b"].id, made["interview"].id]
    assert ids(body["overdue"]) == [made["applied_a"].id]
    assert ids(body["stale"]) == [made["applied_stale"].id]
    # The rejected one with a follow-up tomorrow is in none of the lists.
    every = ids(body["follow_ups_due"]) + ids(body["overdue"]) + ids(body["stale"])
    assert made["rejected_after_offer"].id not in every
    assert body["follow_ups_due"][0]["job"]["title"] == "Job applied"


def test_today_is_malaysian(client, make_user, db_session):
    # Review Focus 3: the lists count Kuala Lumpur days, from app.clock.today(), not UTC days.
    user = make_user()
    due = add_application(db_session, user["id"], stage=Stage.applied, follow_up_date=TODAY)
    # 17:00 UTC on 27 Dec is 01:00 on 28 Dec in Kuala Lumpur: exactly 14 days before TODAY, so not stale yet.
    edge = add_application(
        db_session, user["id"], stage=Stage.interview, updated_at=datetime(2026, 12, 27, 17, 0, tzinfo=timezone.utc)
    )
    db_session.commit()
    body = stats(client, user)
    assert ids(body["follow_ups_due"]) == [due.id]
    assert body["overdue"] == []
    assert edge.id not in ids(body["stale"])


def test_by_resume(client, make_user, db_session):
    user = make_user()
    apply_set(db_session, user["id"])
    rows = stats(client, user)["by_resume"]
    # Sent applications only: CV 2027 has 4 (2 responded), CV v2 has 4 (2 responded); equal counts sort by label.
    assert [(row["label"], row["applications"], row["responses"]) for row in rows] == [
        ("CV 2027", 4, 2),
        ("CV v2", 4, 2),
    ]


def test_by_resume_orders_by_applications(client, make_user, db_session):
    user = make_user()
    a = add_resume(db_session, user["id"], "A first")
    b = add_resume(db_session, user["id"], "B second")
    add_application(db_session, user["id"], a, Stage.applied)
    for _ in range(2):
        add_application(db_session, user["id"], b, Stage.applied)
    db_session.commit()
    rows = stats(client, user)["by_resume"]
    assert [(row["resume_id"], row["applications"]) for row in rows] == [(b.id, 2), (a.id, 1)]


def test_empty_stats(client, make_user):
    user = make_user()
    body = stats(client, user)
    assert body["total"] == 0
    assert set(body["by_stage"]) == {"saved", "applied", "interview", "offer", "rejected"}
    assert (body["response_rate"], body["offer_rate"], body["interview_to_offer"], body["average_score"]) == (
        None, None, None, None,
    )
    assert (body["follow_ups_due"], body["overdue"], body["stale"], body["by_resume"]) == ([], [], [], [])


def test_stats_are_mine_only(client, make_user, db_session):
    user = make_user()
    other = make_user(email="aina@example.com")
    apply_set(db_session, other["id"])
    assert stats(client, user)["total"] == 0
