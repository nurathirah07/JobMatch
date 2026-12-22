# M1: Foundation, Auth, Resume Parsing — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A user can register, log in, upload a PDF or DOCX resume, see which of the four sections were found, delete the resume and log out. Scanned PDFs get a clear message instead of being stored.

**Architecture:** FastAPI app in `backend/app` with SQLAlchemy 2 models, Alembic migrations, bcrypt + PyJWT auth, and two pure services (`extract`, `sections`) that the resume router calls. Next.js App Router app in `frontend/src` with a small fetch wrapper, an auth context, and three pages. Every backend query filters by the current user.

**Tech Stack:** Python 3.12, FastAPI, Pydantic v2 + email-validator, pydantic-settings, SQLAlchemy 2, Alembic, pdfplumber, python-docx, PyJWT, bcrypt, pytest, reportlab (test fixtures only). Next.js (TypeScript, Tailwind), Jest + Testing Library.

**Spec:** [docs/requirements.md](../../requirements.md). Roadmap: [2026-12-22-jobmatch-roadmap.md](2026-12-22-jobmatch-roadmap.md) (decisions D1–D9, gaps G1–G11).

## Global Constraints

- Python 3.12 through the `py -3.12` launcher. This PC has Python 3.14 as the default `python`; do not use it for the venv.
- Passwords are hashed with bcrypt; tokens expire after 24 hours (NFR-02). JWT algorithm HS256; `sub` is the user id as a string (PyJWT 2.10+ rejects a non-string `sub`).
- Passwords: 8–64 characters and at most 72 bytes in UTF-8.
- Every API query filters by the logged-in user (NFR-03). Another user's item returns 404 with the same body as a missing item.
- Uploads accept only PDF and DOCX under 5 MB (NFR-04): extension `.pdf` or `.docx` (any case) and matching first bytes (`%PDF-` or `PK\x03\x04`); at most 5 × 1024 × 1024 bytes.
- A scanned or image-only PDF shows a clear message asking for a text-based file (NFR-07). Threshold: fewer than 50 non-whitespace characters per page on average.
- Section keys are exactly `skills`, `education`, `experience`, `projects`.
- Error bodies are `{"detail": "<one sentence>"}`. Write status codes as integers (`413`, `415`, `422`), because Starlette has renamed some of its status constants.
- Every user-facing message quoted in this plan is exact copy.
- Layout works from 360 px phone width to desktop; every form shows clear error messages (NFR-06).
- Before writing Next.js code, read the matching page in `frontend/node_modules/next/dist/docs/`; the installed Next.js version may differ from what you remember.
- The frontend calls only `NEXT_PUBLIC_API_URL` (default `http://localhost:8000`). The token lives in `localStorage` under the key `jobmatch_token` (roadmap D4).

Not in M1: skill extraction (M2; `resumes.skills` stays `[]`), `PATCH /resumes/{id}` and `PUT`/`DELETE /me` (M4), the ATS check (M5; `resumes.ats` stays null), the Landing page and the "Waking the server…" notice (M3).

## Review Focus

1. **Empty (0-byte) upload.** Expect 415 "Only PDF and DOCX files are accepted.", not a 500. Tests: Task 5, Task 7.
2. **Email with capitals or spaces.** " Siti@Example.COM " registers as `siti@example.com`; logging in with any capitalisation works; a duplicate that differs only by case gets 409. Tests: Task 4.
3. **File name with a Windows path or an uppercase extension.** `CV.PDF` is accepted; `C:\Users\siti\My CV.pdf` is stored as `My CV.pdf`. Tests: Task 5, Task 7.
4. **DOCX templates that put the content in tables.** Table cell text is extracted. Test: Task 5.
5. **PDF ligatures and NUL characters** ("ﬁ" from some PDF exporters). Text is NFKC-normalised, so M2 skill matching sees "fi". Test: Task 5.

The roadmap's Review Focus items 3, 4 and 5 are owned by Task 5 (two-column PDF), Tasks 2 and 7 (delete with links), and Task 4 (72-byte password).

---

### Task 1: Backend skeleton

**Files:**
- Create: `.gitignore`, `backend/pyproject.toml`, `backend/requirements-dev.txt`, `backend/.env.example`, `backend/app/__init__.py`, `backend/app/config.py`, `backend/app/db.py`, `backend/app/main.py`
- Test: `backend/tests/__init__.py`, `backend/tests/conftest.py`, `backend/tests/test_health.py`

**Interfaces:**
- Produces: `app.config.Settings` with `database_url: str = "sqlite:///./jobmatch.db"`, `jwt_secret: str` (required), `jwt_expire_hours: int = 24`, `gemini_api_key: str = ""`, `gemini_model: str = ""`, `cors_origins: str = "http://localhost:3000"` (comma-separated), `max_upload_mb: int = 5`, property `cors_origin_list -> list[str]`; `get_settings() -> Settings` (cached, reads `.env`).
- Produces: `app.db.Base` (DeclarativeBase whose metadata uses the naming convention below), `make_engine(url: str) -> Engine`, `engine`, `SessionLocal`, `get_db() -> Iterator[Session]`.
- Produces: `app.main.app` with CORS for `cors_origin_list` and `GET /health -> {"status": "ok"}`.
- Produces: pytest fixtures `db_session` (in-memory SQLite, tables created) and `client` (`TestClient` with `get_db` overridden).

- [ ] **Step 1: Set up the environment**

```powershell
winget install --id Python.Python.3.12 -e
cd C:\Website\JobMatch
git init
mkdir backend; cd backend
py -3.12 -m venv .venv
.venv\Scripts\Activate.ps1
python --version   # expect Python 3.12.x
pip install fastapi "uvicorn[standard]" pydantic-settings email-validator sqlalchemy alembic "psycopg[binary]" python-multipart pdfplumber python-docx spacy scikit-learn pyjwt bcrypt google-genai pytest httpx
python -m spacy download en_core_web_sm
pip freeze > requirements.txt
alembic init alembic
```

`requirements-dev.txt` contains two lines: `-r requirements.txt` and `reportlab`. Run `pip install -r requirements-dev.txt`.

`backend/pyproject.toml`:

```toml
[tool.pytest.ini_options]
pythonpath = ["."]
testpaths = ["tests"]
```

`.gitignore` (repo root): `.venv/`, `__pycache__/`, `.env`, `.env.local`, `*.db`, `node_modules/`, `.next/`, `backend/data/eval/`. Copy the keys of roadmap §3.4 into `backend/.env.example` with empty values, and into `backend/.env` with a generated `JWT_SECRET`.

- [ ] **Step 2: Write the failing tests**

`backend/tests/conftest.py`:

```python
import os

os.environ["JWT_SECRET"] = "test-secret-" + "x" * 40
os.environ["DATABASE_URL"] = "sqlite://"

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
```

`backend/tests/test_health.py`:

```python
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
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `pytest tests/test_health.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'app.db'`.

- [ ] **Step 4: Implement `config.py`, `db.py` and `main.py`**

`make_engine` for any `sqlite` URL: `connect_args={"check_same_thread": False}`, a `connect` event listener that runs `PRAGMA foreign_keys=ON` (SQLite ignores `ON DELETE` rules without it), and `StaticPool` when the URL is `sqlite://` (in-memory). Other URLs: plain `create_engine(url, pool_pre_ping=True)`.

`Base` metadata naming convention (Alembic needs named constraints):

```python
{
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}
```

`main.py`: `CORSMiddleware` with `allow_origins=settings.cors_origin_list`, `allow_methods=["*"]`, `allow_headers=["*"]`, no credentials (the token travels in a header, not a cookie).

- [ ] **Step 5: Run the tests to verify they pass**

Run: `pytest tests/test_health.py -v`
Expected: 3 passed.

- [ ] **Step 6: Commit**

```powershell
git add .gitignore backend
git commit -m "feat(backend): app skeleton with config, db and health check"
```

---

### Task 2: Data model and first migration

**Files:**
- Create: `backend/app/models.py`, `backend/alembic/versions/<generated>_initial_tables.py`
- Modify: `backend/alembic/env.py`, `backend/alembic.ini`
- Test: `backend/tests/test_models.py`

**Interfaces:**
- Consumes: `app.db.Base`, `app.db.make_engine`, `app.config.get_settings`.
- Produces: `app.models.Stage(str, enum.Enum)` with members `saved`, `applied`, `interview`, `offer`, `rejected` (name equals value). Models below; `id` is an integer primary key on every table; every foreign key column has `index=True`; timestamps are `DateTime(timezone=True)` with a Python default of `datetime.now(timezone.utc)`.
  - `User` (`users`): `name: str(100)`, `email: str(255)` unique, `password_hash: str(255)`, `target_role: str(100) | None`, `created_at`.
  - `Resume` (`resumes`): `user_id` → users CASCADE, `label: str(100)`, `file_name: str(255)`, `raw_text: Text`, `sections: JSON` (dict), `skills: JSON` (list), `ats: JSON | None` (G11), `is_default: bool = False`, `uploaded_at`.
  - `JobDescription` (`job_descriptions`): `user_id` → users CASCADE, `title: str(200)`, `company: str(200)`, `location: str(200) | None`, `url: str(500) | None`, `raw_text: Text`, `skills: JSON` (list), `created_at`.
  - `MatchResult` (`match_results`): `user_id` → users CASCADE (G1), `resume_id` → resumes CASCADE, `job_id` → job_descriptions CASCADE, `total_score: int`, `keyword_score: float | None` (None when the JD has no known skill, G5), `similarity_score: float`, `section_score: float`, `matched: JSON`, `missing: JSON`, `suggestions: JSON | None`, `created_at`.
  - `Application` (`applications`): `user_id` → users CASCADE, `job_id` → job_descriptions CASCADE, `resume_id` → resumes SET NULL (nullable), `match_id` → match_results SET NULL (nullable), `stage: Stage = Stage.saved`, `responded: bool = False` (G3), `date_applied: Date | None`, `follow_up_date: Date | None`, `contact_name: str(200) | None`, `notes: Text | None`, `updated_at` (also set on update).
  - `Skill` (`skills`): `name: str(100)` unique, `aliases: JSON` (list), `category: str(50)`.
- No ORM `relationship()`s in M1: the database does the cascades (G6).

- [ ] **Step 1: Write the failing tests**

`backend/tests/test_models.py`:

```python
import pytest
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError, StatementError

from app.models import Application, JobDescription, MatchResult, Resume, Stage, User


def seed(db):
    user = User(name="Siti", email="siti@example.com", password_hash="x")
    db.add(user)
    db.flush()
    resume = Resume(user_id=user.id, label="CV", file_name="cv.pdf", raw_text="t", sections={}, skills=[])
    job = JobDescription(user_id=user.id, title="Dev", company="Acme", raw_text="jd", skills=[])
    db.add_all([resume, job])
    db.flush()
    match = MatchResult(
        user_id=user.id, resume_id=resume.id, job_id=job.id, total_score=70,
        keyword_score=0.8, similarity_score=0.3, section_score=1.0, matched=[], missing=[],
    )
    db.add(match)
    db.flush()
    application = Application(user_id=user.id, job_id=job.id, resume_id=resume.id, match_id=match.id)
    db.add(application)
    db.commit()
    return user, resume, job, match, application


def count(db, model):
    return db.scalar(select(func.count()).select_from(model))


def test_application_defaults(db_session):
    *_, application = seed(db_session)
    assert application.stage == Stage.saved
    assert application.responded is False
    assert db_session.execute(text("SELECT stage FROM applications")).scalar() == "saved"


def test_deleting_resume_deletes_matches_and_unlinks_applications(db_session):
    _, resume, _, _, application = seed(db_session)
    db_session.delete(resume)
    db_session.commit()
    db_session.expire_all()
    assert count(db_session, MatchResult) == 0
    assert application.resume_id is None
    assert application.match_id is None
    assert application.job_id is not None


def test_deleting_user_deletes_all_their_rows(db_session):
    user, *_ = seed(db_session)
    db_session.delete(user)
    db_session.commit()
    for model in (Resume, JobDescription, MatchResult, Application):
        assert count(db_session, model) == 0


def test_email_is_unique(db_session):
    seed(db_session)
    db_session.add(User(name="Other", email="siti@example.com", password_hash="y"))
    with pytest.raises(IntegrityError):
        db_session.commit()


def test_stage_rejects_unknown_value(db_session):
    *_, application = seed(db_session)
    application.stage = "hired"
    with pytest.raises(StatementError):
        db_session.commit()
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pytest tests/test_models.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'app.models'`.

- [ ] **Step 3: Implement `app/models.py`**

`stage` column: `Enum(Stage, name="stage", native_enum=False, create_constraint=True, length=20)`, so SQLite and Postgres both store the lowercase text and reject other values. Foreign keys use `ForeignKey("users.id", ondelete="CASCADE")` and so on, as listed in Interfaces.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pytest tests/test_models.py -v`
Expected: 5 passed.

- [ ] **Step 5: Wire Alembic and generate the migration**

In `alembic/env.py`: import `get_settings`, `Base` and `app.models`; call `config.set_main_option("sqlalchemy.url", get_settings().database_url)`; set `target_metadata = Base.metadata`; pass `render_as_batch=True` to both `context.configure` calls (SQLite needs it for later `ALTER TABLE`s). Clear the `sqlalchemy.url` line in `alembic.ini`.

```powershell
alembic revision --autogenerate -m "initial tables"
alembic upgrade head
alembic check
```

Expected: the upgrade creates `jobmatch.db`; `alembic check` prints `No new upgrade operations detected.` Open the generated file and confirm each `ForeignKeyConstraint` has its `ondelete`.

- [ ] **Step 6: Commit**

```powershell
git add backend/app/models.py backend/alembic backend/alembic.ini backend/tests/test_models.py
git commit -m "feat(backend): data model with delete rules and first migration"
```

---

### Task 3: Password and token helpers

**Files:**
- Create: `backend/app/security.py`
- Test: `backend/tests/test_security.py`

**Interfaces:**
- Consumes: `get_settings().jwt_secret`, `.jwt_expire_hours`.
- Produces: `hash_password(password: str) -> str`, `verify_password(password: str, password_hash: str) -> bool`, `create_access_token(user_id: int, now: datetime | None = None) -> str`, `decode_access_token(token: str) -> int` (raises `jwt.InvalidTokenError` or its subclass `jwt.ExpiredSignatureError`).

- [ ] **Step 1: Write the failing tests**

`backend/tests/test_security.py`:

```python
from datetime import datetime, timedelta, timezone

import jwt
import pytest

from app.security import create_access_token, decode_access_token, hash_password, verify_password


def test_hash_is_bcrypt_and_verifies():
    hashed = hash_password("secret123")
    assert hashed.startswith("$2b$")
    assert verify_password("secret123", hashed)
    assert not verify_password("secret124", hashed)


def test_token_round_trip():
    assert decode_access_token(create_access_token(42)) == 42


def test_token_expires_after_24_hours():
    now = datetime.now(timezone.utc)
    payload = jwt.decode(create_access_token(42, now=now), options={"verify_signature": False})
    assert payload["sub"] == "42"
    assert payload["exp"] == int((now + timedelta(hours=24)).timestamp())


def test_expired_token_is_rejected():
    token = create_access_token(42, now=datetime.now(timezone.utc) - timedelta(hours=25))
    with pytest.raises(jwt.ExpiredSignatureError):
        decode_access_token(token)


def test_tampered_token_is_rejected():
    with pytest.raises(jwt.InvalidTokenError):
        decode_access_token(create_access_token(42) + "x")
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pytest tests/test_security.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'app.security'`.

- [ ] **Step 3: Implement the four functions in `app/security.py`**

`bcrypt.hashpw(password.encode(), bcrypt.gensalt())`, stored as text. Token payload `{"sub": str(user_id), "exp": now + timedelta(hours=jwt_expire_hours)}`, HS256.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pytest tests/test_security.py -v`
Expected: 5 passed.

- [ ] **Step 5: Commit**

```powershell
git add backend/app/security.py backend/tests/test_security.py
git commit -m "feat(backend): bcrypt hashing and 24-hour JWT helpers"
```

---

### Task 4: Auth endpoints and current user

`GET /me` moves into M1 from M4: the frontend needs it to check a stored token and show the user's name.

**Files:**
- Create: `backend/app/schemas.py`, `backend/app/deps.py`, `backend/app/routers/__init__.py`, `backend/app/routers/auth.py`, `backend/app/routers/me.py`
- Modify: `backend/app/main.py` (include routers), `backend/tests/conftest.py` (add `make_user`)
- Test: `backend/tests/test_auth.py`

**Interfaces:**
- Consumes: Task 3 helpers; `User`; `get_db`.
- Produces: schemas `RegisterIn(name: str 1–100 chars, email: EmailStr, password: str 8–64 chars and ≤ 72 UTF-8 bytes)`, `UserOut(id: int, name: str, email: str, target_role: str | None, created_at: datetime)`, `TokenOut(access_token: str, token_type: Literal["bearer"])`. `RegisterIn.email` has a `mode="before"` validator that strips and lowercases.
- Produces: `app.deps.oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth/login")`, `get_current_user(token, db) -> User`. Invalid, expired, or unknown-user tokens raise 401 `"Your session has expired. Please log in again."` with header `WWW-Authenticate: Bearer`.
- Produces: `POST /auth/register` → 201 `UserOut`; `POST /auth/login` (form fields `username`, `password`) → 200 `TokenOut`; `GET /me` → 200 `UserOut`.
- Produces: fixture `make_user(email="siti@example.com", password="secret123", name="Siti") -> {"id": int, "headers": {"Authorization": "Bearer …"}}`.

- [ ] **Step 1: Add the `make_user` fixture to `conftest.py`**

```python
@pytest.fixture
def make_user(client):
    def _make(email="siti@example.com", password="secret123", name="Siti"):
        registered = client.post("/auth/register", json={"name": name, "email": email, "password": password})
        assert registered.status_code == 201, registered.text
        token = client.post("/auth/login", data={"username": email, "password": password}).json()["access_token"]
        return {"id": registered.json()["id"], "headers": {"Authorization": f"Bearer {token}"}}

    return _make
```

- [ ] **Step 2: Write the failing tests**

`backend/tests/test_auth.py`:

```python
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
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `pytest tests/test_auth.py -v`
Expected: FAIL; register returns 404 (no route yet).

- [ ] **Step 4: Implement schemas, `deps.py` and the two routers**

The 72-byte rule is a `field_validator` on `password` that raises `ValueError("Password is too long. Use fewer special characters.")`. Login lowercases and strips `username` before the lookup. When the email is unknown, still run `verify_password` against a fixed dummy hash, so both failures take the same time.

- [ ] **Step 5: Run all backend tests**

Run: `pytest -v`
Expected: all passed (Tasks 1–4).

- [ ] **Step 6: Commit**

```powershell
git add backend
git commit -m "feat(backend): register, login and current-user endpoints"
```

---

### Task 5: Text extraction

**Files:**
- Create: `backend/app/services/__init__.py`, `backend/app/services/extract.py`
- Test: `backend/tests/fixture_files.py`, `backend/tests/test_extract.py`

**Interfaces:**
- Produces: `ExtractionError(Exception)` with class attribute `message: str`, and three subclasses with exact messages:
  - `UnsupportedFileType`: "Only PDF and DOCX files are accepted."
  - `ScannedDocument`: "We could not find readable text in this file. If it is a scanned image, upload a text-based PDF or a DOCX file."
  - `UnreadableFile`: "This file could not be opened. If it is password-protected, remove the password and upload it again."
- Produces: `normalise_text(text: str) -> str`, `extract_text(data: bytes, filename: str) -> str`.
- Produces (tests only): `fixture_files.text_pdf(pages: list[list[str]]) -> bytes`, `two_column_pdf(left: list[str], right: list[str]) -> bytes`, `image_only_pdf() -> bytes`, `encrypted_pdf(lines: list[str], password: str = "secret") -> bytes`, `docx_file(paragraphs: list[str], table_rows: list[list[str]] | None = None) -> bytes`.

- [ ] **Step 1: Write the fixture builders in `tests/fixture_files.py`**

reportlab `canvas.Canvas(BytesIO(), pagesize=A4)`, one `drawString` per line 14 pt apart, `showPage()` per page. `two_column_pdf` uses 9 pt Helvetica with the left column at x=40 and the right at x=310. `encrypted_pdf` passes `encrypt=password` to `Canvas`. `image_only_pdf` saves a white 600×800 Pillow `Image` with format `"PDF"`. `docx_file` uses python-docx. All return the bytes. Only fictional people.

- [ ] **Step 2: Write the failing tests**

`backend/tests/test_extract.py`:

```python
import pytest

from app.services.extract import (
    ScannedDocument, UnreadableFile, UnsupportedFileType, extract_text, normalise_text,
)
from tests.fixture_files import docx_file, encrypted_pdf, image_only_pdf, text_pdf, two_column_pdf

PAGE_1 = [
    "EDUCATION",
    "Bachelor of Computer Science, Universiti Malaya, 2022 - 2026",
    "SKILLS",
    "Python, JavaScript, React, PostgreSQL, Docker, Git",
]
PAGE_2 = [
    "PROJECTS",
    "JobMatch: resume matcher built with FastAPI, spaCy and Next.js",
    "Campus Market: React Native marketplace used by 300 students",
]
LEFT = ["EDUCATION", "BSc Computer Science", "Universiti Malaya", "SKILLS", "Python, PostgreSQL, Docker"]
RIGHT = ["PROJECTS", "JobMatch with FastAPI", "Campus Market app", "EXPERIENCE", "Intern, Acme Sdn Bhd"]


def test_pdf_text_from_every_page():
    text = extract_text(text_pdf([PAGE_1, PAGE_2]), "cv.pdf")
    assert "Universiti Malaya" in text
    assert "Campus Market" in text


def test_uppercase_extension_is_accepted():
    assert "PostgreSQL" in extract_text(text_pdf([PAGE_1]), "CV.PDF")


def test_docx_reads_paragraphs_and_table_cells():
    data = docx_file(PAGE_1, table_rows=[["Languages", "Python, Java"], ["Tools", "Docker, Git"]])
    text = extract_text(data, "cv.docx")
    assert "Universiti Malaya" in text
    assert "Python, Java" in text
    assert "Docker, Git" in text


def test_two_column_pdf_keeps_both_columns():
    text = extract_text(two_column_pdf(LEFT, RIGHT), "two-col.pdf")
    for word in ("Universiti", "PostgreSQL", "FastAPI", "Acme"):
        assert word in text


def test_image_only_pdf_is_reported_as_scanned():
    with pytest.raises(ScannedDocument):
        extract_text(image_only_pdf(), "scan.pdf")


@pytest.mark.parametrize(
    "data,name",
    [
        (b"plain text pretending to be a pdf", "cv.pdf"),
        (b"", "cv.pdf"),
        (b"%PDF-1.7 rest", "cv.doc"),
        (text_pdf([PAGE_1]), "cv.txt"),
    ],
)
def test_wrong_type_is_rejected(data, name):
    with pytest.raises(UnsupportedFileType):
        extract_text(data, name)


def test_password_protected_pdf_is_unreadable():
    with pytest.raises(UnreadableFile):
        extract_text(encrypted_pdf(PAGE_1), "locked.pdf")


def test_corrupt_pdf_is_unreadable():
    with pytest.raises(UnreadableFile):
        extract_text(b"%PDF-1.7\nthis is not a real pdf body", "broken.pdf")


def test_normalise_text_fixes_ligatures_and_nul():
    assert normalise_text("ﬁle\x00 name") == "file name"
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `pytest tests/test_extract.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'app.services'`.

- [ ] **Step 4: Implement `app/services/extract.py`**

Order: check extension (the part after the last `.`, lowercased) and first bytes → `UnsupportedFileType`; parse; normalise; apply the scanned threshold. PDF: `pdfplumber.open(BytesIO(data))`, `page.extract_text() or ""` per page, joined with `"\n"`. DOCX: `docx.Document(BytesIO(data))`, paragraph text, then every table cell's text. Catch any exception raised while parsing and re-raise it as `UnreadableFile`: this is the boundary with third-party parsers, and their exception types vary between versions. `normalise_text`: `unicodedata.normalize("NFKC", text)`, then remove `"\x00"`. A PDF with zero pages raises `UnreadableFile`. A DOCX counts as one page for the threshold.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `pytest tests/test_extract.py -v`
Expected: 12 passed.

- [ ] **Step 6: Commit**

```powershell
git add backend/app/services backend/tests/fixture_files.py backend/tests/test_extract.py backend/requirements-dev.txt
git commit -m "feat(backend): PDF and DOCX text extraction with scanned-file detection"
```

---

### Task 6: Section detection

**Files:**
- Create: `backend/app/services/sections.py`
- Test: `backend/tests/test_sections.py`

**Interfaces:**
- Produces: `SECTION_KEYS = ("skills", "education", "experience", "projects")`, `detect_sections(text: str) -> dict[str, str]`. Only the sections that were found are keys. The value is the section's non-blank lines, stripped and joined with `"\n"`.

Heading words (whole line, case-insensitive, after removing a leading bullet or number and a trailing colon):

| Key | Headings |
|---|---|
| `skills` | skills, technical skills, skills & tools, skills and tools, core skills, key skills, technical expertise, technologies, tech stack, competencies, core competencies |
| `education` | education, academic background, academic qualifications, education background, educational background, qualifications |
| `experience` | experience, work experience, professional experience, employment history, work history, employment, internship, internships, internship experience |
| `projects` | projects, personal projects, academic projects, key projects, project experience, selected projects, final year project |
| stop (ends a section, not stored) | summary, profile, about me, objective, career objective, certifications, certificates, awards, achievements, languages, interests, hobbies, references, activities, extracurricular activities, leadership, volunteering, publications, contact |

- [ ] **Step 1: Write the failing tests**

`backend/tests/test_sections.py`:

```python
from app.services.sections import detect_sections

CV = """Siti Aminah
siti@example.com
SUMMARY
Fresh graduate who likes backend work.
EDUCATION
Bachelor of Computer Science, Universiti Malaya
Technical Skills:
Python, Java, SQL
Work Experience
Intern, Acme Sdn Bhd
Project Experience
JobMatch resume matcher
CERTIFICATIONS
AWS Cloud Practitioner
"""


def test_detects_four_sections_with_synonyms():
    sections = detect_sections(CV)
    assert set(sections) == {"skills", "education", "experience", "projects"}
    assert sections["education"] == "Bachelor of Computer Science, Universiti Malaya"
    assert sections["skills"] == "Python, Java, SQL"
    assert sections["experience"] == "Intern, Acme Sdn Bhd"


def test_project_experience_is_projects_and_stop_heading_ends_it():
    assert detect_sections(CV)["projects"] == "JobMatch resume matcher"


def test_inline_heading_content():
    sections = detect_sections("Skills: Python, React\nEducation: Diploma in IT, UiTM")
    assert sections == {"skills": "Python, React", "education": "Diploma in IT, UiTM"}


def test_numbered_and_bulleted_headings():
    sections = detect_sections("1. EDUCATION\nDiploma in IT\n• Personal Projects\nCampus Market app")
    assert sections == {"education": "Diploma in IT", "projects": "Campus Market app"}


def test_missing_sections_are_absent():
    assert detect_sections("Employment History\nCashier, 7-Eleven") == {"experience": "Cashier, 7-Eleven"}


def test_text_without_headings():
    assert detect_sections("") == {}
    assert detect_sections("I have skills in Python and experience with SQL") == {}


def test_repeated_heading_types_are_joined():
    sections = detect_sections("Experience\nIntern A\nInternships\nIntern B")
    assert sections["experience"] == "Intern A\nIntern B"
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pytest tests/test_sections.py -v`
Expected: FAIL with `ModuleNotFoundError`.

- [ ] **Step 3: Implement `detect_sections`**

Walk the lines. Strip a leading bullet or number with `^\s*(?:[•\-\*▪●◦■]|\d+[.)])\s*`. A line is a heading when the rest, lowercased and without a trailing `:`, is in the table. It is an inline heading when it starts with a table entry followed by `:` and more text; that text is the first content line. Lines before the first heading, and lines under stop headings, are dropped.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pytest tests/test_sections.py -v`
Expected: 7 passed.

- [ ] **Step 5: Commit**

```powershell
git add backend/app/services/sections.py backend/tests/test_sections.py
git commit -m "feat(backend): rule-based resume section detection"
```

---

### Task 7: Resume endpoints

**Files:**
- Create: `backend/app/routers/resumes.py`
- Modify: `backend/app/schemas.py`, `backend/app/main.py`
- Test: `backend/tests/test_resumes_api.py`

**Interfaces:**
- Consumes: `extract_text` and its errors (Task 5), `detect_sections` (Task 6), `get_current_user` (Task 4), `Resume`.
- Produces: `ResumeOut(id: int, label: str, file_name: str, sections: dict[str, str], skills: list[str], is_default: bool, uploaded_at: datetime)`.
- Produces: `POST /resumes` (multipart: `file`, optional `label` up to 100 characters) → 201 `ResumeOut`; `GET /resumes` → 200 `list[ResumeOut]`, newest first; `DELETE /resumes/{id}` → 204.
- Errors: over the limit → 413 "The file is larger than 5 MB."; `UnsupportedFileType` → 415; `ScannedDocument` and `UnreadableFile` → 422; each with the error's `message` as `detail`. Not found or not the user's → 404 "Resume not found."

- [ ] **Step 1: Write the failing tests**

`backend/tests/test_resumes_api.py`:

```python
import pytest

from app.models import Application, JobDescription
from tests.fixture_files import image_only_pdf, text_pdf

CV_PAGE = [
    "EDUCATION",
    "Bachelor of Computer Science, Universiti Malaya, 2022 - 2026",
    "SKILLS",
    "Python, JavaScript, React, PostgreSQL, Docker, Git",
]


def upload(client, user, data=None, name="cv.pdf", label=None):
    data = text_pdf([CV_PAGE]) if data is None else data
    form = {"label": label} if label else {}
    return client.post(
        "/resumes", files={"file": (name, data, "application/octet-stream")}, data=form, headers=user["headers"]
    )


def test_upload_pdf_returns_sections(client, make_user):
    response = upload(client, make_user())
    assert response.status_code == 201
    body = response.json()
    assert body["label"] == "cv"
    assert body["file_name"] == "cv.pdf"
    assert set(body["sections"]) == {"education", "skills"}
    assert body["skills"] == []
    assert body["is_default"] is True


def test_second_upload_is_not_default(client, make_user):
    user = make_user()
    upload(client, user)
    assert upload(client, user, label="v2").json()["is_default"] is False


def test_file_name_is_stored_without_path(client, make_user):
    body = upload(client, make_user(), name="C:\\Users\\siti\\My CV.PDF").json()
    assert body["file_name"] == "My CV.PDF"
    assert body["label"] == "My CV"


def test_file_over_5_mb_is_413(client, make_user):
    big = b"%PDF-1.7\n" + b"0" * (5 * 1024 * 1024)
    response = upload(client, make_user(), data=big)
    assert response.status_code == 413
    assert response.json()["detail"] == "The file is larger than 5 MB."


@pytest.mark.parametrize("data,name", [(b"hello", "cv.pdf"), (b"", "cv.pdf"), (b"%PDF-1.7", "cv.exe")])
def test_wrong_type_is_415(client, make_user, data, name):
    response = upload(client, make_user(), data=data, name=name)
    assert response.status_code == 415
    assert response.json()["detail"] == "Only PDF and DOCX files are accepted."


def test_scanned_pdf_is_422_and_not_stored(client, make_user):
    user = make_user()
    response = upload(client, user, data=image_only_pdf(), name="scan.pdf")
    assert response.status_code == 422
    assert "text-based PDF" in response.json()["detail"]
    assert client.get("/resumes", headers=user["headers"]).json() == []


def test_list_shows_only_own_resumes_newest_first(client, make_user):
    a = make_user("a@example.com")
    b = make_user("b@example.com")
    upload(client, a, label="first")
    upload(client, a, label="second")
    upload(client, b, label="not mine")
    labels = [r["label"] for r in client.get("/resumes", headers=a["headers"]).json()]
    assert labels == ["second", "first"]


def test_delete_own_resume(client, make_user):
    user = make_user()
    resume_id = upload(client, user).json()["id"]
    assert client.delete(f"/resumes/{resume_id}", headers=user["headers"]).status_code == 204
    assert client.get("/resumes", headers=user["headers"]).json() == []


def test_cannot_delete_other_users_resume(client, make_user):
    a = make_user("a@example.com")
    b = make_user("b@example.com")
    resume_id = upload(client, a).json()["id"]
    response = client.delete(f"/resumes/{resume_id}", headers=b["headers"])
    assert response.status_code == 404
    assert response.json()["detail"] == "Resume not found."
    assert len(client.get("/resumes", headers=a["headers"]).json()) == 1


def test_deleting_resume_unlinks_application(client, make_user, db_session):
    user = make_user()
    resume_id = upload(client, user).json()["id"]
    job = JobDescription(user_id=user["id"], title="Dev", company="Acme", raw_text="jd", skills=[])
    db_session.add(job)
    db_session.flush()
    application = Application(user_id=user["id"], job_id=job.id, resume_id=resume_id)
    db_session.add(application)
    db_session.commit()
    assert client.delete(f"/resumes/{resume_id}", headers=user["headers"]).status_code == 204
    db_session.refresh(application)
    assert application.resume_id is None


def test_resume_routes_need_token(client):
    files = {"file": ("cv.pdf", text_pdf([CV_PAGE]), "application/pdf")}
    assert client.get("/resumes").status_code == 401
    assert client.post("/resumes", files=files).status_code == 401
    assert client.delete("/resumes/1").status_code == 401
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pytest tests/test_resumes_api.py -v`
Expected: FAIL; `/resumes` returns 404.

- [ ] **Step 3: Implement `app/routers/resumes.py`**

Declare the upload route with `def`, not `async def`, so pdfplumber runs in FastAPI's thread pool. Read at most one byte past the limit: `file.file.read(max_bytes + 1)`. Store the file name after the last `/` or `\`, cut to 255 characters; the default label is that name without its extension, cut to 100. `is_default` is true when the user has no other resume. Every query filters on `Resume.user_id == current_user.id`.

- [ ] **Step 4: Run all backend tests**

Run: `pytest -v`
Expected: all passed.

- [ ] **Step 5: Try it in the API docs**

Run: `uvicorn app.main:app --reload`, open `http://localhost:8000/docs`, register, use **Authorize** with the email and password, and upload a real resume PDF from your prepared fixtures (roadmap §4). Expected: 201 with the right sections. Upload your two-column template and your scanned PDF too.

- [ ] **Step 6: Commit**

```powershell
git add backend
git commit -m "feat(backend): resume upload, list and delete"
```

---

### Task 8: Frontend foundation

**Files:**
- Create: `frontend/` (create-next-app), `frontend/DESIGN.md`, `frontend/jest.config.mjs`, `frontend/jest.setup.ts`, `frontend/src/components/ui/Button.tsx`, `frontend/src/components/ui/TextField.tsx`, `frontend/src/components/ui/Alert.tsx`
- Modify: `frontend/package.json` (`"test": "jest"`), `frontend/src/app/globals.css`, `frontend/src/app/layout.tsx` (font, metadata title "JobMatch")
- Test: `frontend/src/components/ui/Button.test.tsx`, `frontend/src/components/ui/TextField.test.tsx`

**Interfaces:**
- Produces: `Button(props: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger"; loading?: boolean })`. When loading it is disabled, has `aria-busy="true"`, and keeps its text.
- Produces: `TextField(props: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: string })`. The label is linked with `useId()`; with an error, the input has `aria-invalid="true"` and `aria-describedby` pointing at the error text.
- Produces: `Alert({ tone: "error" | "info" | "success"; children })`. `role="alert"` for error, `role="status"` otherwise.
- Produces: design tokens as Tailwind theme variables in `globals.css`, recorded in `DESIGN.md`.

- [ ] **Step 1: Create the app**

```powershell
cd C:\Website\JobMatch
npx create-next-app@latest frontend --ts --tailwind --eslint --app --src-dir --use-npm --yes
cd frontend
npm install recharts @dnd-kit/core @dnd-kit/sortable
npm install -D jest jest-environment-jsdom @testing-library/react @testing-library/jest-dom @types/jest
```

`jest.config.mjs` (ES module, so the project's ESLint rules accept it):

```js
import nextJest from "next/jest.js";

const createJestConfig = nextJest({ dir: "./" });
export default createJestConfig({
  testEnvironment: "jsdom",
  setupFilesAfterEnv: ["<rootDir>/jest.setup.ts"],
  moduleNameMapper: { "^@/(.*)$": "<rootDir>/src/$1" },
});
```

`jest.setup.ts`:

```ts
import "@testing-library/jest-dom";
import { TextEncoder } from "util";

Object.assign(globalThis, { TextEncoder });
```

- [ ] **Step 2: Choose the design direction**

Run ui-consistency:finding-patterns (the result is the checklist for this milestone), then taste `pick_direction` and `write_design_md` to write `frontend/DESIGN.md`: one direction, two typefaces at most, tinted neutrals, one accent colour, 2–3 radii, a 4 px spacing grid. Show `DESIGN.md` to the user and get approval before Step 6.

- [ ] **Step 3: Write the failing tests**

`src/components/ui/TextField.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { TextField } from "./TextField";

test("label is linked to the input", () => {
  render(<TextField label="Email" name="email" />);
  expect(screen.getByLabelText("Email")).toHaveAttribute("name", "email");
});

test("error is marked and described", () => {
  render(<TextField label="Email" name="email" error="Enter a valid email address." />);
  const input = screen.getByLabelText("Email");
  expect(input).toHaveAttribute("aria-invalid", "true");
  expect(input).toHaveAccessibleDescription("Enter a valid email address.");
});
```

`src/components/ui/Button.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { Button } from "./Button";

test("loading button is disabled and busy", () => {
  render(<Button loading>Upload</Button>);
  const button = screen.getByRole("button", { name: "Upload" });
  expect(button).toBeDisabled();
  expect(button).toHaveAttribute("aria-busy", "true");
});
```

- [ ] **Step 4: Run the tests to verify they fail**

Run: `npm test -- src/components/ui`
Expected: FAIL with "Cannot find module './TextField'".

- [ ] **Step 5: Implement `Button`, `TextField` and `Alert`**

Use the tokens from `DESIGN.md`. Every control has hover, `focus-visible`, active and disabled styles; touch targets are at least 44 px high; transitions only on colour, opacity and transform, 150–250 ms.

- [ ] **Step 6: Run the tests to verify they pass**

Run: `npm test -- src/components/ui`
Expected: 3 passed.

- [ ] **Step 7: Commit**

```powershell
git add frontend
git commit -m "feat(frontend): Next.js app, design tokens and base form components"
```

---

### Task 9: API client and auth state

**Files:**
- Create: `frontend/src/lib/types.ts`, `frontend/src/lib/api.ts`, `frontend/src/lib/endpoints.ts`, `frontend/src/lib/auth.tsx`, `frontend/src/components/AppShell.tsx`, `frontend/src/app/(app)/layout.tsx`
- Modify: `frontend/src/app/layout.tsx` (wrap in `AuthProvider`), `frontend/src/app/page.tsx` (replace the starter page with links to Log in and Create account)
- Test: `frontend/src/lib/api.test.ts`

**Interfaces:**
- Produces in `types.ts`: `User { id: number; name: string; email: string; target_role: string | null; created_at: string }`, `SectionKey = "skills" | "education" | "experience" | "projects"`, `Resume { id: number; label: string; file_name: string; sections: Partial<Record<SectionKey, string>>; skills: string[]; is_default: boolean; uploaded_at: string }`.
- Produces in `api.ts`: `API_URL` (`process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"`), `getToken(): string | null`, `setToken(token: string): void`, `clearToken(): void`, `setUnauthorizedHandler(handler: () => void): void`, `class ApiError extends Error { status: number; fieldErrors: Record<string, string> }`, `apiFetch<T>(path: string, options?: { method?: string; json?: unknown; body?: BodyInit }): Promise<T>`.
  - Headers are a plain object. `Authorization: Bearer <token>` when a token exists. `Content-Type: application/json` only with `json`.
  - The response is used only through `ok`, `status` and `json()`. A 204 resolves to `undefined` without calling `json()`.
  - A 401 on a path that does not start with `/auth/` clears the token and calls the handler.
  - A string `detail` becomes the message. An array `detail` becomes `fieldErrors`, keyed by the last `loc` element, with any leading `"Value error, "` removed; the message is then "Check the highlighted fields."
  - A network failure becomes `ApiError` with status 0 and the message "Cannot reach the server. Check your connection and try again."
  - An error response without a JSON body (for example an HTML 502 from the host) gets the message "Something went wrong. Please try again."
- Produces in `endpoints.ts`: `login(email: string, password: string): Promise<void>` (form-encoded `username` and `password` sent as `URLSearchParams`; stores the token), `register(input: { name: string; email: string; password: string }): Promise<User>`, `getMe(): Promise<User>`, `listResumes(): Promise<Resume[]>`, `uploadResume(file: File, label?: string): Promise<Resume>`, `deleteResume(id: number): Promise<void>`.
- Produces in `auth.tsx`: `AuthProvider`, `useAuth(): { status: "loading" | "authenticated" | "anonymous"; user: User | null; login(email: string, password: string): Promise<void>; register(input: { name: string; email: string; password: string }): Promise<void>; logout(): void }`. On mount, a stored token is checked with `getMe()`. `register` logs in afterwards. `logout` and the unauthorized handler clear the token and user and go to `/login`.
- Produces: `(app)/layout.tsx`, a client guard. Loading shows `Loading…` with `role="status"`; anonymous redirects to `/login`; authenticated renders `AppShell` (JobMatch name, a "My Resumes" link, the user's name, a Log out button; it wraps at 360 px).

- [ ] **Step 1: Write the failing tests**

`src/lib/api.test.ts`:

```ts
import { ApiError, apiFetch, clearToken, getToken, setToken, setUnauthorizedHandler } from "./api";

const fetchMock = jest.fn();
const reply = (status: number, body?: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => {
    if (body === undefined) throw new Error("no body");
    return body;
  },
});

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
  clearToken();
  setUnauthorizedHandler(() => {});
});

test("sends the bearer token when logged in", async () => {
  setToken("abc");
  fetchMock.mockResolvedValue(reply(200, { ok: true }));
  await apiFetch("/me");
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe("http://localhost:8000/me");
  expect(init.headers.Authorization).toBe("Bearer abc");
});

test("no Authorization header when logged out", async () => {
  fetchMock.mockResolvedValue(reply(200, {}));
  await apiFetch("/health");
  expect(fetchMock.mock.calls[0][1].headers.Authorization).toBeUndefined();
});

test("json option sends JSON", async () => {
  fetchMock.mockResolvedValue(reply(201, {}));
  await apiFetch("/auth/register", { method: "POST", json: { name: "Siti" } });
  const init = fetchMock.mock.calls[0][1];
  expect(init.headers["Content-Type"]).toBe("application/json");
  expect(init.body).toBe('{"name":"Siti"}');
});

test("FormData body leaves Content-Type to the browser", async () => {
  fetchMock.mockResolvedValue(reply(201, {}));
  await apiFetch("/resumes", { method: "POST", body: new FormData() });
  expect(fetchMock.mock.calls[0][1].headers["Content-Type"]).toBeUndefined();
});

test("401 clears the token and calls the handler", async () => {
  const handler = jest.fn();
  setUnauthorizedHandler(handler);
  setToken("old");
  fetchMock.mockResolvedValue(reply(401, { detail: "Your session has expired. Please log in again." }));
  await expect(apiFetch("/me")).rejects.toBeInstanceOf(ApiError);
  expect(getToken()).toBeNull();
  expect(handler).toHaveBeenCalledTimes(1);
});

test("401 from login does not call the handler", async () => {
  const handler = jest.fn();
  setUnauthorizedHandler(handler);
  fetchMock.mockResolvedValue(reply(401, { detail: "Email or password is incorrect." }));
  const error = await apiFetch("/auth/login", { method: "POST" }).catch((e) => e);
  expect(error.message).toBe("Email or password is incorrect.");
  expect(handler).not.toHaveBeenCalled();
});

test("422 field errors are mapped by field name", async () => {
  fetchMock.mockResolvedValue(
    reply(422, {
      detail: [{ loc: ["body", "password"], msg: "Value error, Password is too long.", type: "value_error" }],
    }),
  );
  const error = await apiFetch("/auth/register", { method: "POST", json: {} }).catch((e) => e);
  expect(error.status).toBe(422);
  expect(error.fieldErrors).toEqual({ password: "Password is too long." });
});

test("204 resolves to undefined", async () => {
  fetchMock.mockResolvedValue(reply(204));
  await expect(apiFetch("/resumes/1", { method: "DELETE" })).resolves.toBeUndefined();
});

test("network failure gives a friendly error", async () => {
  fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
  const error = await apiFetch("/me").catch((e) => e);
  expect(error).toBeInstanceOf(ApiError);
  expect(error.status).toBe(0);
  expect(error.message).toBe("Cannot reach the server. Check your connection and try again.");
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- src/lib/api.test.ts`
Expected: FAIL with "Cannot find module './api'".

- [ ] **Step 3: Implement `types.ts`, `api.ts` and `endpoints.ts`**

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- src/lib/api.test.ts`
Expected: 9 passed.

- [ ] **Step 5: Implement `auth.tsx`, `AppShell.tsx`, `(app)/layout.tsx`, and update `layout.tsx` and `page.tsx`**

- [ ] **Step 6: Check the build**

Run: `npm run lint` then `npm run build`
Expected: both finish with no errors.

- [ ] **Step 7: Commit**

```powershell
git add frontend
git commit -m "feat(frontend): API client, auth state and protected layout"
```

---

### Task 10: Register and Log in pages

**Files:**
- Create: `frontend/src/lib/validation.ts`, `frontend/src/app/(auth)/register/page.tsx`, `frontend/src/app/(auth)/login/page.tsx`
- Test: `frontend/src/lib/validation.test.ts`

**Interfaces:**
- Consumes: `useAuth()`, `ApiError`, `TextField`, `Button`, `Alert`.
- Produces: `validateRegister(values: { name: string; email: string; password: string; confirmPassword: string }): Partial<Record<"name" | "email" | "password" | "confirmPassword", string>>`, `validateLogin(values: { email: string; password: string }): Partial<Record<"email" | "password", string>>`. Each field gets its first failing message only.

- [ ] **Step 1: Write the failing tests**

`src/lib/validation.test.ts`:

```ts
import { validateLogin, validateRegister } from "./validation";

const ok = { name: "Siti", email: "siti@example.com", password: "secret123", confirmPassword: "secret123" };
type RegisterCase = [Partial<typeof ok>, keyof typeof ok, string];

test("valid registration has no errors", () => {
  expect(validateRegister(ok)).toEqual({});
});

test.each<RegisterCase>([
  [{ name: " " }, "name", "Enter your name."],
  [{ email: "siti@" }, "email", "Enter a valid email address."],
  [{ password: "short", confirmPassword: "short" }, "password", "Use at least 8 characters."],
  [{ password: "a".repeat(65), confirmPassword: "a".repeat(65) }, "password", "Use 64 characters or fewer."],
  [
    { password: "é".repeat(40), confirmPassword: "é".repeat(40) },
    "password",
    "This password is too long. Use fewer special characters.",
  ],
  [{ confirmPassword: "secret124" }, "confirmPassword", "Passwords do not match."],
])("registration error %#", (change, field, message) => {
  expect(validateRegister({ ...ok, ...change })).toEqual({ [field]: message });
});

test("login needs email and password", () => {
  expect(validateLogin({ email: "", password: "" })).toEqual({
    email: "Enter a valid email address.",
    password: "Enter your password.",
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- src/lib/validation.test.ts`
Expected: FAIL with "Cannot find module './validation'".

- [ ] **Step 3: Implement `validation.ts`**

The email check runs on the trimmed value with `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`. The byte check is `new TextEncoder().encode(password).length > 72`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- src/lib/validation.test.ts`
Expected: 8 passed.

- [ ] **Step 5: Build the two pages**

Register: Name (`autoComplete="name"`), Email (`email`), Password (`new-password`, hint "8 to 64 characters"), Confirm password, button "Create account", link "Already have an account? Log in". Log in: Email, Password (`current-password`), button "Log in", link "New here? Create an account". Both forms use `noValidate`. On submit, run validation, show the errors and focus the first invalid field. The button shows loading while the request runs. Server errors: `fieldErrors` go to their fields (`username` maps to Email); a 409 goes under Email; other errors (401, status 0) go in an error `Alert` above the form. On success, go to `/resumes`. A logged-in user who opens either page is sent to `/resumes`.

- [ ] **Step 6: Check in the browser**

Run the backend (`uvicorn app.main:app --reload`) and the frontend (`npm run dev`). Register, log out, log in with the email in capitals, try a wrong password, and stop the backend and submit again. Expected: each case shows its message from this plan. Repeat at 360 px width in DevTools.

- [ ] **Step 7: Commit**

```powershell
git add frontend
git commit -m "feat(frontend): register and log in pages with field errors"
```

---

### Task 11: My Resumes page

**Files:**
- Create: `frontend/src/app/(app)/resumes/page.tsx`, `frontend/src/components/ResumeCard.tsx`, `frontend/src/components/ResumeUpload.tsx`
- Modify: `frontend/src/lib/validation.ts`, `frontend/src/lib/validation.test.ts`

**Interfaces:**
- Consumes: `listResumes`, `uploadResume`, `deleteResume`, `Resume`, `SectionKey`, the UI components.
- Produces: `validateResumeFile(file: File, maxMb?: number): string | null` (default 5). `ResumeUpload({ onUploaded: (resume: Resume) => void })`. `ResumeCard({ resume: Resume; onDelete: (id: number) => void })`.

- [ ] **Step 1: Add the failing tests to `validation.test.ts`**

```ts
import { validateResumeFile } from "./validation";

const file = (name: string, size: number) => new File([new Uint8Array(size)], name);

test.each<[string, number, string | null]>([
  ["cv.pdf", 1000, null],
  ["CV.DOCX", 1000, null],
  ["cv.doc", 1000, "Upload a PDF or DOCX file."],
  ["cv.pdf", 5 * 1024 * 1024 + 1, "The file is larger than 5 MB."],
  ["cv.pdf", 0, "This file is empty."],
])("validateResumeFile(%s, %i bytes)", (name, size, expected) => {
  expect(validateResumeFile(file(name, size))).toBe(expected);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- src/lib/validation.test.ts`
Expected: FAIL; `validateResumeFile` is not exported.

- [ ] **Step 3: Implement `validateResumeFile`**

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- src/lib/validation.test.ts`
Expected: 13 passed.

- [ ] **Step 5: Build the page and components**

`ResumeUpload`: a file input labelled "Resume file (PDF or DOCX, up to 5 MB)" with `accept=".pdf,.docx"`, a text field "Name this version (optional)", and an "Upload" button that shows loading while uploading. Check the file with `validateResumeFile` first. Show server errors, such as the scanned-file message, in an error `Alert`. After success, show the success `Alert` `Uploaded "<label>".` and call `onUploaded`.

`ResumeCard`: label; file name; upload date with `Intl.DateTimeFormat("en-MY", { dateStyle: "medium" })`; a "Default" badge; the found sections as chips, with the missing ones listed as "Not found: Projects, …"; a "Delete" button (danger variant). Before deleting, ask with `window.confirm` `Delete "<label>"? This also deletes its match results.`

Page: heading "My Resumes"; `ResumeUpload`; the list newest first. Also a loading state (`Loading resumes…`), an empty state ("No resumes yet. Upload a PDF or DOCX to get started."), and an error state that shows the `ApiError` message and a "Try again" button.

- [ ] **Step 6: Check in the browser**

With both servers running: upload a 2-page PDF, a DOCX, the two-column PDF and the scanned PDF; delete one resume; log out; open `/resumes`. Expected: sections show for the text files; the scanned file shows its message and adds no card; delete removes the card; `/resumes` after logout goes to `/login`. Repeat at 360 px.

- [ ] **Step 7: Commit**

```powershell
git add frontend
git commit -m "feat(frontend): My Resumes page with upload, sections and delete"
```

---

## Milestone check

- [ ] Backend: `pytest -v` passes. Then check the migrations on an empty database:

```powershell
$env:DATABASE_URL = "sqlite:///./check.db"
alembic upgrade head
alembic check        # expect: No new upgrade operations detected.
Remove-Item check.db
Remove-Item Env:DATABASE_URL
```
- [ ] Neon (roadmap D3): set `DATABASE_URL` to the Neon `dev` branch (prefix `postgresql+psycopg://`), run `alembic upgrade head`, run the Task 7 Step 5 upload once against it, then set `DATABASE_URL` back to SQLite.
- [ ] Frontend: `npm test`, `npm run lint` and `npm run build` pass.
- [ ] Run ui-consistency:verifying on the three pages, at 360 px and 1440 px.
- [ ] Done when: register → log in → upload a PDF → see its sections; the scanned PDF shows the clear message; delete and log out work.
- [ ] Commit any fixes, and tag the milestone: `git tag m1`.
