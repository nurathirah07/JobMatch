from datetime import datetime, timedelta, timezone

import pytest

from app.security import create_access_token


def register(client, **changes):
    body = {"name": "Siti", "email": "siti@example.com", "password": "secret123"} | changes
    return client.post("/auth/register", json=body)


def test_register_returns_user_without_password(client):
    response = register(client)
    assert response.status_code == 201
    body = response.json()
    assert body["email"] == "siti@example.com"
    assert "password" not in body and "password_hash" not in body


def test_register_normalises_email_and_rejects_duplicates(client):
    assert register(client, email="  Siti@Example.COM ").json()["email"] == "siti@example.com"
    duplicate = register(client, email="SITI@example.com")
    assert duplicate.status_code == 409
    assert duplicate.json()["detail"] == "An account with this email already exists."


@pytest.mark.parametrize("password", ["short7!", "a" * 65, "é" * 40])
def test_register_rejects_bad_passwords(client, password):
    assert register(client, password=password).status_code == 422


def test_login_returns_bearer_token(client):
    register(client)
    response = client.post("/auth/login", data={"username": "SITI@example.com", "password": "secret123"})
    assert response.status_code == 200
    assert response.json()["token_type"] == "bearer"
    assert response.json()["access_token"]


@pytest.mark.parametrize(
    "username,password",
    [("siti@example.com", "wrong-pass"), ("nobody@example.com", "secret123")],
)
def test_login_failure_is_401_with_one_message(client, username, password):
    register(client)
    response = client.post("/auth/login", data={"username": username, "password": password})
    assert response.status_code == 401
    assert response.json()["detail"] == "Email or password is incorrect."


def test_me_requires_token(client):
    assert client.get("/me").status_code == 401


def test_me_returns_current_user(client, make_user):
    user = make_user()
    response = client.get("/me", headers=user["headers"])
    assert response.status_code == 200
    assert response.json()["id"] == user["id"]


def test_expired_token_gets_401(client, make_user):
    user = make_user()
    old = create_access_token(user["id"], now=datetime.now(timezone.utc) - timedelta(hours=25))
    response = client.get("/me", headers={"Authorization": f"Bearer {old}"})
    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


def test_token_for_missing_user_gets_401(client):
    response = client.get("/me", headers={"Authorization": f"Bearer {create_access_token(999)}"})
    assert response.status_code == 401


def test_login_with_overlong_password_is_401(client):
    register(client)
    response = client.post("/auth/login", data={"username": "siti@example.com", "password": "é" * 40})
    assert response.status_code == 401
