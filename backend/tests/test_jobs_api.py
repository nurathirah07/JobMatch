import pytest

VALID = {"title": "Junior Developer", "company": "Acme Sdn Bhd", "text": "We need Python, Docker and PostgreSQL."}


def create_job(client, user, **changes):
    return client.post("/jobs", json={**VALID, **changes}, headers=user["headers"])


def field_errors(response) -> dict[str, str]:
    return {item["loc"][-1]: item["msg"].removeprefix("Value error, ") for item in response.json()["detail"]}


def test_create_job_extracts_skills(client, make_user):
    response = create_job(client, make_user(), location="  ", url="")
    assert response.status_code == 201
    body = response.json()
    assert body["skills"] == ["Docker", "PostgreSQL", "Python"]
    assert body["raw_text"] == VALID["text"]
    assert body["location"] is None
    assert body["url"] is None
    assert body["created_at"].endswith("Z")


@pytest.mark.parametrize(
    "field,value,message",
    [
        ("title", "  ", "Enter the job title."),
        ("company", "", "Enter the company name."),
        ("url", "www.acme.com/jobs", "Enter a link that starts with http:// or https://."),
        ("text", " ", "Paste the job description."),
        ("text", "x" * 20001, "The job description is too long. Paste at most 20,000 characters."),
    ],
)
def test_job_field_errors(client, make_user, field, value, message):
    response = create_job(client, make_user(), **{field: value})
    assert response.status_code == 422
    assert field_errors(response)[field] == message


def test_get_job_round_trips(client, make_user):
    user = make_user()
    job_id = create_job(client, user, url="https://acme.example/jobs/1").json()["id"]
    response = client.get(f"/jobs/{job_id}", headers=user["headers"])
    assert response.status_code == 200
    assert response.json()["url"] == "https://acme.example/jobs/1"


def test_other_users_job_is_404(client, make_user):
    job_id = create_job(client, make_user()).json()["id"]
    other = make_user(email="aina@example.com", name="Aina")
    response = client.get(f"/jobs/{job_id}", headers=other["headers"])
    assert response.status_code == 404
    assert response.json()["detail"] == "Job not found."


def test_missing_job_is_404(client, make_user):
    response = client.get("/jobs/999", headers=make_user()["headers"])
    assert response.status_code == 404
    assert response.json()["detail"] == "Job not found."


def test_job_routes_need_token(client):
    assert client.post("/jobs", json=VALID).status_code == 401
    assert client.get("/jobs/1").status_code == 401
