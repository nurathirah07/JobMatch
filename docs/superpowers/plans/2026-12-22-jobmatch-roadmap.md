# JobMatch Development Roadmap

> **For agentic workers:** This is the master roadmap, not a task plan. Before each milestone starts, write its task-by-task plan in this folder with superpowers:writing-plans, then run it with superpowers:subagent-driven-development or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and deploy JobMatch, a resume–job match scorer with a Kanban application tracker. The 11 Must requirements go live by the end of week 3; the portfolio deliverables are done by week 6.

**Architecture:** One repository with two apps. `backend/` is a FastAPI service that owns all data, the NLP and the Gemini key. `frontend/` is a Next.js app that talks only to the FastAPI REST API, with a Bearer token. PostgreSQL (Neon) in production; SQLite for local development and tests.

**Tech Stack:** Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2, Alembic, pdfplumber, python-docx, spaCy (`en_core_web_sm`), scikit-learn, PyJWT, bcrypt, google-genai, pytest. Node.js 22 LTS or newer, Next.js (App Router, TypeScript), Tailwind CSS, Recharts, dnd-kit, Jest. Neon, Render, Vercel.

**Spec:** [docs/requirements.md](../../requirements.md)

## Global Constraints

- A match result for a 2-page resume returns within 3 seconds; pages load within 2 seconds (NFR-01).
- Passwords are hashed with bcrypt; tokens expire after 24 hours (NFR-02).
- Every API query filters by the logged-in user (NFR-03).
- Uploads accept only PDF and DOCX under 5 MB; API keys stay in environment variables, never in the repository (NFR-04).
- Deleting a resume or the account removes all of its stored data (NFR-05, PDPA 2010).
- Layout works from 360 px phone width to desktop; every form shows clear error messages (NFR-06).
- A scanned or image-only PDF gets a clear message asking for a text-based file, never a score (NFR-07).
- Latest Chrome, Edge and Firefox (NFR-09). README setup in under 10 steps (NFR-08).
- Total = 100 × (0.6 × Keyword + 0.3 × Similarity + 0.1 × Section).
- Stages: `saved`, `applied`, `interview`, `offer`, `rejected`.
- Response rate = applications that reached Interview or Offer ÷ all applications at Applied or later.
- The dashboard lists follow-ups due within 3 days.
- The Gemini prompt says to rewrite only experience the user really has and never invent skills.
- The browser never calls Gemini or the database directly.

## Review Focus

1. **Skills with symbols or short names.** "C++", "C#", ".NET", "Node.js" and "CI/CD" must be found. "Go" and "R" must not match "go to the office" or "R&D". Owner: M2 skill tests.
2. **A job description with no known skill** (a non-IT job, a two-line paste). Expect a score from similarity and sections only, plus a warning, not a divide-by-zero error. Owner: M2 scoring tests.
3. **Two-column or table-based resume templates** (Canva-style). pdfplumber can interleave the columns. Expect skills still found and no crash, even if the section score drops. Owner: M1 extraction tests, with a two-column fixture.
4. **Deleting a resume that matches and applications point to.** Expect no foreign-key error, and the application keeps its job info. Owner: M1 resume tests and M4 account-delete tests.
5. **Passwords longer than 72 bytes.** bcrypt 5 raises `ValueError` on them. Expect a 422 with a message, not a 500. Owner: M1 auth tests.

---

## 1. Decisions

These are made so work can start. Change any of them before M1 begins.

| # | Decision | Why |
|---|---|---|
| D1 | One GitHub repo with `backend/` and `frontend/`. Vercel builds `frontend`; Render builds `backend`. | Recruiters get one link. Each host builds only its own folder. |
| D2 | Neon for production Postgres, not Supabase. | Supabase pauses free projects after a week without activity. Neon only scales to zero and wakes on the next query. A portfolio demo can sit idle for weeks. |
| D3 | SQLite for local dev and pytest. Before every deploy, run the migrations against a Neon `dev` branch. | Keeps the spec's choice, and the Neon check catches SQLite-vs-Postgres differences early. Use SQLAlchemy's `JSON` type, which works on both. |
| D4 | Bearer token in the `Authorization` header, as the spec says, kept in `localStorage`. FastAPI uses `OAuth2PasswordBearer(tokenUrl="auth/login")`, so the Authorize button in `/docs` works. | Simplest setup that works between vercel.app and onrender.com. To limit XSS risk, never use `dangerouslySetInnerHTML`, and render AI text as plain text. Logout deletes the token in the browser; the token stays valid until it expires (24 h). |
| D5 | Use the `bcrypt` and `PyJWT` packages directly. No passlib, no python-jose. | Both alternatives are unmaintained, and passlib breaks with bcrypt 4 and later. |
| D6 | Gemini through the `google-genai` SDK, with the model name in the `GEMINI_MODEL` environment variable. | Model names change; switching needs no code change. |
| D7 | Do not keep uploaded files. Store only `file_name`, `raw_text`, `sections`, `skills` and the ATS report. | No file storage service is needed, and less personal data is held (PDPA). |
| D8 | TypeScript for the frontend. | Same JavaScript ecosystem the spec names, and recruiters look for it. Use `--js` instead of `--ts` in setup if you prefer plain JavaScript. |
| D9 | Load spaCy once at startup with `disable=["parser", "ner"]`. | Loading the model takes seconds; loading it per request would break the 3-second target. |
| D10 | Added Dec 23: paste the whole job post, or its link, and fill in the job fields (moved from M4 into M3 on Dec 23 at the user's request; a link with `JobPosting` data needs no Gemini call). | Typing title, company, location and link for every job is slow. Job sites give job seekers no API to read their jobs, and the spec rules out scraping, so one paste is the fastest input that works for every site. |
| D11 | Added Dec 23: the Chrome extension (FR-22) saves the open job post and runs the match in one click (M7). It reads the page's `JobPosting` data and falls back to D10 for pages without it. | One click per job, and only on the page the user is viewing, so it stays inside the spec's "no bulk scraping" line. |

## 2. Spec gaps and their fixes

| # | Gap | Fix in this plan |
|---|---|---|
| G1 | `match_results` has no `user_id`, so NFR-03 needs a join through `resumes`. | Add `user_id` to `match_results`. |
| G2 | No endpoint returns one application, but the Application Detail page needs one. | Add `GET /applications/{id}`. Declare `GET /applications/export` before it, or FastAPI sends "export" to the `{id}` route. |
| G3 | Response rate from the current stage misses applications that went Interview → Rejected. | Add `applications.responded` (boolean). Set it true when the stage becomes `interview` or `offer`, and never unset it. Response rate = count with `responded` true ÷ count with stage other than `saved`. |
| G4 | Step 2 of the matching logic removes punctuation, which breaks "C++", "Node.js" and "CI/CD". | Run skill matching on the raw text (lowercased only). Use the cleaned text only for TF-IDF. |
| G5 | The keyword score is undefined when the JD has no known skill. | Total = 100 × (0.75 × Similarity + 0.25 × Section), with a warning on the page. This keeps the spec's 3:1 ratio between the other two parts. |
| G6 | The spec does not say what happens to linked rows on delete. | Deleting a resume deletes its match results and sets `applications.resume_id` and `applications.match_id` to NULL. Deleting a user deletes all of that user's rows. |
| G7 | TF-IDF fitted on only two documents gives low cosine values, often 0.1–0.4 even for good fits, so Similarity rarely adds more than about 12 points. | For the MVP, fit on the pair and log the raw values. In M5, use the 20 pairs to choose between fitting the IDF on a background set of saved JDs and rescaling the value. |
| G8 | Render free instances sleep after 15 minutes without traffic. The first request then takes about a minute, which breaks NFR-01 in a recruiter demo. | The frontend shows "Waking the server…" when a request takes more than 3 seconds. During your job hunt, either ping `/health` every 10 minutes (for example with UptimeRobot) or pay for a Render Starter instance. |
| G9 | On the Gemini free tier, Google may use submitted content to improve its products. | Send only the experience and project bullets and the missing skills, never the name or contact details. Say this in a privacy note on Settings. |
| G10 | One shared demo account can be filled with junk or deleted. | Block `DELETE /me` for the demo user. Keep a `seed_demo.py` script and rerun it when the account gets messy. |
| G11 | The ATS check (FR-13) needs the original file, which D7 does not keep. | Run the ATS check at upload time and store the result in a new `resumes.ats` JSON column. |

## 3. Setup (Week 0: Dec 22–27)

### 3.1 Tools on your PC (Windows 11)

```powershell
winget install --id Git.Git -e
winget install --id Python.Python.3.12 -e
winget install --id OpenJS.NodeJS.LTS -e
# Lets PowerShell run the virtual environment's activate script:
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

Use Python 3.12, not the newest release, so spaCy and scikit-learn install from prebuilt wheels on Windows. This PC already has Python 3.14 as `python`; install 3.12 next to it and create the venv with `py -3.12`.

VS Code extensions: Python, Pylance, ESLint, Prettier, Tailwind CSS IntelliSense. Optional: DBeaver, to look inside the databases.

### 3.2 Accounts (all free tier)

| Service | Used for | What to get |
|---|---|---|
| GitHub | Public repository | A repo named `jobmatch` |
| Google AI Studio | Gemini | An API key |
| Neon | Production Postgres | A project with `main` and `dev` branches, and both connection strings |
| Render | FastAPI hosting | An account, signed in with GitHub |
| Vercel | Next.js hosting | An account, signed in with GitHub |
| UptimeRobot (optional) | Keep-alive ping and uptime check | A monitor on `/health` |
| Chrome Web Store (optional, FR-22 only) | Publishing the extension | US$5 one-time fee. You can skip it and load the extension unpacked for the demo. |

### 3.3 Create the project

```powershell
cd C:\Website\JobMatch
git init

# Backend
mkdir backend
cd backend
py -3.12 -m venv .venv
.venv\Scripts\Activate.ps1
pip install fastapi "uvicorn[standard]" pydantic-settings email-validator sqlalchemy alembic "psycopg[binary]" python-multipart pdfplumber python-docx spacy scikit-learn pyjwt bcrypt google-genai pytest httpx
python -m spacy download en_core_web_sm
pip freeze > requirements.txt
alembic init alembic
cd ..

# Frontend
npx create-next-app@latest frontend --ts --tailwind --eslint --app --src-dir --use-npm --yes
cd frontend
npm install recharts @dnd-kit/core @dnd-kit/sortable
npm install -D jest jest-environment-jsdom @testing-library/react @testing-library/jest-dom
```

`pip freeze` records the spaCy model as a wheel URL, so Render installs it from `requirements.txt` with no extra build step.

The `.gitignore` at the repo root must list `.venv/`, `.env`, `.env.local`, `*.db`, `node_modules/`, `.next/` and `backend/data/eval/`.

### 3.4 Environment variables

`backend/.env`. Commit a `backend/.env.example` with the same keys and empty values.

```
DATABASE_URL=sqlite:///./jobmatch.db
# Generate with: python -c "import secrets; print(secrets.token_urlsafe(48))"
JWT_SECRET=
JWT_EXPIRE_HOURS=24
GEMINI_API_KEY=
# A current Flash model name from Google AI Studio
GEMINI_MODEL=
CORS_ORIGINS=http://localhost:3000
MAX_UPLOAD_MB=5
```

`frontend/.env.local`:

```
NEXT_PUBLIC_API_URL=http://localhost:8000
```

Neon gives a URL that starts with `postgresql://`. For SQLAlchemy with psycopg 3, change the start to `postgresql+psycopg://`.

### 3.5 Folder layout

```
backend/
  app/
    main.py          FastAPI app, CORS, routers; loads spaCy and the skill matcher at startup
    config.py        settings read from the environment (pydantic-settings)
    db.py            engine, session, Base
    models.py        the six tables
    schemas.py       Pydantic request and response models
    security.py      password hashing, JWT, get_current_user
    routers/         auth, me, resumes, jobs, match, applications, stats
    services/        extract, sections, skills, scoring, ats, suggestions, stats
  alembic/
  data/skills.csv    seed list of skills
  scripts/           seed_skills.py, seed_demo.py, evaluate.py
  tests/             test_*.py and fixtures/
frontend/src/
  app/               one folder per page
  components/        ScoreGauge, SkillChips, KanbanBoard, ...
  lib/api.ts         fetch wrapper: base URL, token, 401 sends the user to /login
docs/
```

## 4. What to prepare

Start these now; they run alongside the coding.

| Item | Needed by | Notes |
|---|---|---|
| Skills list: about 300 IT skills in `backend/data/skills.csv`, columns `name,aliases,category`, aliases separated by `\|` | M2 | Sources: the Stack Overflow Developer Survey technology lists, O*NET "Hot Technologies", and the skills named in 30–50 real Malaysian job posts (JobStreet, LinkedIn, Hiredly). Include the hard cases from Review Focus 1. |
| 25 or more real job descriptions, pasted as text | M2 tests, M5 evaluation | Copy them by hand; scraping is out of scope. |
| 20 resume–JD pairs, each rated 1–5 by hand | M5 | Write the ratings down before you ever run the scorer, so the scores cannot sway you. Use your own resume versions, or friends' with their consent and with name, phone, email and IC number removed. Keep them in `backend/data/eval/`, which git ignores. |
| Test fixture files | M1 | A 1-page text PDF, a 2-page text PDF, a DOCX, a scanned PDF (print a page to an image, then to PDF), a two-column template PDF, a PDF with a table, a file over 5 MB, a `.txt` file renamed to `.pdf`, and a password-protected PDF. Use only fictional people. |
| Wireframes for Match Result and Tracker, at 360 px and desktop | M2, M3 | On paper or in Figma. These two pages carry the demo. |
| Demo persona: a fictional fresh graduate's resume and 8–10 applications across all five stages | M3 | Makes the dashboard and tracker look real in screenshots. |
| Privacy note text | M4 | What is stored, that bullets and pasted job posts go to Google Gemini, and how to delete everything. |
| Weekly time budget | Now | Estimate: "3 weeks of focused work" means about 25–30 hours a week. With less time, move the dates and keep the order. |

## 5. Milestones

Each milestone ends with something you can demo. Write its task plan before it starts.

### M1: Foundation, auth, resume parsing (Week 1: Dec 28 – Jan 3)

Requirements: FR-01, FR-02, FR-04, FR-05, NFR-02, NFR-03, NFR-04, NFR-07.

Backend
- [ ] `config.py`, `db.py`, and all six tables in `models.py`, including G1, G3, G6 and G11; first Alembic migration. Store `stage` as a non-native SQLAlchemy `Enum`, so it works on SQLite and Postgres.
- [ ] `security.py`: `hash_password`, `verify_password`, `create_access_token(user_id)` with 24-hour expiry, and the `get_current_user` dependency. Passwords are 8–64 characters, which keeps them under bcrypt's 72-byte limit.
- [ ] `POST /auth/register` (duplicate email → 409) and `POST /auth/login` (form fields `username` = email and `password`; wrong details → 401).
- [ ] `GET /me`, moved here from M4: the frontend needs it to check a stored token.
- [ ] `services/extract.py`: `extract_text(data: bytes, filename: str) -> str`. Check the file's first bytes (`%PDF` for PDF, `PK` for DOCX), not only the extension. Raise a scanned-file error when the text averages fewer than 50 characters a page.
- [ ] `services/sections.py`: `detect_sections(text: str) -> dict[str, str]` with keys `skills`, `education`, `experience`, `projects`. Recognise heading variants such as "Technical Skills", "Work Experience", "Employment History", "Academic Background" and "Personal Projects".
- [ ] `POST /resumes`, `GET /resumes`, `DELETE /resumes/{id}`. Another user's id returns 404, not 403, so the API does not reveal that the item exists.
- [ ] `GET /health`, for Render and the keep-alive ping.
- [ ] Tests: extraction for each fixture file; section detection; auth errors; expired token → 401; user B cannot read or delete user A's resume; Review Focus 3, 4 (resume part) and 5.

Frontend
- [ ] App shell with navigation and a Log out button, `lib/api.ts`, an auth context, and a guard on logged-in pages.
- [ ] Register and Log in pages with an error message under each field.
- [ ] My Resumes: upload (also check type and 5 MB in the browser), list, delete with a confirm step, and the detected sections.

Done when: you can register, log in, upload a PDF and see its sections; the scanned PDF shows the clear message; `pytest` passes.

### M2: Skills, job descriptions, matching (Week 2: Jan 4–10)

Requirements: FR-07, FR-08, FR-09, FR-10, FR-11 (backend part).

Backend
- [ ] `scripts/seed_skills.py` loads `skills.csv` into the `skills` table.
- [ ] `services/skills.py`: at startup, build a spaCy `PhraseMatcher(attr="LOWER")` from skill names and aliases. `extract_skills(text: str) -> list[str]` returns canonical names, sorted and without duplicates. Short skills that are also common words (Go, R, C) go in a second matcher with `attr="ORTH"`, which is case-sensitive. Fill `resumes.skills` on upload.
- [ ] `services/scoring.py`: `clean_text`, `keyword_score`, `similarity_score` (TF-IDF with `ngram_range=(1, 2)`), `section_score`, and `total_score`, which applies the formula and G5 and rounds to a whole number from 0 to 100.
- [ ] `POST /jobs`, `GET /jobs/{id}`, `POST /match`, `GET /match/{id}`.
- [ ] Tests: aliases ("ReactJS" and "React.js" → React; "JS" and "ECMAScript" → JavaScript); Review Focus 1 and 2; the formula on fixed inputs; a resume with every JD skill and all four sections → keyword 1.0 and section 1.0; `POST /match` on the 2-page fixture in under 3 seconds; ownership checks on jobs and matches.

Frontend
- [ ] New Match: JD form (title, company, location, link, text), resume picker, and an Analyse button with a loading state.
- [ ] Match Result: score gauge (Recharts `RadialBarChart`), the three part scores, matched and missing skill chips side by side, and a "Save as application" button (connected in M3).

Done when: you paste a JD, pick a resume and get a score with skill chips in under 3 seconds locally.

### M3: Tracker and first deploy (Week 3: Jan 11–17), the MVP

Requirements: FR-14, FR-15, FR-16. At the end, all 11 Must requirements are live.

Backend
- [ ] `POST /applications`, `GET /applications`, `GET /applications/{id}` (G2), `PATCH /applications/{id}`, `DELETE /applications/{id}`. PATCH accepts only the five stages and sets `responded` (G3).

Frontend
- [ ] Landing page: what JobMatch does, a sample score, Sign up and Log in buttons.
- [ ] "Waking the server…" notice in `lib/api.ts` when a request takes more than 3 seconds (G8).
- [ ] "Save as application" on Match Result.
- [ ] Tracker: five columns; cards dragged with dnd-kit; the card moves at once and moves back if the PATCH fails. At 360 px the columns scroll sideways. Each card also has a "Move to…" menu for keyboard and touch users.
- [ ] Application Detail: job info, match score, date applied, contact, notes.

Deploy
- [ ] Neon: run `alembic upgrade head` against `main`, then `seed_skills.py`.
- [ ] Render web service: root directory `backend`, build command `pip install -r requirements.txt`, start command `uvicorn app.main:app --host 0.0.0.0 --port $PORT`. Add the variables from 3.4, and set `PYTHON_VERSION` to the version that `python --version` shows on your PC.
- [ ] Vercel: root directory `frontend`, `NEXT_PUBLIC_API_URL` set to the Render URL. Then set `CORS_ORIGINS` on Render to the Vercel URL.
- [ ] Run `seed_demo.py` to create the demo account (G10).
- [ ] Test the whole flow on the live links, on your phone as well.

Done when: someone with only the Vercel link can log in as the demo user, analyse a JD and drag a card.

### M4: Should items (Week 4: Jan 18–24)

Requirements: FR-03, FR-06, FR-11 (page part), FR-12, FR-17, FR-18, FR-19, NFR-05, and D10 (job autofill).

- [ ] `PUT /me`, `DELETE /me`. Settings page with profile, target role, privacy note, and delete account (the user types their email to confirm).
- [ ] `PATCH /resumes/{id}` to rename and set the default. Allow one default per user with a partial unique index on `(user_id) WHERE is_default`, which works on SQLite and Postgres.
- [ ] Score breakdown on Match Result.
- [ ] `services/suggestions.py` and `POST /match/{id}/suggestions`. Send only experience and project bullets and the missing skills (G9). Ask Gemini for JSON: `[{original, rewritten, added_keywords}]`. Put the spec's honesty rule in the prompt word for word. Time out after 15 seconds. On failure return 502 with a friendly message; the match result still shows. Save the result in `match_results.suggestions`. Allow 10 requests per user per day, to protect the free quota.
- [ ] Job autofill (D10): **moved to M3 Task 12 on Dec 23, with link import added; see the M3 plan.** Original note: `services/job_extract.py` and `POST /jobs/extract`, body `{text}` of up to 20,000 characters. Ask Gemini for JSON `{title, company, location, url, description}`. The prompt says to copy only what the text states, leave a field empty when the post does not say it, and never guess. `description` is the job post itself, without the site's menus, footers and "similar jobs". Nothing is saved: the endpoint only returns the fields. Send only the pasted text, never resume data. Time out after 15 seconds; on failure return 502 with a friendly message, and the form keeps what the user typed. Allow 30 requests per user per day. On New match, add a "Paste the whole job post" box with a "Fill in the details" button above the fields. The filled fields stay editable, and the user checks them before pressing Analyse.
- [ ] Follow-up date on Application Detail. The dashboard lists follow-ups due from today to today + 3 days, counting dates in Asia/Kuala_Lumpur time.
- [ ] `GET /applications?stage=&company=&from=&to=`, with a search and filter bar on Tracker.
- [ ] `GET /stats`: totals per stage, response rate (G3), average match score. Dashboard page, with an empty state for new users.
- [ ] Tests: suggestions with Gemini mocked (success, timeout, invalid JSON); job autofill with Gemini mocked (success, a field the post does not state comes back empty, timeout, invalid JSON, text over 20,000 characters gives 422); stats on a fixed set of applications; account delete leaves no rows behind (Review Focus 4).
- [ ] Added Dec 26, after reviewing a similar Malaysian product (ideas only; none of its name, copy or layout): the user ticks which missing skills they have before Gemini rewrites bullets, and Gemini writes `[add number]` instead of inventing a fact; the dashboard adds offer rate and "interview to offer" (a separate interview rate would equal the spec's response rate), a "Needs attention" list (follow-ups due, overdue follow-ups, applications with no change for 14 days), and results per resume version. Detail: [the M4 plan](2026-12-26-m4-should-items.md).

### M5: Could items and quality (Week 5: Jan 25–31)

Requirements: FR-13, FR-20, FR-21, and checks for NFR-01, NFR-06, NFR-08, NFR-09.

- [ ] `services/ats.py`, run at upload (G11): PDF page count, images (`page.images`), tables (`page.find_tables()`), missing sections. For DOCX use `doc.tables` and `doc.inline_shapes`; DOCX files have no reliable page count, so show "n/a".
- [ ] Added Dec 26: Malaysian resume details in the same check. Note whether the resume states a CGPA, a MUET band and SPM or STPM results, and warn when it shows an IC number, race, religion or age, which Malaysian employers do not need and PDPA 2010 favours leaving out.
- [ ] Weekly counts in `GET /stats`, and a bar chart on the Dashboard.
- [ ] `GET /applications/export`: CSV through `StreamingResponse`, with an Export button on Settings. Put a `'` before any cell that starts with `=`, `+`, `-` or `@`, so a spreadsheet does not run it as a formula.
- [ ] `scripts/evaluate.py`: score the 20 pairs and report the Spearman correlation with your ratings and "agreed on X of 20". Fix the agreement bands before you run it: rating 1–2 means a score under 50, rating 3 means 50–69, rating 4–5 means 70 or more. Try other weights in steps of 0.1 that sum to 1, and settle G7. With only 20 pairs, tuned weights partly fit these pairs, so report the default weights' result next to the tuned one.
- [ ] Quality pass: every page at 360 px; Chrome, Edge and Firefox; an error message on every form; Jest tests for ScoreGauge, SkillChips and the Kanban move; Lighthouse on Landing and Dashboard.

### M6: Portfolio (Week 6: Feb 1–7)

- [ ] README: problem, features, architecture diagram, screenshots, setup in under 10 steps, the evaluation write-up, live links, and the demo login.
- [ ] A 60–90 second demo video: upload → analyse → suggestions → save → drag to Interview → dashboard.
- [ ] Portfolio card, and the resume bullets with the real "X of 20".
### M7: Chrome extension (optional, after M6)

Requirements: FR-22, D11.

- [ ] Manifest V3 extension in `extension/`, with only the `activeTab`, `scripting` and `storage` permissions and no host permissions, so it can read only the tab the user clicks it on.
- [ ] On click, read the page's `<script type="application/ld+json">` blocks and take the first `JobPosting`: `title`, `hiringOrganization.name`, the `jobLocation` address, `description` (HTML turned into text) and the page URL. A page without one sends the user's selected text, or else the page's visible text cut to 20,000 characters, to `POST /jobs/extract` (D10).
- [ ] Popup: log in with `POST /auth/login` and keep the token in `chrome.storage.local`; pick a resume (`GET /resumes`, the default selected); show the fields for a quick check; "Save and match" calls `POST /jobs`, `POST /match` and `POST /applications` with stage `saved`, then shows the score and a link to the Match Result page.
- [ ] Backend: add `chrome-extension://<extension id>` to `CORS_ORIGINS`. Fix the extension ID with a `key` in `manifest.json`, so the unpacked and the Chrome Web Store builds share one origin.
- [ ] Tests: JSON-LD reading on saved copies of three job pages (one with `JobPosting`, one with several JSON-LD blocks, one with none), and the popup's save flow with the API mocked.
- [ ] Load it unpacked for the demo; publishing to the Chrome Web Store is optional (section 3.2).

### M8: Ideas from the Dec 26 review (optional, after M7)

Chosen by the user on Dec 26 from a review of a similar Malaysian product. Outside the spec's requirements; plan them only after M7.

- [ ] AI follow-up drafts: for an application on the "Needs attention" list, Gemini drafts a short, polite follow-up email for that job. The user edits it and copies it, or opens it in their own email app with a `mailto:` link. JobMatch never sends email. Counts against a daily limit like suggestions.
- [ ] Job source tracking: `applications.source` (LinkedIn, JobStreet, Indeed, MYFutureJobs, referral, company site, other), set on save and editable on Application detail, with applications and response rate per source on the Dashboard. The extension (M7) fills it from the page's site.

## 6. Next step

Write the M1 task plan (`docs/superpowers/plans/YYYY-MM-DD-m1-foundation.md`) with the exact tests and function signatures, then start coding.
