import csv
import io
from datetime import date, datetime, timezone

import pytest
from sqlalchemy import inspect

import app.routers.applications as applications_router
from app.models import Application, JobDescription, Stage
from app.services.export import safe_cell
from tests.test_match_api import make_match
from tests.test_resumes_api import upload


def save(client, user, match_id):
    return client.post("/applications", json={"match_id": match_id}, headers=user["headers"])


def saved_match(client, user, job_text="Python, React, Kubernetes", title="Junior Developer", company="Acme"):
    """Upload a resume (once per user), create a job and a match, and return (resume, job, match)."""
    resumes = client.get("/resumes", headers=user["headers"]).json()
    resume = resumes[0] if resumes else upload(client, user).json()
    response = client.post(
        "/jobs", json={"title": title, "company": company, "text": job_text}, headers=user["headers"]
    )
    assert response.status_code == 201, response.text
    job = response.json()
    match = make_match(client, user, resume["id"], job["id"]).json()
    return resume, job, match


def test_save_match_creates_application(client, make_user):
    user = make_user()
    resume, job, match = saved_match(client, user)
    response = save(client, user, match["id"])
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["stage"] == "saved"
    assert body["responded"] is False
    assert body["date_applied"] is None
    assert body["follow_up_date"] is None
    assert body["contact_name"] is None
    assert body["notes"] is None
    assert body["job"] == {
        "id": job["id"],
        "title": "Junior Developer",
        "company": "Acme",
        "location": None,
        "url": None,
    }
    assert body["resume"] == {"id": resume["id"], "label": resume["label"]}
    assert body["match"] == {"id": match["id"], "total_score": match["total_score"]}
    assert body["updated_at"].endswith("Z") or body["updated_at"].endswith("+00:00")


def test_saving_the_same_job_again_returns_it(client, make_user):
    user = make_user()
    resume, job, match = saved_match(client, user)
    first = save(client, user, match["id"])
    assert first.status_code == 201
    again = save(client, user, match["id"])
    assert again.status_code == 200
    assert again.json()["id"] == first.json()["id"]

    second_match = make_match(client, user, resume["id"], job["id"]).json()
    other = save(client, user, second_match["id"])
    assert other.status_code == 200
    assert other.json()["id"] == first.json()["id"]

    listed = client.get("/applications", headers=user["headers"]).json()
    assert len(listed) == 1


def test_cannot_save_another_users_match(client, make_user):
    owner = make_user()
    _, _, match = saved_match(client, owner)
    intruder = make_user(email="amir@example.com", name="Amir")
    response = save(client, intruder, match["id"])
    assert response.status_code == 404
    assert response.json() == {"detail": "Match not found."}


def test_list_is_newest_first_and_only_mine(client, make_user):
    user = make_user()
    _, _, first_match = saved_match(client, user, title="First")
    _, _, second_match = saved_match(client, user, title="Second")
    first = save(client, user, first_match["id"]).json()
    second = save(client, user, second_match["id"]).json()

    listed = client.get("/applications", headers=user["headers"])
    assert listed.status_code == 200
    assert [item["id"] for item in listed.json()] == [second["id"], first["id"]]

    other = make_user(email="amir@example.com", name="Amir")
    assert client.get("/applications", headers=other["headers"]).json() == []


def test_get_and_delete(client, make_user):
    user = make_user()
    _, job, match = saved_match(client, user)
    application = save(client, user, match["id"]).json()
    url = f"/applications/{application['id']}"

    got = client.get(url, headers=user["headers"])
    assert got.status_code == 200
    assert got.json() == application

    deleted = client.delete(url, headers=user["headers"])
    assert deleted.status_code == 204
    missing = client.get(url, headers=user["headers"])
    assert missing.status_code == 404
    assert missing.json() == {"detail": "Application not found."}
    assert client.get(f"/jobs/{job['id']}", headers=user["headers"]).status_code == 200


def test_another_users_application_is_not_found(client, make_user):
    owner = make_user()
    _, _, match = saved_match(client, owner)
    application = save(client, owner, match["id"]).json()
    intruder = make_user(email="amir@example.com", name="Amir")
    url = f"/applications/{application['id']}"
    for response in (client.get(url, headers=intruder["headers"]), client.delete(url, headers=intruder["headers"])):
        assert response.status_code == 404
        assert response.json() == {"detail": "Application not found."}
    assert client.get(url, headers=owner["headers"]).status_code == 200


def test_deleting_the_resume_keeps_the_application(client, make_user):
    user = make_user()
    resume, job, match = saved_match(client, user)
    application = save(client, user, match["id"]).json()
    assert client.delete(f"/resumes/{resume['id']}", headers=user["headers"]).status_code == 204

    response = client.get(f"/applications/{application['id']}", headers=user["headers"])
    assert response.status_code == 200
    body = response.json()
    assert body["job"]["id"] == job["id"]
    assert body["resume"] is None
    assert body["match"] is None


def test_match_shows_its_application(client, make_user):
    user = make_user()
    _, _, match = saved_match(client, user)
    url = f"/match/{match['id']}"
    assert match["application_id"] is None
    assert client.get(url, headers=user["headers"]).json()["application_id"] is None

    application = save(client, user, match["id"]).json()
    assert client.get(url, headers=user["headers"]).json()["application_id"] == application["id"]


def test_unique_index_on_job(db_session):
    indexes = inspect(db_session.bind).get_indexes("applications")
    assert any(index["column_names"] == ["job_id"] and index["unique"] for index in indexes)


# --- PATCH /applications/{id} ---

from datetime import date, datetime, timezone

import app.clock as clock_module
import app.routers.applications as applications_router


def new_application(client, user, **kwargs):
    _, _, match = saved_match(client, user, **kwargs)
    return save(client, user, match["id"]).json()


def patch(client, user, application_id, body):
    return client.patch(f"/applications/{application_id}", json=body, headers=user["headers"])


def fixed_today(monkeypatch, day):
    monkeypatch.setattr(applications_router, "today", lambda: day)


def test_patch_changes_only_sent_fields(client, make_user):
    user = make_user()
    application = new_application(client, user)
    response = patch(client, user, application["id"], {"notes": "Asked about Docker"})
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["notes"] == "Asked about Docker"
    assert body["stage"] == "saved"
    assert body["contact_name"] is None
    assert body["date_applied"] is None


def test_moving_to_interview_or_offer_sets_responded(client, make_user):
    user = make_user()
    for stage in ("interview", "offer"):
        application = new_application(client, user, title=f"Job for {stage}")
        body = patch(client, user, application["id"], {"stage": stage}).json()
        assert body["stage"] == stage
        assert body["responded"] is True
    applied = new_application(client, user, title="Applied only")
    assert patch(client, user, applied["id"], {"stage": "applied"}).json()["responded"] is False


def test_responded_stays_true(client, make_user):
    user = make_user()
    application = new_application(client, user)
    for stage in ("interview", "rejected", "saved"):
        body = patch(client, user, application["id"], {"stage": stage}).json()
        assert body["stage"] == stage
        assert body["responded"] is True


def test_moving_to_applied_fills_todays_date(client, make_user, monkeypatch):
    fixed_today(monkeypatch, date(2027, 1, 11))
    user = make_user()
    application = new_application(client, user)
    body = patch(client, user, application["id"], {"stage": "applied"}).json()
    assert body["date_applied"] == "2027-01-11"


def test_moving_to_applied_keeps_a_date_already_set(client, make_user, monkeypatch):
    fixed_today(monkeypatch, date(2027, 1, 11))
    user = make_user()
    application = new_application(client, user)
    patch(client, user, application["id"], {"date_applied": "2027-01-05"})
    body = patch(client, user, application["id"], {"stage": "applied"}).json()
    assert body["date_applied"] == "2027-01-05"


def test_moving_to_applied_with_a_date_in_the_request_uses_it(client, make_user, monkeypatch):
    fixed_today(monkeypatch, date(2027, 1, 11))
    user = make_user()
    application = new_application(client, user)
    body = patch(client, user, application["id"], {"stage": "applied", "date_applied": "2027-01-08"}).json()
    assert body["date_applied"] == "2027-01-08"


def test_today_uses_malaysia_time(monkeypatch):
    class LateEvening(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(2027, 1, 10, 23, 30, tzinfo=timezone.utc).astimezone(tz)

    monkeypatch.setattr(clock_module, "datetime", LateEvening)
    assert clock_module.today() == date(2027, 1, 11)


def test_invalid_stage(client, make_user):
    user = make_user()
    application = new_application(client, user)
    for stage in ("hired", None):
        response = patch(client, user, application["id"], {"stage": stage})
        assert response.status_code == 422
        error = response.json()["detail"][0]
        assert error["loc"][-1] == "stage"
        assert error["msg"].endswith("Choose one of the five stages.")


def test_future_date_applied(client, make_user, monkeypatch):
    fixed_today(monkeypatch, date(2027, 1, 11))
    user = make_user()
    application = new_application(client, user)
    response = patch(client, user, application["id"], {"date_applied": "2027-01-12"})
    assert response.status_code == 422
    error = response.json()["detail"][0]
    assert error["loc"][-1] == "date_applied"
    assert error["msg"] == "The date applied cannot be in the future."
    assert patch(client, user, application["id"], {"date_applied": "2027-01-11"}).status_code == 200


def test_clearing_and_length_limits(client, make_user):
    user = make_user()
    application = new_application(client, user)
    url_id = application["id"]
    assert patch(client, user, url_id, {"contact_name": "Puan Faridah"}).json()["contact_name"] == "Puan Faridah"
    assert patch(client, user, url_id, {"contact_name": None}).json()["contact_name"] is None
    assert patch(client, user, url_id, {"notes": "   "}).json()["notes"] is None

    too_long_name = patch(client, user, url_id, {"contact_name": "x" * 201})
    assert too_long_name.status_code == 422
    assert too_long_name.json()["detail"][0]["msg"].endswith("Use at most 200 characters.")
    too_long_notes = patch(client, user, url_id, {"notes": "x" * 5001})
    assert too_long_notes.status_code == 422
    assert too_long_notes.json()["detail"][0]["msg"].endswith("Use at most 5000 characters.")
    assert patch(client, user, url_id, {"notes": "x" * 5000}).status_code == 200


def test_patch_another_users_application(client, make_user):
    owner = make_user()
    application = new_application(client, owner)
    intruder = make_user(email="amir@example.com", name="Amir")
    response = patch(client, intruder, application["id"], {"stage": "offer"})
    assert response.status_code == 404
    assert response.json() == {"detail": "Application not found."}


# --- M4 Task 3: follow-up dates (FR-17), the offer flag (U4) and list filters (FR-18) ---

from datetime import date, timedelta  # noqa: E402


def saved_application(client, user, company="Acme", title="Junior Developer"):
    _, _, match = saved_match(client, user, company=company, title=title)
    response = save(client, user, match["id"])
    assert response.status_code == 201, response.text
    return response.json()


def patch_app(client, user, application_id, **body):
    return client.patch(f"/applications/{application_id}", json=body, headers=user["headers"])


def listed(client, user, **params):
    response = client.get("/applications", params=params, headers=user["headers"])
    assert response.status_code == 200, response.text
    return [item["job"]["company"] for item in response.json()]


def test_set_and_clear_follow_up(client, make_user):
    user = make_user()
    app = saved_application(client, user)
    soon = (date.today() + timedelta(days=2)).isoformat()
    response = patch_app(client, user, app["id"], follow_up_date=soon)
    assert response.status_code == 200, response.text
    assert response.json()["follow_up_date"] == soon
    assert patch_app(client, user, app["id"], follow_up_date=None).json()["follow_up_date"] is None


def test_follow_up_in_the_past_is_refused(client, make_user, monkeypatch):
    day = date(2027, 1, 11)
    monkeypatch.setattr(applications_router, "today", lambda: day)
    user = make_user()
    app = saved_application(client, user)

    response = patch_app(client, user, app["id"], follow_up_date="2027-01-10")
    assert response.status_code == 422
    error = response.json()["detail"][0]
    assert error["loc"][-1] == "follow_up_date"
    assert error["msg"] == "The follow-up date cannot be in the past."

    assert patch_app(client, user, app["id"], follow_up_date="2027-01-11").status_code == 200


def test_offer_sets_offered_for_good(client, make_user, db_session):
    from app.models import Application

    user = make_user()
    app = saved_application(client, user)
    assert patch_app(client, user, app["id"], stage="offer").status_code == 200
    assert db_session.get(Application, app["id"]).offered is True
    assert patch_app(client, user, app["id"], stage="rejected").status_code == 200
    db_session.expire_all()
    assert db_session.get(Application, app["id"]).offered is True


def test_filter_by_stage_and_company(client, make_user):
    user = make_user()
    kedai = saved_application(client, user, company="Kedai Data")
    saved_application(client, user, company="Awan 100% Tech")
    assert patch_app(client, user, kedai["id"], stage="applied").status_code == 200

    assert listed(client, user, stage="applied") == ["Kedai Data"]
    assert listed(client, user, company="kedai") == ["Kedai Data"]
    assert listed(client, user, company="100%") == ["Awan 100% Tech"]
    assert listed(client, user, company="_") == []
    assert listed(client, user, stage="saved", company="awan") == ["Awan 100% Tech"]


def test_filter_by_date_range(client, make_user):
    user = make_user()
    early = saved_application(client, user, company="Early")
    late = saved_application(client, user, company="Late")
    saved_application(client, user, company="Not sent")
    assert patch_app(client, user, early["id"], stage="applied", date_applied="2026-12-01").status_code == 200
    assert patch_app(client, user, late["id"], stage="applied", date_applied="2026-12-20").status_code == 200

    assert listed(client, user, **{"from": "2026-12-01", "to": "2026-12-20"}) == ["Late", "Early"]
    assert listed(client, user, **{"from": "2026-12-02"}) == ["Late"]
    assert listed(client, user, to="2026-12-01") == ["Early"]


def test_bad_filters(client, make_user):
    user = make_user()
    response = client.get("/applications", params={"stage": "hired"}, headers=user["headers"])
    assert response.status_code == 422
    error = response.json()["detail"][0]
    assert (error["loc"][-1], error["msg"]) == ("stage", "Choose one of the five stages.")

    response = client.get("/applications", params={"from": "2026-12-20", "to": "2026-12-01"}, headers=user["headers"])
    assert response.status_code == 422
    error = response.json()["detail"][0]
    assert (error["loc"][-1], error["msg"]) == ("from", "The start date must be on or before the end date.")


# GET /applications/export (FR-21, M5 plan V7)

HEADER = [
    "Company", "Job title", "Location", "Link", "Stage", "Date applied", "Follow-up date",
    "Contact", "Notes", "Match score", "Resume", "Last updated",
]


def export(client, user):
    return client.get("/applications/export", headers=user["headers"])


def export_rows(client, user):
    response = export(client, user)
    assert response.status_code == 200, response.text
    return list(csv.reader(io.StringIO(response.content.decode("utf-8-sig"))))


def add_row(db, user_id, updated_at, **fields):
    job_fields = {key: fields.pop(key) for key in ("title", "company", "location", "url") if key in fields}
    job = JobDescription(
        user_id=user_id, title=job_fields.pop("title", "Analyst"), company=job_fields.pop("company", "Acme"),
        raw_text="SQL", **job_fields,
    )
    db.add(job)
    db.flush()
    application = Application(user_id=user_id, job_id=job.id, updated_at=updated_at, **fields)
    db.add(application)
    db.commit()
    return application


def test_export_is_a_csv_download(client, make_user, monkeypatch):
    monkeypatch.setattr(applications_router, "today", lambda: date(2027, 1, 11))
    response = export(client, make_user())
    assert response.status_code == 200, response.text
    assert response.headers["content-type"].startswith("text/csv")
    assert response.headers["content-disposition"] == 'attachment; filename="jobmatch-applications-2027-01-11.csv"'
    assert response.content.startswith(b"\xef\xbb\xbf")
    assert export_rows(client, make_user("aina@example.com")) == [HEADER]


def test_export_rows_newest_first_with_blank_score(client, make_user, db_session):
    user = make_user()
    saved_application(client, user, company="Kedai Data", title="Junior Developer")
    add_row(
        db_session, user["id"], datetime(2026, 12, 31, 17, 0, tzinfo=timezone.utc),  # 1 Jan 2027 in Kuala Lumpur
        company="Older Co", title="Analyst", location="Penang", url="https://jobs.example.com/1",
        stage=Stage.interview, date_applied=date(2026, 12, 20), follow_up_date=date(2027, 1, 20),
        contact_name="Encik Lim", notes="Second round",
    )
    header, newer, older = export_rows(client, user)
    assert header == HEADER
    assert newer[0] == "Kedai Data" and newer[4] == "Saved" and newer[9].isdigit() and newer[10]
    assert older == [
        "Older Co", "Analyst", "Penang", "https://jobs.example.com/1", "Interview", "2026-12-20", "2027-01-20",
        "Encik Lim", "Second round", "", "", "2027-01-01",
    ]


@pytest.mark.parametrize(
    "value", ['=HYPERLINK("http://x.example.com")', "+60 12-345 6789", "-5 days", "@SUM(A1)", "\tlead", "\rx"]
)
def test_formula_cells_get_a_quote(client, make_user, db_session, value):
    user = make_user()
    add_row(
        db_session, user["id"], datetime(2027, 1, 5, tzinfo=timezone.utc),
        company=value, title=value, contact_name=value, notes=value,
    )
    _, row = export_rows(client, user)
    assert [row[0], row[1], row[7], row[8]] == ["'" + value] * 4


def test_safe_cell_leaves_ordinary_text_alone():
    assert safe_cell("Acme Sdn Bhd") == "Acme Sdn Bhd"
    assert safe_cell("") == ""
    assert safe_cell("Lead = owner") == "Lead = owner"


def test_export_is_mine_only(client, make_user):
    mine, theirs = make_user(), make_user("other@example.com")
    saved_application(client, theirs, company="Their Co")
    saved_application(client, mine, company="My Co")
    rows = export_rows(client, mine)
    assert [row[0] for row in rows[1:]] == ["My Co"]


def test_export_is_not_taken_as_an_id(client, make_user):
    response = export(client, make_user())
    assert response.status_code == 200
    assert response.status_code != 422


def test_export_needs_login(client):
    assert client.get("/applications/export").status_code == 401
