# JobMatch

JobMatch scores how well a resume fits a job description from 0 to 100, lists the skills the resume is missing, and tracks every job application on one board. It is built for fresh IT graduates, whose resumes are often filtered by keyword before a person reads them.

- Live app: https://jobmatch-dusky-tau.vercel.app
- API docs (interactive): https://jobmatch-api-1pu7.onrender.com/docs
- Demo login: `demo@example.com` / `TryJobMatch2027`, or press "Try the demo account" on the landing page. The demo data is shared and reset from time to time.

The API runs on a free server that sleeps after about 15 minutes without visitors. The first request after that can take up to a minute, and the app shows "Waking the server…" while it waits.

## Architecture

```mermaid
flowchart LR
    subgraph Browser
        FE["Next.js app<br/>(React, TypeScript)"]
        EXT["Chrome extension<br/>Save to JobMatch"]
    end
    Vercel["Vercel<br/>serves the pages"] --> FE
    FE -- "HTTPS, JSON<br/>Bearer token" --> API["FastAPI backend<br/>Render, Singapore"]
    EXT -- "HTTPS, JSON<br/>Bearer token" --> API
    API -- "SQLAlchemy + psycopg" --> DB[("Neon Postgres")]
    API -- "google-genai" --> Gemini["Google Gemini API"]
    API -- "httpx, one page" --> Page["A job page the<br/>user links to"]
```

The browser, and the extension, talk only to the FastAPI backend. It never calls the database or Gemini directly, so the API keys and every user's data stay on the server.

| Layer | Technology | Hosted on |
|---|---|---|
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, dnd-kit | Vercel |
| Backend | Python 3.12, FastAPI, pydantic v2, SQLAlchemy 2, Alembic, uvicorn | Render (free web service) |
| Text and matching | pdfplumber, python-docx, spaCy (`en_core_web_sm`), scikit-learn | Render, inside the backend |
| AI | Google Gemini through the `google-genai` SDK | Google |
| Database | PostgreSQL | Neon (SQLite for local development and tests) |
| Auth | JWT (HS256, 24-hour expiry), bcrypt password hashes | Backend |
| Chrome extension | Manifest V3, plain JavaScript modules (see `extension/README.md`) | Loaded unpacked in Chrome or Edge |
| Tests | pytest (backend), Jest and Testing Library (frontend), Jest (extension) | Local |

### Frontend (`frontend/`)

The frontend is a client-rendered Next.js app. It has no API routes of its own and reads all data from the backend.

- **Pages.** `/` (landing), `/login` and `/register` are public. Behind login, one layout in `src/app/(app)` checks the saved login before showing `/dashboard`, `/resumes`, `/resumes/[id]`, `/match/new`, `/match/[id]`, `/tracker`, `/applications/[id]` and `/settings`.
- **API client.** `src/lib/api.ts` sends every request through `apiFetch`. It keeps the login token in `localStorage`, adds it as a Bearer header, and turns error responses into messages each form can show under the right field. A request that takes longer than 3 seconds shows the "Waking the server…" notice. Gemini calls skip the notice, because they are slow by design.
- **Login state.** `src/lib/auth.tsx` holds the current user and checks a saved token with `GET /me` when the app opens.
- **Tracker board.** The Kanban board drags cards between the five stages with dnd-kit. Keyboard and screen-reader users move a card with its "Move to" menu.
- **Design system.** Colours, type sizes and radii are CSS variables in `src/app/globals.css`, exposed to Tailwind. `frontend/DESIGN.md` describes the design: a transit-map "route line" for scores and stages, and code-review style diffs for missing skills and suggested rewrites.

### Backend (`backend/`)

The backend is a FastAPI app in `backend/app`. It has 22 REST endpoints, plus `/health` for Render's health check. Every endpoint except register and login needs a Bearer token.

| Group | Endpoints | Purpose |
|---|---|---|
| Auth | `POST /auth/register`, `POST /auth/login` | Create an account, get a token |
| Profile | `GET /me`, `PUT /me`, `DELETE /me` | Read or edit the profile; delete the account and all its data |
| Resumes | `POST /resumes`, `GET /resumes`, `GET /resumes/{id}`, `PATCH /resumes/{id}`, `DELETE /resumes/{id}` | Upload and parse, list, view the extracted text, rename or set as default, delete |
| Jobs | `POST /jobs`, `GET /jobs/{id}`, `POST /jobs/extract` | Save a job description; fill in its fields from a pasted post or a link |
| Matching | `POST /match`, `GET /match/{id}`, `POST /match/{id}/suggestions` | Score a resume against a job; read a result; ask Gemini for rewrites |
| Tracker | `POST /applications`, `GET /applications`, `GET /applications/{id}`, `PATCH /applications/{id}`, `DELETE /applications/{id}` | Save, list (filter by stage, company and date), view, update, delete applications |
| Dashboard | `GET /stats` | Totals per stage, rates, average score, follow-ups, results per resume version |

The routers in `app/routers` stay thin. The work happens in `app/services`:

| Service | What it does |
|---|---|
| `extract.py` | Reads text from PDF (pdfplumber) and DOCX (python-docx). A scanned or image-only PDF is rejected with a message asking for a text-based file. |
| `sections.py` | Finds the Skills, Education, Experience and Projects sections by their headings. |
| `skills.py` | Finds known skills with spaCy's PhraseMatcher, using the list in `backend/data/skills.csv` (name, aliases and category for each skill). It matches the original text, so "C++", "C#" and "CI/CD" keep their symbols, and aliases such as "ReactJS" count as React. |
| `scoring.py` | Computes the match score (see below). |
| `gemini.py` | One Gemini client shared by every AI feature, with a 25-second timeout and one retry when the model is busy. |
| `job_extract.py` | Fills in a job's title, company, location, link and description from a pasted post. Only the post goes to Gemini, and an empty field means the post did not say it. |
| `job_page.py` | Fetches one job page from a link. It reads the job data many career pages embed, and otherwise passes the page text to `job_extract.py`. Every redirect is checked, and only public web addresses are opened. |
| `suggestions.py` | Rewrites resume bullets to include missing skills the user confirms they have. Only the bullets and the confirmed skills go to Gemini. A rewrite that adds a skill the user did not confirm is discarded. |
| `usage.py` | Daily limits per user, counted on the Malaysian calendar day: 30 job fill-ins and 10 suggestion requests. |

spaCy and the skill matchers load when the server starts, so the first match does not pay for them.

### The match score

```
Total = 100 × (0.6 × Keyword + 0.3 × Similarity + 0.1 × Section)
```

- **Keyword**: the share of the job's skills that the resume also has. Skill coverage carries the most weight because that is what keyword filters check.
- **Similarity**: TF-IDF cosine similarity between the whole resume and the whole job description, after lower-casing, removing stop words and lemmatising with spaCy.
- **Section**: the share of the four expected sections the resume has.

When a job names no known skill, the keyword part is undefined and the total becomes `100 × (0.75 × Similarity + 0.25 × Section)`, which keeps the ratio of the other two parts.

### Request flow

1. **Upload a resume.** `POST /resumes` reads the text, finds the sections and skills, and stores them. The file itself is not kept.
2. **Add a job.** The user pastes the post or its link, and `POST /jobs/extract` fills in the fields for them to check. `POST /jobs` then saves the job and finds its skills.
3. **Analyse.** `POST /match` scores the resume against the job and stores the three part scores, the total, and the matched and missing skills.
4. **Improve.** The user ticks the missing skills they really have, and `POST /match/{id}/suggestions` asks Gemini for rewritten bullets that use them.
5. **Track.** `POST /applications` saves the job as a card on the Tracker, linked to its resume version and match. Moving the card changes its stage, and `GET /stats` updates the Dashboard.

### Database

Seven tables hold the data. Every table except `skills` belongs to one user, and every query filters by the logged-in user, so nobody can open another user's resumes or applications.

| Table | Holds |
|---|---|
| `users` | Name, email (unique), bcrypt password hash, target role, key skills |
| `resumes` | Label, file name, extracted text, sections and skills (JSON), default flag |
| `job_descriptions` | Title, company, location, link, text, skills (JSON) |
| `match_results` | Total and part scores, matched and missing skills, suggestions (JSON) |
| `applications` | Stage, date applied, follow-up date, contact, notes, and links to the job, resume and match |
| `skills` | The reference list of skills and their aliases |
| `ai_usage` | How many AI requests each user made per day and per feature |

- **JSON columns** keep sections, skills and match details, so the parser can change without new columns.
- **Constraints in the database**: one application per job, one default resume per user, and one usage row per user, day and feature.
- **Deleting an account** removes all of that user's rows through `ON DELETE CASCADE`.
- **Stages** are `saved`, `applied`, `interview`, `offer` and `rejected`. An application also remembers whether it ever reached Interview or Offer, so the response rate stays right after a later rejection.
- **Migrations** are Alembic scripts in `backend/alembic/versions`.

### Deployment

- **Backend.** `render.yaml` is a Render Blueprint for one Python web service in Singapore. Render rebuilds it on every push to `main`. It reads `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRE_HOURS`, `CORS_ORIGINS`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `MAX_UPLOAD_MB` and `DEMO_EMAIL` from its environment.
- **Frontend.** Vercel builds the `frontend` folder on every push to `main`. It needs `NEXT_PUBLIC_API_URL`, the address of the backend.
- **Database.** Neon hosts Postgres in the same region as the backend. Migrations and the skill list are applied before each deploy with `alembic upgrade head` and `python -m scripts.seed_skills`, rather than in Render's start command, because a free service restarts each time it wakes.
- **CORS.** The backend only accepts browser requests from the live frontend's address and the extension's fixed `chrome-extension://` address, both listed in `CORS_ORIGINS`.
- **Secrets** live only in the hosts' environment settings and in local `.env` files that git ignores.

### Repository layout

```
backend/
  app/
    routers/      one file per endpoint group
    services/     text extraction, skills, scoring, Gemini, limits
    models.py     SQLAlchemy tables
    schemas.py    pydantic request and response models
  alembic/        database migrations
  data/           skills.csv and the demo data
  scripts/        seed_skills.py, seed_demo.py
  tests/          pytest
frontend/
  src/app/        pages (App Router)
  src/components/ UI pieces, grouped by page
  src/lib/        API client, login state, types, helpers
  DESIGN.md       the design system
extension/        the Save to JobMatch Chrome extension
docs/             requirements, roadmap and milestone plans
render.yaml       Render Blueprint
```

### Tests

```
cd backend && .venv/Scripts/python.exe -m pytest
cd frontend && npm test
cd extension && npm test
```

The backend tests run against a temporary SQLite database and replace Gemini with a fake. They cover parsing, skill extraction, scoring, every API route, and the checks that keep one user out of another's data.
