import os

os.environ["JWT_SECRET"] = "test-secret-" + "x" * 40
os.environ["DATABASE_URL"] = "sqlite://"
# backend/.env holds a real Gemini key; tests must never call Gemini, so blank it here.
os.environ["GEMINI_API_KEY"] = ""
os.environ["GEMINI_MODEL"] = ""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from app.db import Base, get_db, make_engine
from app.main import app


@pytest.fixture
def db_session():
    engine = make_engine("sqlite://")
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine)()
    yield session
    session.close()
    engine.dispose()


@pytest.fixture
def client(db_session):
    app.dependency_overrides[get_db] = lambda: db_session
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture
def make_user(client):
    def _make(email="siti@example.com", password="secret123", name="Siti"):
        registered = client.post("/auth/register", json={"name": name, "email": email, "password": password})
        assert registered.status_code == 201, registered.text
        token = client.post("/auth/login", data={"username": email, "password": password}).json()["access_token"]
        return {"id": registered.json()["id"], "headers": {"Authorization": f"Bearer {token}"}}

    return _make
