from datetime import date

from sqlalchemy import select

from app.config import get_settings
from app.models import AiUsage, Base
from tests.test_applications_api import save, saved_match
from tests.test_resumes_api import upload


def put_me(client, user, **body):
    profile = {"name": "Siti", "target_role": None, "key_skills": []} | body
    return client.put("/me", json=profile, headers=user["headers"])


def field_error(response, field):
    return next(item["msg"] for item in response.json()["detail"] if item["loc"][-1] == field)


def test_update_profile(client, make_user):
    user = make_user()
    response = put_me(
        client, user, name=" Siti Aminah ", target_role=" Junior Data Analyst ", key_skills=[" SQL ", "Python", "sql", ""]
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["name"] == "Siti Aminah"
    assert body["target_role"] == "Junior Data Analyst"
    assert body["key_skills"] == ["SQL", "Python"]

    me = client.get("/me", headers=user["headers"]).json()
    assert (me["name"], me["target_role"], me["key_skills"]) == ("Siti Aminah", "Junior Data Analyst", ["SQL", "Python"])


def test_new_user_has_no_key_skills(client, make_user):
    user = make_user()
    assert client.get("/me", headers=user["headers"]).json()["key_skills"] == []


def test_profile_errors(client, make_user):
    user = make_user()
    response = put_me(client, user, name="")
    assert response.status_code == 422
    assert field_error(response, "name").endswith("Enter your name.")

    response = put_me(client, user, key_skills=[f"Skill {n}" for n in range(31)])
    assert response.status_code == 422
    assert field_error(response, "key_skills").endswith("List up to 30 skills.")

    response = put_me(client, user, key_skills=["x" * 51])
    assert response.status_code == 422
    assert field_error(response, "key_skills").endswith("Keep each skill under 50 characters.")


def test_delete_account_leaves_no_rows(client, make_user, db_session):
    # Review Focus 2: every row of the deleted user goes; the other user keeps theirs.
    user = make_user()
    other = make_user(email="aina@example.com")
    _, _, match = saved_match(client, user)
    assert save(client, user, match["id"]).status_code == 201
    other_resume = upload(client, other).json()
    db_session.add(AiUsage(user_id=user["id"], day=date(2027, 1, 11), kind="suggest", count=2))
    db_session.commit()

    response = client.delete("/me", headers=user["headers"])
    assert response.status_code == 204

    for table in Base.metadata.sorted_tables:
        if "user_id" in table.c:
            rows = db_session.execute(select(table).where(table.c.user_id == user["id"])).all()
            assert rows == [], table.name
    assert db_session.execute(select(Base.metadata.tables["users"]).where(
        Base.metadata.tables["users"].c.id == user["id"]
    )).all() == []
    assert client.get(f"/resumes/{other_resume['id']}", headers=other["headers"]).status_code == 200
    assert client.get("/me", headers=user["headers"]).status_code == 401


def test_demo_account_cannot_be_deleted(client, make_user, monkeypatch):
    user = make_user(email="demo@example.com")
    monkeypatch.setattr(get_settings(), "demo_email", "Demo@Example.com")

    response = client.delete("/me", headers=user["headers"])
    assert response.status_code == 403
    assert response.json() == {"detail": "The demo account cannot be deleted."}
    assert client.get("/me", headers=user["headers"]).status_code == 200
