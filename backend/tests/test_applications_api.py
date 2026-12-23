from sqlalchemy import inspect

from tests.test_match_api import make_match
from tests.test_resumes_api import upload


def save(client, user, match_id):
    return client.post("/applications", json={"match_id": match_id}, headers=user["headers"])


def saved_match(client, user, job_text="Python, React, Kubernetes", title="Junior Developer"):
    """Upload a resume (once per user), create a job and a match, and return (resume, job, match)."""
    resumes = client.get("/resumes", headers=user["headers"]).json()
    resume = resumes[0] if resumes else upload(client, user).json()
    response = client.post(
        "/jobs", json={"title": title, "company": "Acme", "text": job_text}, headers=user["headers"]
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
