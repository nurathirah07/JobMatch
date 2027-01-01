from app.db import make_engine


def test_health_returns_ok(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_cors_allows_frontend_origin(client):
    response = client.options(
        "/health",
        headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "GET"},
    )
    assert response.headers["access-control-allow-origin"] == "http://localhost:3000"


def test_sqlite_enforces_foreign_keys():
    engine = make_engine("sqlite://")
    with engine.connect() as conn:
        assert conn.exec_driver_sql("PRAGMA foreign_keys").scalar() == 1


def test_cors_lets_the_frontend_read_the_download_name(client, make_user):
    # The Export button reads the file name from Content-Disposition; a cross-origin
    # fetch only sees that header when the server exposes it.
    user = make_user()
    response = client.get(
        "/applications/export", headers={**user["headers"], "Origin": "http://localhost:3000"}
    )
    assert response.status_code == 200
    exposed = [name.strip().lower() for name in response.headers["access-control-expose-headers"].split(",")]
    assert "content-disposition" in exposed
