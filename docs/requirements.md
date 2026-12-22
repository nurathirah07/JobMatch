# JobMatch: Resume–JD Matcher & Application Tracker

System requirements · Dec 20, 2026 · @athirah

> The original document had two diagrams (architecture and milestone timeline). They were not included in this copy.

## Overview

JobMatch is a web app that scores how well a resume fits a job description, shows the missing keywords, and tracks every job application on one board. Python does the text analysis and matching; JavaScript runs the interface.

**Problem.** Fresh graduates send many applications, and Applicant Tracking Systems (ATS) often filter resumes by keywords before a person reads them. Applicants rarely know which keywords they are missing, and they lose track of where each application stands.

### Objectives

1. Give a match score from 0 to 100 for a resume against a job description.
2. List matched and missing skills so the user knows what to add.
3. Suggest stronger resume bullet points with AI.
4. Track applications from saved to offer on a Kanban board, with follow-up reminders.
5. Show simple job-hunt statistics, such as response rate and average match score.

**Target users.** Job seekers, especially fresh IT graduates. There is one role: User. Each user sees only their own data.

**In scope:** resume upload and parsing, JD analysis, match scoring, AI suggestions, application tracker, dashboard, CSV export.

**Out of scope:** applying to jobs automatically, scraping job sites in bulk, recruiter or employer accounts, and payments.

## Tech stack

The frontend is Next.js, the backend is a Python FastAPI service, and both share one PostgreSQL database through the API.

| Layer | Technology | Used for |
|---|---|---|
| Frontend (JavaScript) | Next.js (React), Tailwind CSS | Pages, forms, Kanban board, dashboard |
| Charts and drag-and-drop | Recharts, dnd-kit | Score gauge, stats charts, moving cards between stages |
| Backend (Python) | FastAPI, Pydantic, SQLAlchemy | REST API, validation, database access |
| Text extraction | pdfplumber, python-docx | Reading text from PDF and Word resumes |
| NLP and matching | spaCy, scikit-learn | Skill extraction, TF-IDF similarity, scoring |
| AI suggestions | Google Gemini API | Rewriting weak resume bullets |
| Database | PostgreSQL (Neon or Supabase); SQLite for local dev | Users, resumes, jobs, matches, applications |
| Auth | JWT tokens, bcrypt password hashing | Login sessions and protected routes |
| Testing | pytest (backend), Jest (frontend) | Unit tests for parsing, scoring and API |
| Deployment | Vercel (frontend), Render (backend) | Live demo links for the portfolio |
| Optional extension | Chrome extension (Manifest V3, JavaScript) | Saving a job post from a job site in one click |

The browser never calls Gemini or the database directly: every request goes through FastAPI, which keeps API keys and other users' data on the server.

## Functional requirements

The system has 22 functional requirements across 8 modules; the 11 marked Must make up the minimum viable product (MVP).

| ID | Module | Requirement | Priority |
|---|---|---|---|
| FR-01 | Account | User can register with name, email and password. | Must |
| FR-02 | Account | User can log in and log out; protected pages need a valid token. | Must |
| FR-03 | Account | User can edit a profile with target job title and key skills. | Should |
| FR-04 | Resume | User can upload a resume as PDF or DOCX, up to 5 MB. | Must |
| FR-05 | Resume | System extracts the resume text and detects sections: skills, education, experience, projects. | Must |
| FR-06 | Resume | User can keep several resume versions and set one as default. | Should |
| FR-07 | Job description | User can paste a job description and enter title, company, location and link. | Must |
| FR-08 | Job description | System extracts the required skills and keywords from the job description. | Must |
| FR-09 | Matching | System calculates a match score from 0 to 100 for a chosen resume and job. | Must |
| FR-10 | Matching | System lists matched skills and missing skills side by side. | Must |
| FR-11 | Matching | System shows a score breakdown for skills, overall text similarity and section completeness. | Should |
| FR-12 | Matching | User can request AI suggestions that rewrite resume bullets to include missing keywords honestly. | Should |
| FR-13 | Matching | System runs an ATS format check: missing sections, images or tables, page count. | Could |
| FR-14 | Tracker | User can save a job as an application linked to its job description, resume version and match score. | Must |
| FR-15 | Tracker | User can move applications between stages on a Kanban board: Saved, Applied, Interview, Offer, Rejected. | Must |
| FR-16 | Tracker | User can record the date applied, contact person and notes for each application. | Must |
| FR-17 | Tracker | User can set a follow-up date; the dashboard lists follow-ups due within 3 days. | Should |
| FR-18 | Tracker | User can search and filter applications by company, stage and date. | Should |
| FR-19 | Dashboard | System shows totals per stage, response rate and average match score. | Should |
| FR-20 | Dashboard | System charts applications sent per week. | Could |
| FR-21 | Export | User can export all applications to a CSV file. | Could |
| FR-22 | Extension | User can save a job post from a job site page to the tracker through a Chrome extension. | Could |

Response rate = applications that reached Interview or Offer, divided by all applications at Applied or later.

## Non-functional requirements

The system must return a match result within 3 seconds and keep each user's resumes private.

| ID | Category | Requirement |
|---|---|---|
| NFR-01 | Performance | A match result for a 2-page resume returns within 3 seconds; pages load within 2 seconds. |
| NFR-02 | Security | Passwords are hashed with bcrypt; tokens expire after 24 hours. |
| NFR-03 | Security | Every API query filters by the logged-in user, so no user can open another user's resume or applications. |
| NFR-04 | Security | Uploads accept only PDF and DOCX under 5 MB; API keys stay in environment variables, never in the repository. |
| NFR-05 | Privacy | User can delete a resume or the whole account, which removes all stored data, in line with Malaysia's Personal Data Protection Act 2010. |
| NFR-06 | Usability | Layout works from 360 px phone width to desktop; every form shows clear error messages. |
| NFR-07 | Reliability | A scanned or image-only PDF shows a clear message asking for a text-based file instead of a wrong score. |
| NFR-08 | Maintainability | Parsing, scoring and API routes have unit tests; the README explains setup in under 10 steps. |
| NFR-09 | Compatibility | Works on the latest Chrome, Edge and Firefox. |

## Data model

Six tables hold the data; every table except skills links back to users.

| Table | Key fields | Relationships |
|---|---|---|
| users | id, name, email (unique), password_hash, target_role, created_at | Has many resumes, job_descriptions, applications |
| resumes | id, user_id, label, file_name, raw_text, sections (JSON), skills (JSON), is_default, uploaded_at | Belongs to user; used by match_results |
| job_descriptions | id, user_id, title, company, location, url, raw_text, skills (JSON), created_at | Belongs to user; used by match_results and applications |
| match_results | id, resume_id, job_id, total_score, keyword_score, similarity_score, section_score, matched (JSON), missing (JSON), suggestions (JSON), created_at | Links one resume to one job |
| applications | id, user_id, job_id, resume_id, match_id, stage, date_applied, follow_up_date, contact_name, notes, updated_at | Belongs to user; points to its job, resume and match |
| skills | id, name, aliases (JSON), category | Reference list for skill extraction, e.g. "JS" and "ECMAScript" map to JavaScript |

`stage` takes one of five values: saved, applied, interview, offer, rejected. Skills and match details are stored as JSON so the parser can change without new columns.

## API endpoints

The FastAPI backend exposes 20 REST endpoints; all except register and login need a Bearer token. FastAPI generates interactive docs at /docs automatically.

| Method | Endpoint | Purpose | FR |
|---|---|---|---|
| POST | /auth/register | Create an account | FR-01 |
| POST | /auth/login | Return a JWT token | FR-02 |
| GET | /me | Get the current user's profile | FR-03 |
| PUT | /me | Update profile | FR-03 |
| DELETE | /me | Delete account and all data | NFR-05 |
| POST | /resumes | Upload a resume file, parse it, return sections and skills | FR-04, FR-05 |
| GET | /resumes | List the user's resumes | FR-06 |
| PATCH | /resumes/{id} | Rename or set as default | FR-06 |
| DELETE | /resumes/{id} | Delete a resume | NFR-05 |
| POST | /jobs | Save a job description and extract its skills | FR-07, FR-08 |
| GET | /jobs/{id} | Get one job description | FR-07 |
| POST | /match | Score a resume against a job (body: resume_id, job_id) | FR-09 to FR-11 |
| GET | /match/{id} | Get a saved match result | FR-10 |
| POST | /match/{id}/suggestions | Generate AI bullet suggestions with Gemini | FR-12 |
| GET | /applications | List applications, with filters for stage, company and date | FR-18 |
| POST | /applications | Create an application | FR-14, FR-16 |
| PATCH | /applications/{id} | Change stage, notes or follow-up date | FR-15 to FR-17 |
| DELETE | /applications/{id} | Delete an application | FR-14 |
| GET | /stats | Totals per stage, response rate, average score, weekly counts | FR-19, FR-20 |
| GET | /applications/export | Download all applications as CSV | FR-21 |

## Matching logic

The match score is a weighted mix of three parts, with skill coverage carrying the most weight because that is what ATS keyword filters check.

1. **Extract text.** pdfplumber reads PDFs and python-docx reads Word files. If almost no text comes out, the file is probably scanned, so the system stops and asks for a text-based file (NFR-07).
2. **Clean the text.** Lowercase it, remove stop words and punctuation, and lemmatise with spaCy so "developed" and "developing" count as the same word.
3. **Find sections.** Detect headings such as Skills, Education, Experience and Projects with simple rules.
4. **Extract skills.** Match words and phrases against the skills table with spaCy's PhraseMatcher, using aliases so "ReactJS" and "React.js" both count as React. Start with about 300 common IT skills.
5. **Score the three parts.**
   - Keyword score: JD skills found in the resume, divided by all JD skills.
   - Similarity score: TF-IDF cosine similarity between the full resume text and the full JD text (scikit-learn).
   - Section score: share of the four expected sections the resume has.
6. **Combine** and return the total, the three part scores, and the matched and missing skill lists.

Total = 100 × (0.6 × Keyword + 0.3 × Similarity + 0.1 × Section)

The weights are a starting point. To tune them, collect about 20 real resume and job pairs, rate each fit by hand from 1 to 5, and check how well the scores agree with your ratings. Write this up in the README: it shows ML evaluation skills, not just coding.

The Gemini prompt for suggestions must say to rewrite only experience the user really has and never invent skills.

## Screens

The app needs 9 pages; the Match Result page and the Tracker board are the two to polish most, because they appear in demos and screenshots.

| Page | What it shows |
|---|---|
| Landing | What JobMatch does, a sample score, Sign up and Log in buttons |
| Register / Log in | Account forms with validation messages |
| Dashboard | Stage totals, response rate, average match score, weekly chart, follow-ups due soon |
| My Resumes | Uploaded versions, default badge, detected skills, upload and delete |
| New Match | Paste a job description, pick a resume, press Analyse |
| Match Result | Score gauge, part scores, matched and missing skill chips, AI suggestions, Save as application |
| Tracker | Kanban board with 5 stage columns; drag cards between stages |
| Application Detail | Job info, match score, dates, contact, notes, follow-up date |
| Settings | Profile, target role, export CSV, delete account |

## MVP scope and milestones

The MVP covers the 11 Must requirements and can go live in 3 weeks of focused work; the Should and Could items follow in weeks 4 and 5.

Deploy at the end of week 3 even if extras are unfinished, so a working link is ready for applications. The Chrome extension (FR-22) is optional and can come after week 5.

## Resume and portfolio deliverables

The project counts on a resume only when a recruiter can open it live, read the code and see a measured result.

Sample resume bullets (fill in the real numbers once tested):

- Built JobMatch, a full-stack resume–job matching app with a Next.js frontend and a Python FastAPI backend, deployed on Vercel and Render.
- Developed an NLP scoring engine (spaCy, scikit-learn TF-IDF) that scores resumes against job descriptions; scores agreed with manual ratings on X of 20 test pairs.
- Integrated the Gemini API to suggest keyword-aligned resume bullets, and built a drag-and-drop application tracker with JWT authentication.

### Checklist

- [ ] Public GitHub repository with a clear README: problem, features, architecture diagram, screenshots, setup steps
- [ ] Live demo links for frontend and API, plus a demo account so recruiters can try it without signing up
- [ ] A 60 to 90 second screen-recorded demo video
- [ ] Unit tests passing for parsing, scoring and main API routes
- [ ] Project card on the portfolio website linking to the demo, repo and video
- [ ] Short write-up of the score evaluation (the 20 test pairs) in the README
