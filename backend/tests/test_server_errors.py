from fastapi.testclient import TestClient

from app.db import get_db
from app.main import app, settings


def test_a_crash_answers_a_500_the_browser_can_read():
    # A crash used to reach the browser without the CORS header, so the page could not read it and
    # said "Cannot reach the server" (seen when Neon was a migration behind and a table was missing).
    def broken_db():
        raise RuntimeError("relation extract_usage does not exist")
        yield

    app.dependency_overrides[get_db] = broken_db
    origin = settings.cors_origin_list[0]
    try:
        with TestClient(app, raise_server_exceptions=False) as browser:
            reply = browser.post(
                "/auth/login",
                data={"username": "siti@example.com", "password": "secret123"},
                headers={"Origin": origin},
            )
    finally:
        app.dependency_overrides.clear()
    assert reply.status_code == 500
    assert reply.headers.get("access-control-allow-origin") == origin
    assert reply.json() == {"detail": "Something went wrong. Please try again."}
