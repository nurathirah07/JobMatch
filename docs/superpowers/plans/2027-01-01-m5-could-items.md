# M5: Could Items and Quality — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each uploaded resume gets a format check (pages, images, tables, missing sections, and the Malaysian details employers look for or should not see); the Dashboard charts applications sent per week; Settings exports every application to CSV; a script measures how well the score agrees with hand ratings on 20 real pairs; and every page passes a quality pass on three browsers and at 360 px.

**Architecture:** Part A is backend: a new `services/ats.py` run at upload and stored in the existing `resumes.ats` column, weekly counts in `GET /stats`, `GET /applications/export`, and `scripts/evaluate.py`. Part B is frontend: a Format check section on the resume page, a weekly bar chart on the Dashboard, and an Export section on Settings. Part C is the quality pass, the evaluation run on the user's pairs, and the deploy.

**Tech Stack:** Everything M1–M4 installed. Recharts (in `package.json` since M1, unused until now) draws the chart. No new packages in the repo. The quality pass downloads two tools outside it (V11).

**Spec:** [docs/requirements.md](../../requirements.md) (FR-13, FR-20, FR-21, NFR-01, NFR-06, NFR-08, NFR-09). Roadmap: [2026-12-22-jobmatch-roadmap.md](2026-12-22-jobmatch-roadmap.md) (G7, G11, M5 section, including the Malaysian resume details added Dec 26). Design rules: [frontend/DESIGN.md](../../../frontend/DESIGN.md).

**Builds on:** branch `m4-should-items`. M4's Task 14 (deploy) waits on the user; M5's deploy (Task 11) follows it.

## Decisions made for this plan

Change any of these before execution starts.

| # | Decision | Why | Cost if wrong |
|---|---|---|---|
| V1 | The format check stores facts, not sentences, in `resumes.ats` (JSON, in the schema since the first migration, G11): `file_type`, `pages`, `images`, `tables`, `missing_sections`, `has_cgpa`, `has_muet`, `has_spm_stpm`, `personal`. The page writes the words. Only `GET /resumes/{id}` returns it. | The copy can change without touching stored rows. The list page does not need it. | None. |
| V2 | Warnings: more than 2 pages; any image; any table; each missing section; each kind of personal detail found. DOCX has no reliable page count, so `pages` is null and shows "n/a". | Fresh graduates are advised to keep to 1–2 pages; ATS parsers skip images and can read tables out of order. | Copy and one number. |
| V3 | Malaysian details: CGPA when "CGPA" or "GPA" appears next to a number from 0.00 to 4.00; MUET when "MUET" appears; SPM/STPM when "SPM", "STPM" or "Sijil Pelajaran Malaysia" appears. Personal details are found by their labels only ("Race:", "Bangsa:", "Religion:", "Agama:", "Age:", "Umur:", "Date of birth:", "DOB:", "Tarikh lahir:") plus a MyKad number: 12 digits, with or without the dashes of `YYMMDD-PB-###G`, whose first six form a real date and whose place-of-birth code is `01`–`99`, or any 12-digit number on a line with an IC label ("IC", "NRIC", "I/C", "MyKad"). | Label-based detection does not flag "Malay" or "Chinese" in a Languages line. PDPA 2010 favours leaving these out. | A resume that states race without a label is not flagged. |
| V4 | Resumes uploaded before M5 have no report: the page says "Upload this resume again to run the format check." The demo resumes are built from text, so `seed_demo` stores the text facts with `pages`, `images` and `tables` null, shown as "Not checked". | D7: the original files were not kept. No invented facts. | Demo visitors see three "Not checked" rows. |
| V5 | Weekly counts: the last 8 Malaysian weeks, Monday to Sunday, ending with the current week, oldest first. An application counts in the week of its `date_applied` when its stage is not `saved`. Empty weeks are 0. | FR-20 says "applications sent per week"; `date_applied` is the send date. | One constant. |
| V6 | The chart is a Recharts bar chart in the accent colour, with the same numbers in a visually hidden table for screen readers and tests. With no application sent in the 8 weeks, the chart is replaced by "No applications sent in the last 8 weeks." Follow the `dataviz` skill before writing it. | Recharts is the spec's chart library; an SVG alone is not readable by a screen reader. | None. |
| V7 | CSV: UTF-8 with a byte order mark (so Excel shows Malay and Chinese names correctly), one header row, newest `updated_at` first, dates as `YYYY-MM-DD`, an empty score when there is no match. File name `jobmatch-applications-YYYY-MM-DD.csv` (Malaysian today). A cell starting with `=`, `+`, `-`, `@`, a tab or a carriage return gets a leading `'`. | The roadmap names the first four; OWASP adds tab and carriage return. | A `-` at the start of a note shows with a `'` in the spreadsheet. |
| V8 | The Export button downloads with `fetch` and a Blob, because the login token travels in a header and a plain link cannot carry it. | D4 keeps the token out of cookies and URLs. | None. |
| V9 | Evaluation data lives in `backend/data/eval/` (already in `.gitignore`): `ratings.csv` with columns `pair,rating` (1–5), and one folder per pair holding `resume.pdf`, `resume.docx` or `resume.txt`, and `job.txt`. The script writes only numbers and pair names, to the terminal and to `backend/data/eval/results.md`, never resume or job text. | Real resumes hold personal data (PDPA) and must never reach the public repo. | None. |
| V10 | The script reports, for three similarity versions (G7): `pair` (today's: TF-IDF fitted on the pair), `background` (IDF fitted on every job text in the evaluation set plus the pair) and `rescaled` (`min(1, pair ÷ 0.4)`, 0.4 being the top of G7's observed range). For each: Spearman's rho with the ratings and "agreed on X of N" with the default weights, then the best weights from the 66 combinations in steps of 0.1 that sum to 1. Best = most agreements, then highest rho, then closest to the default. The default result is always printed next to the tuned one. | The roadmap's method. With 20 pairs a tuned result partly fits these pairs, so the default stays visible. | None: the user decides from the numbers. |
| V11 | Quality pass tools, downloaded outside the repo and not added to `package.json`: Playwright's Firefox build (`npx playwright-core install firefox`, about 100 MB, once) beside the Chrome and Edge already on the PC; and `npx lighthouse@12` for Lighthouse. | Playwright cannot drive an ordinary Firefox. Lighthouse is a one-off check. | Two downloads. |
| V12 | The roadmap's "Jest tests for ScoreGauge, SkillChips and the Kanban move" already exist under M2 and M3's names: `ScoreLine` and `SkillsRoute` in `match.test.tsx`, the Move to tests in `tracker.test.tsx`, and `stageFromDrop` and `moveTo` in `board.test.ts`. Task 9 checks them and adds only what is missing. | No duplicate tests. | None. |
| V13 | No migration in M5. | `resumes.ats` exists already. | None. |
| V14 | NFR-01 is checked two ways: a pytest that scores a 2-page resume in under 3 seconds locally, and the live timing in Task 11. Lighthouse checks the 2-second page load on the local production build, not on the sleeping free server. | The free server's wake-up is G8, not a code fault. | None. |
| V15 | Local checks run on SQLite, as M4's U15: `DATABASE_URL=sqlite:///./jobmatch.db` for every local server, `alembic` and seed command. Neon is touched only in Task 11. | `backend/.env` points at the live database. | None. |

## Global Constraints

Still in force from M1–M4:
- Python 3.12 in `backend/.venv` (run `backend\.venv\Scripts\python.exe`). Never the PC's default Python.
- Every API query filters by the logged-in user (NFR-03). Another user's item returns 404 with the same body as a missing one.
- Error bodies are `{"detail": "<one sentence>"}`. Every user-facing message quoted in this plan is exact copy.
- "Today" is `app.clock.today()` (Asia/Kuala_Lumpur). Dates travel as `YYYY-MM-DD` and show as "11 Jan 2027".
- Layout works from 360 px to desktop (NFR-06). Pages load within 2 seconds (NFR-01).
- Before writing Next.js code, read the matching page in `frontend/node_modules/next/dist/docs/`.
- UI follows `frontend/DESIGN.md`. Resume text is rendered as plain text.
- The user may run uvicorn on 8000 and Next on 3000. Use 8001 and 3001 for your own servers and stop only those.
- Never print a connection string, password or API key. Test data is fictional, with emails at `example.com`. Never read `backend/data/eval/` contents into the conversation beyond the script's numeric output.
- Before Task 6, the first task that changes a screen, run `ui-consistency:finding-patterns` for the three regions this plan changes (resume page section, Dashboard section, Settings section). Each screen task ends with `ui-consistency:verifying` by a separate agent and `audit_ui` (taste MCP).

Not in M5: the README write-up, demo video and portfolio card (M6); the Chrome extension (M7); follow-up drafts and job sources (M8); M4's deferred minors.

## Review Focus

1. **A cell that starts a formula** (`=HYPERLINK(...)`, `+60 12…`, `-5`, `@SUM`, a leading tab) in a company, title, contact or note. Expect a leading `'` in that cell and nothing else changed. Test: Task 3.
2. **A Languages line listing "Malay, English, Chinese"** or a bullet with a 12-digit order number. Expect no race warning and no IC warning. Test: Task 1.
3. **An application applied on a Sunday night in Kuala Lumpur** (still Saturday in UTC) and one applied 8 weeks ago. Expect the first in the current week's count under Malaysian days, the second outside the 8 weeks. Test: Task 2.
4. **Another user's applications in the export.** Expect none. Test: Task 3.
5. **An evaluation folder with a missing `job.txt`, a rating of 6, or a pair listed twice.** Expect the script to stop with one line naming the pair and the problem, before scoring anything. Test: Task 4.

---

## Part A: backend

### Task 1: Format check at upload

**Files:**
- Create: `backend/app/services/ats.py`, `backend/tests/test_ats.py`
- Modify: `backend/app/services/extract.py` (make `_file_type` public as `file_type`), `backend/app/routers/resumes.py`, `backend/app/schemas.py`, `backend/scripts/seed_demo.py`, `backend/tests/fixture_files.py`, `backend/tests/test_resumes_api.py`, `backend/tests/test_seed_demo.py`

**Interfaces:**
- Produces: `check_text(text: str, sections: dict[str, str]) -> dict` — the text facts: `missing_sections: list[str]` (in `SECTION_KEYS` order), `has_cgpa: bool`, `has_muet: bool`, `has_spm_stpm: bool`, `personal: list[str]` (a subset of `["ic_number", "race", "religion", "age"]`, in that order). File facts set to null and `file_type` to null.
- Produces: `check_resume(data: bytes, file_type: str, text: str, sections: dict[str, str]) -> dict` — `check_text` plus `file_type` (`"pdf"` or `"docx"`), `pages` (PDF: page count; DOCX: null), `images` (PDF: sum of `len(page.images)`; DOCX: `len(doc.inline_shapes)`), `tables` (PDF: sum of `len(page.find_tables())`; DOCX: `len(doc.tables)`).
- Produces: `AtsReport` pydantic model with those nine fields; `ResumeDetailOut.ats: AtsReport | None`.
- Fixture helpers: `pdf_with_table(lines: list[str], rows: list[list[str]]) -> bytes` (ruled grid drawn with reportlab), `pdf_with_image(lines: list[str]) -> bytes` (a small PIL image drawn on the page), `docx_with_picture(paragraphs: list[str]) -> bytes`.

- [ ] **Step 1: Write the failing tests**

```python
def test_text_pdf_has_no_images_or_tables()        # text_pdf of 1 page: pages 1, images 0, tables 0, file_type "pdf"
def test_three_page_pdf_counts_pages()              # text_pdf of 3 pages: pages 3
def test_pdf_image_and_table_are_counted()          # pdf_with_image: images 1; pdf_with_table: tables 1
def test_docx_tables_pictures_and_no_page_count()   # docx_file with table_rows and docx_with_picture: tables 1, images 1, pages None
def test_missing_sections_in_order()                # sections with only skills and education: ["experience", "projects"]
@pytest.mark.parametrize  # Malaysian details found: "CGPA: 3.62", "GPA 3.5/4.00", "MUET Band 4", "SPM (2019): 8A", "STPM", "Sijil Pelajaran Malaysia"
def test_malaysian_details_found(text, field)
def test_cgpa_needs_a_number_up_to_4()              # "CGPA club president" and "GPA 4.5" are not CGPA
@pytest.mark.parametrize  # "Race: Malay" -> race, "Bangsa: Cina" -> race, "Religion: Islam" -> religion, "Agama - Islam" -> religion,
#                           "Age: 23" -> age, "Date of birth: 1 May 2003" -> age, "IC No: 030501-14-5678" -> ic_number, "030501145678" -> ic_number
def test_personal_details_found(text, kind)
def test_languages_line_and_order_numbers_are_not_personal()  # Review Focus 2: "Languages: Malay, English, Chinese" and
#   "Shipped order 202612345678 on time" -> personal == []  (12 digits with no IC label and not YYMMDD-shaped is not an IC)
def test_upload_stores_the_report(client, make_user)          # POST /resumes with pdf_with_table -> GET /resumes/{id} has ats.tables 1
def test_list_does_not_return_the_report(client, make_user)   # GET /resumes items have no "ats" key
def test_old_resume_has_no_report(client, make_user, db_session)  # a Resume row with ats None -> GET returns "ats": null
```

And in `test_seed_demo.py`: both demo resumes have `ats` with `pages`, `images`, `tables` null and `missing_sections == []`.

- [ ] **Step 2: Run them to verify they fail**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_ats.py tests/test_resumes_api.py tests/test_seed_demo.py -q`
Expected: FAIL, `ModuleNotFoundError: app.services.ats`.

- [ ] **Step 3: Implement** `ats.py` with the regexes of V3 compiled once; `upload_resume` calls `check_resume` after `detect_sections` and stores it; `seed_demo` stores `check_text`. The upload parses the PDF a second time for images and tables; keep `extract_text` unchanged otherwise.

- [ ] **Step 4: Run the tests**

Run: `.\.venv\Scripts\python.exe -m pytest -q`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add backend
git commit -m "feat(backend): format check for uploaded resumes"
```

### Task 2: Weekly counts in `GET /stats`

**Files:**
- Modify: `backend/app/routers/stats.py`, `backend/app/schemas.py`, `backend/tests/test_stats_api.py`

**Interfaces:**
- Produces: `WeekCount {week_start: date, count: int}`; `StatsOut.weekly: list[WeekCount]`, always 8 items, oldest first, `week_start` a Monday (V5).

- [ ] **Step 1: Write the failing tests**

```python
def test_weekly_has_8_mondays_oldest_first(client, make_user)   # new user: 8 items, all count 0, each week_start a Monday,
#   the last one the Monday of today()'s week
def test_weekly_counts_sent_applications_by_date_applied(client, make_user, db_session, monkeypatch)
#   today patched to Wed 2027-01-13: applied 2027-01-11 and 2027-01-13 -> last week count 2; applied 2027-01-04 -> previous 1;
#   a saved card with date_applied 2027-01-12 -> not counted; applied 2026-11-16 (outside 8 weeks) -> not counted
def test_weekly_uses_malaysian_weeks(client, make_user, db_session, monkeypatch)  # Review Focus 3: today patched to Mon 2027-01-11,
#   an application with date_applied 2027-01-10 (Sunday) counts in the week of 2027-01-04, not 2027-01-11
```

- [ ] **Step 2: Run them to verify they fail**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_stats_api.py -q`
Expected: FAIL, `KeyError: 'weekly'`.

- [ ] **Step 3: Implement** in the same pass over the applications `read_stats` already loads; `WEEKS = 8`.

- [ ] **Step 4: Run** `.\.venv\Scripts\python.exe -m pytest -q` → all pass.

- [ ] **Step 5: Commit** — `git commit -m "feat(backend): applications sent per week"`

### Task 3: `GET /applications/export`

**Files:**
- Modify: `backend/app/routers/applications.py`, `backend/tests/test_applications_api.py`
- Create: `backend/app/services/export.py`

**Interfaces:**
- Produces: `safe_cell(value: str) -> str` (V7's leading `'`), `applications_csv(applications: list[Application]) -> Iterator[str]` (BOM first, then the header and one row per application).
- Route: `GET /applications/export`, declared before `GET /applications/{application_id}` (G2). `StreamingResponse`, `media_type="text/csv; charset=utf-8"`, `Content-Disposition: attachment; filename="jobmatch-applications-YYYY-MM-DD.csv"`.
- Columns, in order: `Company, Job title, Location, Link, Stage, Date applied, Follow-up date, Contact, Notes, Match score, Resume, Last updated`. Stage capitalised ("Interview"); Last updated as the Malaysian date.

- [ ] **Step 1: Write the failing tests**

```python
def test_export_is_a_csv_download(client, make_user)        # 200, content-type text/csv, attachment filename with today(),
#   body starts with "\ufeff" and the header row above
def test_export_rows_newest_first_with_blank_score(client, make_user)  # two applications, the newer first; one with no match has ""
@pytest.mark.parametrize("value", ["=HYPERLINK(\"http://x.example.com\")", "+60 12-345 6789", "-5 days", "@SUM(A1)", "\tlead", "\rx"])
def test_formula_cells_get_a_quote(client, make_user, value)   # Review Focus 1: value as company, title, contact and notes
#   comes back as "'" + value; a value starting with a letter is unchanged
def test_export_is_mine_only(client, make_user)              # Review Focus 4: another user's application is not in the file
def test_export_is_not_taken_as_an_id(client, make_user)     # GET /applications/export never returns the 422 of the {id} route
def test_export_needs_login(client)                          # 401 without a token
```

- [ ] **Step 2: Run them to verify they fail**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_applications_api.py -q`
Expected: FAIL, 422 on `/applications/export`.

- [ ] **Step 3: Implement** with the `csv` module writing to a `StringIO` per row.

- [ ] **Step 4: Run** `.\.venv\Scripts\python.exe -m pytest -q` → all pass.

- [ ] **Step 5: Commit** — `git commit -m "feat(backend): export applications as CSV"`

### Task 4: `scripts/evaluate.py`

**Files:**
- Create: `backend/scripts/evaluate.py`, `backend/tests/test_evaluate.py`
- Modify: `backend/app/services/scoring.py` (expose `similarity_score(resume_text, job_text, background: list[str] | None = None)`; the default call is unchanged)

**Interfaces:**
- Produces: `load_pairs(folder: Path) -> list[Pair]` (`Pair {name: str, rating: int, resume_text: str, sections: dict[str, str], job_text: str}`), raising `EvaluationError(message)` for the Review Focus 5 cases with messages `"Pair {name}: job.txt is missing."`, `"Pair {name}: no resume.pdf, resume.docx or resume.txt."`, `"Pair {name}: the rating must be 1 to 5."`, `"Pair {name} is listed twice in ratings.csv."`, `"ratings.csv is missing."`.
- Produces: `band_agrees(rating: int, total: int) -> bool` (1–2 with total < 50; 3 with 50–69; 4–5 with ≥ 70), `weight_grid() -> list[tuple[float, float, float]]` (66 triples, steps of 0.1, summing to 1), `evaluate(pairs: list[Pair]) -> Report`, `render(report: Report) -> str` (Markdown).
- CLI: `.\.venv\Scripts\python.exe -m scripts.evaluate [--folder data/eval]`. Prints the Markdown and writes it to `<folder>/results.md`. Exit code 1 with the error message on `EvaluationError`.
- Report content: number of pairs; for each similarity version (V10) rho and agreements with the default weights (0.6, 0.3, 0.1) and with the best weights; a per-pair table of name, rating, keyword, similarity (three versions), section and default total. Pair names only, never text (V9).

- [ ] **Step 1: Write the failing tests** on a temporary folder of 4 fictional `.txt` pairs built in the test.

```python
def test_weight_grid_has_66_triples_summing_to_1()
@pytest.mark.parametrize("rating, total, agrees", [(1, 49, True), (2, 50, False), (3, 50, True), (3, 69, True), (3, 70, False), (4, 70, True), (5, 69, False)])
def test_band_agrees(rating, total, agrees)
def test_load_pairs_reads_txt_pdf_and_docx(tmp_path)     # resume.pdf from text_pdf, resume.docx from docx_file, resume.txt
@pytest.mark.parametrize  # Review Focus 5: no job.txt, no resume file, rating 6, a pair listed twice, no ratings.csv
def test_load_pairs_stops_on_a_bad_folder(tmp_path, case, message)
def test_evaluate_reports_default_and_best(tmp_path)     # three versions; default weights (0.6, 0.3, 0.1) present; best agreements >= default's
def test_render_has_numbers_and_names_but_no_text(tmp_path)   # a sentence from a resume and from a job is not in render(...)
def test_cli_writes_results_md(tmp_path)                 # main(["--folder", str(tmp_path)]) returns 0 and writes results.md
```

- [ ] **Step 2: Run them to verify they fail**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_evaluate.py -q`
Expected: FAIL, `ModuleNotFoundError: scripts.evaluate`.

- [ ] **Step 3: Implement.** Spearman's rho with `scipy.stats.spearmanr` (installed with scikit-learn); with fewer than 3 pairs or constant ratings, print "n/a". Part scores are computed once per pair; totals per weight triple reuse `total_score`'s rounding.

- [ ] **Step 4: Run** `.\.venv\Scripts\python.exe -m pytest -q` → all pass.

- [ ] **Step 5: Commit** — `git commit -m "feat(backend): evaluation script for the score"`

---

## Part B: frontend

Each task adds its own types and endpoint functions in `frontend/src/lib/types.ts` and `frontend/src/lib/endpoints.ts`, with a Jest test of the request it makes.

### Task 5: UI patterns for M5

- [ ] **Step 1:** Run `ui-consistency:finding-patterns` for the three regions: a section on the resume page (reference: the Detected skills section of `ResumeView.tsx`), a section on the Dashboard (reference: "Results by resume version"), and a section on Settings (reference: "Privacy"). Write the checklist to the plan workspace as `ui-checklist-m5.md`.
- [ ] **Step 2:** Calibrate one checker for the three regions on a scratch copy with one planted difference (`ui-consistency:verifying`, calibration.md). Expected: the plant is reported.

### Task 6: Format check on the resume page

**Files:**
- Create: `frontend/src/components/FormatCheck.tsx`
- Modify: `frontend/src/components/ResumeView.tsx`, `frontend/src/components/ResumeView.test.tsx`, `frontend/src/lib/types.ts`

**Interfaces:**
- Consumes: `ResumeDetail.ats: AtsReport | null` (Task 1). Produces: `type AtsReport`.

Copy: section "Format check", after the sections and before the full text. Intro "How an applicant tracking system is likely to read this file." Rows, each a route-line stop (reached = fine, missing = warning):
- Pages: "1 page" / "2 pages"; over 2: "3 pages. Keep a graduate resume to 1 or 2 pages."; DOCX: "Pages: n/a for Word files".
- Images: none: "No images"; else "1 image. ATS software skips images, so keep no important text inside one." (plural "2 images").
- Tables: none: "No tables"; else "1 table. Some ATS software reads tables out of order. Put key details in plain lines." (plural "2 tables").
- Sections: none missing: "All four sections found"; else "Not found: Experience, Projects" (labels from `SECTION_LABELS`).
- Malaysian details, one row each: "CGPA stated" / "No CGPA found", "MUET stated" / "No MUET result found", "SPM or STPM stated" / "No SPM or STPM results found". A missing one is a muted note, not a warning.
- Personal details, one row when any is found: "Remove your IC number, race, religion and age. Employers do not need them, and PDPA 2010 favours leaving them out." listing only the kinds found, in that order, joined like "IC number and age".
- A report with `file_type` null (built from text, V4): Pages, Images and Tables each show "Not checked".
- `ats` null: only "Upload this resume again to run the format check."

- [ ] **Step 1: Write the failing tests** — each row's copy for a clean PDF report, a report with every warning, a DOCX report, a report with null file facts, and a null report.
- [ ] **Step 2: Run them to verify they fail** — `cd frontend; npx jest src/components/ResumeView` → FAIL.
- [ ] **Step 3: Implement**, laid out by the Task 5 checklist.
- [ ] **Step 4: Run** `npx jest; npm run lint` → all pass.
- [ ] **Step 5: UI check** (`ui-consistency:verifying` by the calibrated checker, then `audit_ui`) and fix what it reports.
- [ ] **Step 6: Commit** — `git commit -m "feat(frontend): format check on the resume page"`

### Task 7: Weekly chart on the Dashboard

**Files:**
- Create: `frontend/src/components/dashboard/WeeklyChart.tsx`
- Modify: `frontend/src/components/dashboard/Dashboard.tsx`, `frontend/src/components/dashboard/dashboard.test.tsx`, `frontend/src/lib/types.ts`, `frontend/jest.setup.ts` (a `ResizeObserver` stub for Recharts)

**Interfaces:**
- Consumes: `Stats.weekly` (Task 2). Produces: `type WeekCount = {week_start: string; count: number}`.

Copy: section "Applications sent per week", after "Rates and average score". Bars labelled by the week's Monday ("11 Jan"). Hidden table caption "Applications sent per week", columns "Week of", "Applications". Empty: "No applications sent in the last 8 weeks."

- [ ] **Step 0:** Load the `dataviz` skill before writing chart code (V6).
- [ ] **Step 1: Write the failing tests** — the hidden table has 8 rows with the fixture's weeks and counts; all zero shows the empty sentence and no chart.
- [ ] **Step 2: Run them to verify they fail** — `npx jest src/components/dashboard` → FAIL.
- [ ] **Step 3: Implement** with `BarChart` in a `ResponsiveContainer`, the accent colour from the theme, no animation when `prefers-reduced-motion` is set.
- [ ] **Step 4: Run** `npx jest; npm run lint; npm run build` → all pass.
- [ ] **Step 5: UI check** as in Task 6.
- [ ] **Step 6: Commit** — `git commit -m "feat(frontend): weekly applications chart"`

### Task 8: Export on Settings

**Files:**
- Modify: `frontend/src/components/settings/Settings.tsx`, `frontend/src/components/settings/settings.test.tsx`, `frontend/src/lib/api.ts`, `frontend/src/lib/api.test.ts`, `frontend/src/lib/endpoints.ts`

**Interfaces:**
- Consumes: `GET /applications/export` (Task 3). Produces: `apiDownload(path: string): Promise<{blob: Blob; filename: string}>` (the Bearer header, the filename from `Content-Disposition`, errors as `ApiError` like `apiFetch`), `exportApplications(): Promise<{blob: Blob; filename: string}>`.

Copy: section "Export", between "Profile" and "Privacy". Text "Download every application as a CSV file you can open in Excel or Google Sheets." Button (secondary) "Download CSV", loading while the request runs. A failure shows its message in an error alert.

- [ ] **Step 1: Write the failing tests** — `apiDownload` sends the token and returns the blob and the filename; a 401 becomes an `ApiError`; the button triggers a download named from the response; a failure shows the alert and re-enables the button.
- [ ] **Step 2: Run them to verify they fail** — `npx jest src/components/settings src/lib/api` → FAIL.
- [ ] **Step 3: Implement** the download with `URL.createObjectURL` and a temporary `<a download>`, revoking the URL afterwards.
- [ ] **Step 4: Run** `npx jest; npm run lint` → all pass.
- [ ] **Step 5: UI check** as in Task 6.
- [ ] **Step 6: Commit** — `git commit -m "feat(frontend): export applications from Settings"`

---

## Part C: quality, evaluation and deploy

### Task 9: Quality pass

**Files:**
- Modify: whatever the checks find, each fix with a failing test first.
- Create: `backend/tests/test_speed.py`

- [ ] **Step 1: NFR-01 speed test** — `test_two_page_match_scores_in_under_3_seconds`: `score_match` on a 2-page `text_pdf` resume's text against a 400-word job, after `warm_up()`, under 3.0 s. Run it, then `pytest -q` → all pass; commit `test(backend): match speed for a 2-page resume`.
- [ ] **Step 2: Jest coverage check (V12)** — confirm the ScoreLine, SkillsRoute, Move to and `board.test.ts` tests exist and pass. Add a test only for a gap found, and ledger what was found.
- [ ] **Step 3: Forms (NFR-06)** — for each form (Register, Log in, Upload, Rename, New match fill-in, New match Analyse, Application detail, Tracker filters, Profile, Delete account), confirm a Jest test shows a field error or an alert for a failed submit. Add a test for any form without one.
- [ ] **Step 4: Local production build on SQLite (V15)** — seed the demo, run your backend on 8001 and `next start -p 3001` built with `NEXT_PUBLIC_API_URL=http://localhost:8001`.
- [ ] **Step 5: Three browsers at 360 px and 1440 px (NFR-06, NFR-09)** — with playwright-core on Chrome (`channel: "chrome"`), Edge (`channel: "msedge"`) and Firefox (V11): log in with the demo account and open every page: `/`, `/login`, `/register`, `/dashboard`, `/resumes`, `/resumes/{id}`, `/match/new`, `/match/{id}`, `/tracker`, `/applications/{id}`, `/settings`. Expected on each: no page-level horizontal scroll, no console error, the page's heading visible. Drag a card to another column in each browser, and download the CSV in Chrome.
- [ ] **Step 6: Lighthouse (NFR-01)** — `npx lighthouse@12` with `--preset=desktop` on `/` and on `/dashboard` (logged in: a Chrome started with `--remote-debugging-port`, the token set, and `--disable-storage-reset`). Expected: Performance ≥ 90, Accessibility ≥ 95, Best Practices ≥ 95, Largest Contentful Paint ≤ 2.0 s. Fix what falls short.
- [ ] **Step 7: Whole-set UI check** — `ui-consistency:verifying` compares the three changed regions with their pages; fix what it reports.
- [ ] **Step 8:** Stop both servers. Full suites: `pytest -q`, `npx jest`, `npm run lint`, `npm run build` → all pass.

### Task 10: Evaluation run (waits on the user's 20 pairs)

The user collects about 20 real resume and job pairs and rates each fit from 1 to 5 by hand before seeing any score, in the layout of V9.

- [ ] **Step 1:** Run `.\.venv\Scripts\python.exe -m scripts.evaluate`. Expected: the Markdown report, and `backend/data/eval/results.md` written. Show the user the numbers only.
- [ ] **Step 2: Settle G7 with the user.** From the report, the user chooses the similarity version and the weights. If either differs from today's (pair, 0.6/0.3/0.1): change `scoring.py` with a failing test first (the new total for a fixed pair), update the README's formula, and commit `feat(backend): tuned score weights from the evaluation`. Record the choice and both results (default and chosen) in the roadmap's G7 row.

### Task 11: Deploy

- [ ] **Step 1:** M4's Task 14 is done first (its Neon migrations and merge).
- [ ] **Step 2: Merge.** The user merges this plan's pull request into `main` (their decision). No migration (V13).
- [ ] **Step 3: Reset the demo** — `.\.venv\Scripts\python.exe -m scripts.seed_demo` (Neon), so the demo resumes get their format check.
- [ ] **Step 4: Live check** on https://jobmatch-dusky-tau.vercel.app: the demo resume page shows the Format check; the Dashboard shows the weekly chart; Settings downloads a CSV that opens with the header row; one `POST /match` on a 2-page resume returns within 3 s once the server is awake. Expected: all pass. Rerun Step 3 afterwards.
