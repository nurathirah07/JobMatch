from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.testclient import TestClient

from app.config import Settings
from app.db import make_engine
from app.main import app

EXTENSION_ORIGIN = "chrome-extension://hlpoobgnlijoonjbgafeieliigggkcki"  # extension/src/config.js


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


def _app_with_cors_origins(cors_origins: str) -> TestClient:
    """A stand-in app with the real app's CORS options, allowing the origins the setting lists."""
    real = next(m for m in app.user_middleware if m.cls is CORSMiddleware)
    origins = Settings.model_construct(cors_origins=cors_origins).cors_origin_list
    stand_in = FastAPI()
    stand_in.add_middleware(CORSMiddleware, **{**real.kwargs, "allow_origins": origins})

    @stand_in.post("/auth/login")
    def login() -> dict[str, str]:
        return {}

    return TestClient(stand_in)


def test_cors_allows_the_extension_origin():
    # M7: the extension's popup calls the API from chrome-extension://<its fixed ID>.
    client = _app_with_cors_origins(f"http://localhost:3000, {EXTENSION_ORIGIN}")
    preflight = {"Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization, content-type"}

    allowed = client.options("/auth/login", headers={"Origin": EXTENSION_ORIGIN, **preflight})
    assert allowed.status_code == 200
    assert allowed.headers["access-control-allow-origin"] == EXTENSION_ORIGIN

    other = client.options("/auth/login", headers={"Origin": "chrome-extension://" + "a" * 32, **preflight})
    assert "access-control-allow-origin" not in other.headers
