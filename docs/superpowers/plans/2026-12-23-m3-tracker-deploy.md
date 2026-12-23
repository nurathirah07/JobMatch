# M3: Tracker and First Deploy — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A user saves a match as an application, moves it across a five-stage Kanban board, records the date applied, contact and notes, and anyone with the Vercel link can try all of it on a demo account. At the end, all 11 Must requirements are live.

**Architecture:** Part A adds an applications API (create from a match, list, get, update, delete) and three screens: "Save as application" on Match result, the Tracker board (dnd-kit) and Application detail. Part B adds the landing page, a "Waking the server…" notice, a demo-account script and the Render and Vercel config. Part C puts it live on Render (backend), Vercel (frontend) and the Neon database the user already linked.

**Tech Stack:** Everything M1 and M2 installed: FastAPI, SQLAlchemy 2, Alembic, pytest; Next.js 16.5 (Cache Components and Partial Prefetching on), Tailwind 4, Jest, and `@dnd-kit/core` 6.3, which is already in `frontend/package.json`. No new packages. Hosting: Render free web service, Vercel Hobby, Neon free plan.

**Spec:** [docs/requirements.md](../../requirements.md). Roadmap: [2026-12-22-jobmatch-roadmap.md](2026-12-22-jobmatch-roadmap.md) (decisions D1–D11, gaps G2, G3, G6, G8, G10, M3 section). Design rules: [frontend/DESIGN.md](../../../frontend/DESIGN.md).

## Decisions made for this plan

Change any of these before execution starts.

| # | Decision | Why | Cost if wrong |
|---|---|---|---|
| T1 | An application is created from a match: `POST /applications` takes `{match_id}` and copies its job and resume. One application per job, enforced by a unique index on `applications.job_id`. Saving again returns the existing application with 200. | The only way to a job in the app is through a match (FR-14 links job, resume and score). A double click must not make two cards. | A manual "add application" form later: one more endpoint. |
| T2 | Moving a card to Applied fills `date_applied` with today's date in Asia/Kuala_Lumpur when it is empty. The user can change it on Application detail. | FR-16 asks for the date; moving the card is the moment the user applies. | The user clears one field. |
| T3 | The board has no order inside a column: cards sort by `updated_at`, newest first, so a moved card lands on top. | Ordering within a column is not in the spec and needs a position column. | Add a `position` column and `@dnd-kit/sortable`. |
| T4 | Dragging uses the pointer and touch sensors only. Keyboard and screen-reader users move a card with its "Move to" menu, a native `<select>`. | The roadmap names the menu for keyboard and touch users; a native select works with every screen reader and phone. dnd-kit's keyboard dragging between columns is hard to follow. | Add `KeyboardSensor` later. |
| T5 | The stage line on a card shows four stops: Saved, Applied, Interview, Offer (DESIGN.md). A rejected card shows how far it got: Interview if `responded`, Applied if `date_applied` is set, otherwise Saved, with the label "Rejected after interview", "Rejected after applying" or "Rejected before applying". | DESIGN.md puts Rejected off the line; the two stored facts tell how far it got. | Copy changes only. |
| T6 | Application detail is one form with one "Save changes" button: stage, date applied, contact person, notes. The follow-up date stays out of the UI until M4 (FR-17). | One save model per page. | M4 adds a field. |
| T7 | Local checks in this plan run on SQLite: set `DATABASE_URL=sqlite:///./jobmatch.db` in the shell for every local server, `alembic` and seed command. `backend/.env` points at the Neon `production` branch since 23 Dec, and test accounts must not land there. Neon is touched only in Task 11. | Real data and throwaway data stay apart. | None. |
| T8 | Deploys come from `main`. Task 11 starts only after pull requests #1, #2 and this plan's pull request are merged into `main`, which the user decides. This plan's pull request targets `m2-matching` while #2 is open. | The live link must show reviewed code. | Point Render and Vercel at another branch: one setting each. |
| T9 | Migrations and seed scripts run from the PC against Neon before a deploy, not in Render's start command. | A free Render instance restarts every time it wakes; running the seed then would re-extract every resume on each wake. Render's pre-deploy command needs a paid plan. | Move them into the start command: one line. |
| T10 | The demo account's email and password are public (on the landing page through `NEXT_PUBLIC_DEMO_*`, and in the README later). `scripts/seed_demo.py` deletes and rebuilds that account, and touches no other user. | Recruiters must try the app without signing up. Visitors can change the demo data; rerunning the script resets it (G10). | None: the account holds only fictional data. |

## Global Constraints

Still in force from M1 and M2:
- Python 3.12 in `backend/.venv` (run `backend\.venv\Scripts\python.exe`). Never the PC's default Python.
- Every API query filters by the logged-in user (NFR-03). Another user's item returns 404 with the same body as a missing one.
- Error bodies are `{"detail": "<one sentence>"}`. Every user-facing message quoted in this plan is exact copy. Field errors reach the browser through `serverFieldErrors` in `frontend/src/lib/forms.ts`.
- Layout works from 360 px phone width to desktop (NFR-06). Pages load within 2 seconds (NFR-01).
- Before writing Next.js code, read the matching page in `frontend/node_modules/next/dist/docs/`. A client component that calls `useParams` or `usePathname` under a route with a dynamic segment sits inside `<Suspense>`.
- UI follows `frontend/DESIGN.md`: the route line only where items are a sequence, the fact written next to every stop, no shadows, `transition-colors` only, 44 px targets, focus outline in the text colour.
- The frontend calls only `NEXT_PUBLIC_API_URL`. The browser never calls the database or Gemini.
- The user may have `npm run dev` running on port 3000 and uvicorn on 8000. Do not stop them. Run your own servers on ports 8001 and 3001 and stop only those.
- Never print a connection string, password or API key. `backend/.env`, `.env.local` and `.neon` stay out of git.
- Test data is fictional: names, emails at `example.com`, companies.

New in M3:
- Stages, in board order, with their labels: `saved` Saved, `applied` Applied, `interview` Interview, `offer` Offer, `rejected` Rejected.
- `responded` becomes true when the stage becomes `interview` or `offer`, and is never set back to false (roadmap G3).
- "Today" is the date in `Asia/Kuala_Lumpur`, from `app.clock.today()`, so tests can replace it.
- Dates travel as `YYYY-MM-DD` strings. The UI shows them as "11 Jan 2027" (`formatUploadDate`'s format).
- Before Task 4, the first task that changes a screen, run `ui-consistency:finding-patterns` for the three new kinds of page (board, detail form, landing). After Task 8, Task 10 runs `ui-consistency:verifying` with a separate agent. Run `audit_ui` (taste MCP) on each changed screen.

Not in M3: follow-up dates, filters and the dashboard (M4); CSV export (M5); a manual "add application" form; deleting a job.

## Review Focus

1. **Saving the same job twice**: a double click on "Save as application", or a second match for the same job. Expect one application; the second request returns it with 200. Test: Task 1.
2. **A move that fails** (the server is asleep and times out, the session expired, the card was deleted in another tab). Expect the card back in its old column and a message naming the job; a 401 still sends the user to log in. Test: Task 6.
3. **Deleting a resume after saving its application.** Expect the application to stay, with its job; the resume and the match become `null`, and the card says "No score". Tests: Task 1, Task 6.
4. **Interview, then Rejected, then back to Saved.** `responded` stays true each time, so the M4 response rate counts it. Test: Task 2.
5. **The first request after Render's server slept is the login.** Expect the "Waking the server…" notice on the login page too, not only inside the app. Test: Task 4.

---

## Part A: the tracker (branch `m3-tracker`, cut from `m2-matching`)

### Task 1: Applications API — create from a match, list, get, delete

**Files:**
- Create: `backend/app/routers/applications.py`, `backend/app/clock.py`, `backend/alembic/versions/<rev>_unique_application_per_job.py`, `backend/tests/test_applications_api.py`
- Modify: `backend/app/models.py`, `backend/app/schemas.py`, `backend/app/main.py`, `backend/app/routers/match.py`

**Interfaces:**
- Consumes: `own_job`, `own_resume`; `MatchJobOut`, `MatchResumeOut`; `get_current_user`; test helpers `upload` (tests/test_resumes_api.py), `make_job` and `make_match` (tests/test_match_api.py).
- Produces: `app.clock.today() -> date`, the date now in `ZoneInfo("Asia/Kuala_Lumpur")`.
- Produces: `Application.job`, `.resume` and `.match` as `relationship(lazy="joined")`, so the list is one query. `Application.job_id` gets `unique=True`; the migration replaces index `ix_applications_job_id` with a unique one (batch mode).
- Produces: `ApplicationCreateIn {match_id: int}`; `ApplicationMatchOut {id: int, total_score: int}`; `ApplicationOut {id, stage, responded, date_applied: date | None, follow_up_date: date | None, contact_name: str | None, notes: str | None, updated_at: UtcDatetime, job: MatchJobOut, resume: MatchResumeOut | None, match: ApplicationMatchOut | None}`.
- Produces: `own_application(db, user, application_id) -> Application`, 404 `"Application not found."`.
- Produces: `POST /applications` → 201 new or 200 existing (same job); 404 `"Match not found."` for another user's match. `GET /applications` → list, `updated_at` then `id` descending. `GET /applications/{id}`. `DELETE /applications/{id}` → 204.
- Produces: `MatchOut.application_id: int | None`, the application for the match's job.

- [ ] **Step 1: Write the failing tests** in `tests/test_applications_api.py`, with a helper `save(client, user, match_id)` that posts `{"match_id": match_id}`:

```python
def test_save_match_creates_application(client, make_user):  # 201, stage "saved", responded False,
    # job.title "Junior Developer", resume.label set, match.total_score == the match's score
def test_saving_the_same_job_again_returns_it(client, make_user):  # second save of the same match: 200, same id;
    # a second match for the same job, saved: 200, same id; GET /applications has 1 item
def test_cannot_save_another_users_match(client, make_user):  # 404 {"detail": "Match not found."}
def test_list_is_newest_first_and_only_mine(client, make_user):  # two jobs saved in order -> [second, first];
    # another user's list is []
def test_get_and_delete(client, make_user):  # GET 200; DELETE 204; GET 404 {"detail": "Application not found."};
    # the job still exists (GET /jobs/{id} 200)
def test_another_users_application_is_not_found(client, make_user):  # GET, DELETE -> 404, same body
def test_deleting_the_resume_keeps_the_application(client, make_user):  # Review Focus 3: after DELETE /resumes/{id},
    # GET /applications/{id} -> 200, job kept, resume None, match None
def test_match_shows_its_application(client, make_user):  # GET /match/{id}: application_id None, then the new id after saving
def test_unique_index_on_job(db_session):  # inspect(db_session.bind).get_indexes("applications") has a unique index on job_id
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd backend; .\.venv\Scripts\python.exe -m pytest tests/test_applications_api.py -q`
Expected: FAIL, 404 on `/applications` (no route).

- [ ] **Step 3: Implement** the model change, migration (`alembic revision --autogenerate -m "unique application per job"` with `DATABASE_URL=sqlite:///./jobmatch.db` set in the shell, T7, then check it drops and recreates the index), schemas, router, `clock.today()`, and `application_id` in `_match_out`. On create, look up the user's application for `match.job_id` first; if an insert still hits the unique index (two requests at once), roll back and return the existing row with 200.

- [ ] **Step 4: Run the tests**

Run: `.\.venv\Scripts\python.exe -m pytest -q`
Expected: all pass (122 before this task, plus 9).

- [ ] **Step 5: Commit**

```bash
git add backend
git commit -m "feat(backend): applications created from a match, with list, get and delete"
```

### Task 2: Update an application — stage, date applied, contact, notes

**Files:**
- Modify: `backend/app/schemas.py`, `backend/app/routers/applications.py`
- Test: `backend/tests/test_applications_api.py`

**Interfaces:**
- Consumes: Task 1's router, `own_application`, `app.clock.today`.
- Produces: `ApplicationPatchIn {stage: Stage | None, date_applied: date | None, contact_name: str | None, notes: str | None}`, all optional. Only fields the request sends change (`model_fields_set`); `null` clears `date_applied`, `contact_name` and `notes`.
- Produces: `PATCH /applications/{id}` → 200 `ApplicationOut`. Rules: `stage` must be one of the five, and `null` is not allowed (`"Choose one of the five stages."`); `date_applied` after `today()` gives `"The date applied cannot be in the future."`; `contact_name` at most 200 and `notes` at most 5000 characters, stripped, empty becomes `null` (reuse `_optional`); a move to `interview` or `offer` sets `responded`; a move to `applied` with `date_applied` empty and not in the request sets it to `today()`.

- [ ] **Step 1: Write the failing tests**

```python
def test_patch_changes_only_sent_fields(client, make_user):  # {"notes": "Asked about Docker"} keeps stage "saved"
def test_moving_to_interview_or_offer_sets_responded(client, make_user):
def test_responded_stays_true(client, make_user):  # Review Focus 4: interview -> rejected -> saved: responded True each time
def test_moving_to_applied_fills_todays_date(client, make_user, monkeypatch):
    # monkeypatch app.routers.applications.today to return date(2027, 1, 11) -> date_applied "2027-01-11"
def test_moving_to_applied_keeps_a_date_already_set(client, make_user):  # set 2027-01-05 first, then move: stays 2027-01-05
def test_moving_to_applied_with_a_date_in_the_request_uses_it(client, make_user):
def test_today_uses_malaysia_time(monkeypatch):  # app.clock.today() at 2027-01-10T23:30:00Z == date(2027, 1, 11)
def test_invalid_stage(client, make_user):  # "hired" and null -> 422, detail[0]["msg"] ends with "Choose one of the five stages."
def test_future_date_applied(client, make_user, monkeypatch):  # today() 2027-01-11, "2027-01-12" -> 422 with the copy above
def test_clearing_and_length_limits(client, make_user):  # contact_name null clears it; "  " -> null; 201 characters -> 422
    # "Use at most 200 characters."; notes of 5001 -> 422 "Use at most 5000 characters."
def test_patch_another_users_application(client, make_user):  # 404 "Application not found."
```

- [ ] **Step 2: Run them to verify they fail**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_applications_api.py -q`
Expected: the new tests FAIL with 405 (no PATCH route).

- [ ] **Step 3: Implement** `ApplicationPatchIn` and the route. The router imports `today` by name (`from app.clock import today`) so the test can replace it there; the future-date check runs in the route, where `today()` is reachable.

- [ ] **Step 4: Run the tests**

Run: `.\.venv\Scripts\python.exe -m pytest -q`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add backend
git commit -m "feat(backend): update an application's stage, date applied, contact and notes"
```

### Task 3: Frontend data layer for applications

**Files:**
- Create: `frontend/src/lib/stages.ts`, `frontend/src/lib/stages.test.ts`
- Modify: `frontend/src/lib/types.ts`, `frontend/src/lib/endpoints.ts`

**Interfaces:**
- Consumes: `apiFetch`; Task 1 and 2 endpoints.
- Produces in `types.ts`: `Stage`; `Application` (the `ApplicationOut` shape, dates as strings); `ApplicationPatch = Partial<{ stage: Stage; date_applied: string | null; contact_name: string | null; notes: string | null }>`; `Match.application_id: number | null`.
- Produces in `endpoints.ts`: `listApplications(): Promise<Application[]>`, `getApplication(id)`, `createApplication(matchId: number): Promise<Application>`, `updateApplication(id: number, patch: ApplicationPatch): Promise<Application>`, `deleteApplication(id): Promise<void>`.
- Produces in `stages.ts`: `STAGES: Stage[]` (board order), `STAGE_LABELS: Record<Stage, string>`, `LINE_STAGES` (the first four), `furthestStage(app: Pick<Application, "stage" | "responded" | "date_applied">): Exclude<Stage, "rejected">` (T5), and `stageText(app): string` — the stage label, or for a rejected card the T5 copy.

- [ ] **Step 1: Write the failing tests** in `stages.test.ts`:

```ts
test("furthestStage keeps the stage of a card that is not rejected", ...)  // interview -> "interview"
test("a rejected card reached interview when it responded", ...)           // {rejected, responded: true} -> "interview"
test("a rejected card reached applied when it has a date", ...)            // {rejected, false, "2027-01-05"} -> "applied"
test("a rejected card with neither stayed at saved", ...)                  // -> "saved"
test("stageText", ...)  // "Applied"; "Rejected after interview"; "Rejected after applying"; "Rejected before applying"
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd frontend; npx jest src/lib/stages`
Expected: FAIL, cannot find module `./stages`.

- [ ] **Step 3: Implement** `stages.ts`, the types and the endpoints.

- [ ] **Step 4: Run the tests and the type check**

Run: `npx jest src/lib; npx tsc --noEmit`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/lib
git commit -m "feat(frontend): application types, endpoints and stage helpers"
```

### Task 4: "Waking the server…" notice (G8)

Run `ui-consistency:finding-patterns` before this task (Global Constraints). Write its checklist to the plan workspace.

**Files:**
- Create: `frontend/src/components/WakingNotice.tsx`, `frontend/src/components/WakingNotice.test.tsx`
- Modify: `frontend/src/lib/api.ts`, `frontend/src/lib/api.test.ts`, `frontend/src/app/layout.tsx`

**Interfaces:**
- Produces in `api.ts`: `SLOW_REQUEST_MS = 3000`; `subscribeSlowRequests(listener: (slow: boolean) => void): () => void`. `apiFetch` starts a timer per request; when it fires, the count of slow requests goes up and listeners hear `true`; when that request settles, the count goes down, and listeners hear `false` once it reaches 0. A request that settles before 3 seconds never notifies.
- Produces: `WakingNotice()`, a client component in the root layout (so it covers the login and register pages too). While slow, it renders `<p role="status">` with: "Waking the server… The first request after a quiet spell can take up to a minute." Fixed to the bottom of the screen, centred, a white card with a hairline, 16 px padding, max width 28rem. It renders nothing otherwise.

- [ ] **Step 1: Write the failing tests** (Jest fake timers, `fetch` mocked):

```ts
// api.test.ts
test("a request slower than 3 seconds reports slow, then not slow when it settles", ...)
test("a request that settles in under 3 seconds never reports", ...)
test("two slow requests report not slow only after both settle", ...)
test("a failed slow request also reports not slow", ...)       // fetch rejects after 4 s
// WakingNotice.test.tsx
test("shows the notice while a request is slow and hides it after", ...)
test("shows the notice during a slow login request", ...)      // Review Focus 5: login() from endpoints.ts
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx jest src/lib/api src/components/WakingNotice`
Expected: FAIL, `subscribeSlowRequests` is not exported.

- [ ] **Step 3: Implement** the subscription in `api.ts`, the component, and render `<WakingNotice />` in `app/layout.tsx` after `{children}`.

- [ ] **Step 4: Run the tests**

Run: `npx jest`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add frontend/src
git commit -m "feat(frontend): show a notice while the server wakes up"
```

### Task 5: "Save as application" on Match result, and Tracker in the menu

**Files:**
- Create: `frontend/src/components/match/SaveApplication.tsx`
- Modify: `frontend/src/components/match/MatchResult.tsx`, `frontend/src/components/match/match.test.tsx`, `frontend/src/components/AppShell.tsx`, `frontend/src/components/NavLink.test.tsx`

**Interfaces:**
- Consumes: `createApplication`, `Match.application_id`, `Button`, `TextLink`, `Alert`, `errorMessage`.
- Produces: `SaveApplication({ matchId, applicationId }: { matchId: number; applicationId: number | null })`. With an `applicationId`: a `TextLink` "View application" to `/applications/{id}`. Without: a primary `Button` "Save as application" (`loading`, text "Saving…"). On success it shows `<p role="status">` "Saved to your tracker." and the "View application" link; on failure an error `Alert` with `errorMessage(error)`, and the button stays. MatchResult renders it in the header, below the links row.
- Produces: `NAV` order My Resumes, New match, Tracker; Tracker is `{ href: "/tracker", label: "Tracker", section: "/applications" }`.

- [ ] **Step 1: Write the failing tests** in `match.test.tsx` and `NavLink.test.tsx`:

```ts
test("Save as application saves once and links to the application", ...)  // createApplication called with match.id once;
                                                                            // "Saved to your tracker." and link href "/applications/7"
test("a saved match shows View application instead of the button", ...)  // application_id 7: no button, link /applications/7
test("a failed save shows the error and keeps the button", ...)
test("Tracker is current on an application page", ...)                    // pathname /applications/3 -> aria-current="page"
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx jest src/components/match src/components/NavLink`
Expected: FAIL, no button named "Save as application".

- [ ] **Step 3: Implement** `SaveApplication`, place it in MatchResult, and add the NAV item.

- [ ] **Step 4: Run the tests**

Run: `npx jest`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add frontend/src
git commit -m "feat(frontend): save a match as an application"
```

### Task 6: Tracker board

**Files:**
- Create: `frontend/src/app/(app)/tracker/page.tsx`, `frontend/src/components/tracker/TrackerBoard.tsx`, `frontend/src/components/tracker/ApplicationCard.tsx`, `frontend/src/components/tracker/StageLine.tsx`, `frontend/src/lib/board.ts`, `frontend/src/lib/board.test.ts`, `frontend/src/components/tracker/tracker.test.tsx`

**Interfaces:**
- Consumes: `listApplications`, `updateApplication`, `STAGES`, `STAGE_LABELS`, `LINE_STAGES`, `furthestStage`, `stageText`, `Stop`, `CONTROL_CLASS`, `Alert`, `Button`, `TextLink`, `errorMessage`; `DndContext`, `useDraggable`, `useDroppable`, `PointerSensor`, `TouchSensor`, `useSensor`, `useSensors` from `@dnd-kit/core`.
- Produces in `board.ts`: `groupByStage(apps: Application[]): Record<Stage, Application[]>`, each list sorted by `updated_at` then `id`, newest first (T3); `moveTo(apps: Application[], id: number, stage: Stage, now: string): Application[]`, which returns a new list with that card's `stage` and `updated_at` changed; `stageFromDrop(overId: string | number | undefined): Stage | null`, which returns the stage for a column id and `null` otherwise.
- Produces: `TrackerBoard()`. It loads the list ("Loading applications…" as `role="status"`; on failure an error `Alert` and a secondary "Try again" button, as on New match). `move(id, stage)` sets the new stage at once, sends `updateApplication(id, { stage })`, then replaces the card with the server's copy (which may carry a filled `date_applied`). On failure it puts the old list back and shows an error `Alert`: `Could not move "<job title>". <errorMessage>`. Drag and the "Move to" menu both call `move`. Dropping on the card's own column does nothing.
- Produces: columns in `STAGES` order. Each is a droppable region with id = the stage, an `h2` with the label and a count ("3"), and, when empty, muted "Nothing here yet" in a dashed outline. The board scrolls sideways under the content width: `grid grid-flow-col auto-cols-[minmax(15rem,1fr)] gap-4 overflow-x-auto`.
- Produces: `ApplicationCard({ app, onMove })`, a white card (16 px padding, 12 px radius). It holds the job title as a `TextLink` to `/applications/{id}` (the card's `h3`), the company, "Score 72" or "No score" when `match` is null, `StageLine`, and the "Move to" `<select>`. The select has `aria-label` `Move "<job title>" to` and five options; its current value is the stage. The draggable handle is the whole card. Use `PointerSensor` with `activationConstraint: { distance: 8 }` so a click on the link still opens it, and `TouchSensor` with `{ delay: 250, tolerance: 5 }` so a swipe still scrolls the board.
- Produces: `StageLine({ app })`: four `Stop`s joined by the rail (yellow between reached stops, dashed after), `aria-hidden`, with `stageText(app)` written under it in 13 px muted text.
- Produces: dnd-kit `accessibility.announcements` that name the job: "Picked up <title>.", "<title> is over <Stage>.", "Moved <title> to <Stage>.", "Moving <title> was cancelled."
- Produces: an empty board (no applications at all) shows, instead of the columns: "No applications yet. Run a match, then press Save as application to add the job here." and a `TextLink` "Start a new match" to `/match/new`.
- Produces: the page `h1` "Tracker", with "9 applications" (or "1 application") under it in muted text.

- [ ] **Step 1: Write the failing tests**

```ts
// board.test.ts
test("groupByStage puts every card in its column, newest first", ...)
test("moveTo changes only that card", ...)
test("stageFromDrop", ...)  // "interview" -> "interview"; "application-4" -> null; undefined -> null
// tracker.test.tsx (listApplications and updateApplication mocked)
test("shows five columns with their counts", ...)
test("Move to sends the new stage and keeps the card in the new column", ...)
test("a failed move puts the card back and names the job", ...)  // Review Focus 2: rejected with ApiError(0, ...)
test("a card without a match says No score", ...)                // Review Focus 3
test("a rejected card shows how far it got", ...)                // "Rejected after interview"
test("an empty board points to a new match", ...)
test("a failed load offers Try again", ...)
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx jest src/lib/board src/components/tracker`
Expected: FAIL, cannot find module.

- [ ] **Step 3: Implement** `board.ts`, the components and the page. `onDragEnd` calls `stageFromDrop(event.over?.id)` and `move` when the stage differs. Cards are draggable with id `application-<id>`.

- [ ] **Step 4: Run the tests, lint and build**

Run: `npx jest; npm run lint; npm run build`
Expected: all pass; the build lists `/tracker` as static (○).

- [ ] **Step 5: Commit**

```bash
git add frontend/src
git commit -m "feat(frontend): tracker board with drag and a Move to menu"
```

### Task 7: Application detail

**Files:**
- Create: `frontend/src/app/(app)/applications/[id]/page.tsx`, `frontend/src/components/applications/ApplicationDetail.tsx`, `frontend/src/components/applications/ApplicationDetail.test.tsx`
- Modify: `frontend/src/lib/validation.ts`, `frontend/src/lib/validation.test.ts`

**Interfaces:**
- Consumes: `getApplication`, `updateApplication`, `deleteApplication`, `parseId`, `TextField` (`type="date"`, and `multiline`), `SelectField`, `Button`, `TextLink`, `Alert`, `serverFieldErrors`, `focusFirstInvalid`, `formatUploadDate`, `STAGES`, `STAGE_LABELS`.
- Produces in `validation.ts`: `validateApplication(values: { contact_name: string; notes: string }): Partial<Record<"contact_name" | "notes", string>>`, with the server's limits and copy ("Use at most 200 characters.", "Use at most 5000 characters.").
- Produces: the page wraps `ApplicationDetail` in `<Suspense fallback={"Loading application…"}>`. A bad id or 404 shows an error `Alert` "Application not found." and a `TextLink` "Back to the tracker".
- Produces: `ApplicationDetail()`. The header has the job title (`h1`), "company, location" in muted text, and a row of links: "View job post" (when `job.url`, new tab), "Match score 72" to `/match/{id}` (when `match`), and "Resume: <label>" to `/resumes/{id}` (when `resume`). A form on a white card follows: Stage (`SelectField`), Date applied (`type="date"`, `max` = today, hint "Filled in when you move the card to Applied"), Contact person, Notes (multiline, hint "Up to 5,000 characters"), and "Save changes". It sends only changed fields; empty text becomes `null`. On success `<p role="status">` says "Saved."; server field errors show under their fields. Then a danger `Button` "Delete application", confirmed with `window.confirm('Delete the application for "<title>"? The job and its match stay.')`, then `router.push("/tracker")`. "Last updated 11 Jan 2027" in muted text under the header.

- [ ] **Step 1: Write the failing tests**

```ts
test("shows the job, its links and the saved values", ...)
test("Save changes sends only the changed fields", ...)          // notes changed -> updateApplication(3, { notes: "..." })
test("an emptied field is sent as null", ...)
test("a server field error shows under its field", ...)          // ApiError 422 { date_applied: "The date applied cannot be in the future." }
test("too-long notes are caught before sending", ...)
test("Delete asks first, then returns to the tracker", ...)
test("a missing application shows Application not found.", ...)
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx jest src/components/applications src/lib/validation`
Expected: FAIL, cannot find module.

- [ ] **Step 3: Implement** the validation, the component and the page.

- [ ] **Step 4: Run the tests, lint and build**

Run: `npx jest; npm run lint; npm run build`
Expected: all pass; `/applications/[id]` builds (◐).

- [ ] **Step 5: Commit**

```bash
git add frontend/src
git commit -m "feat(frontend): application detail with stage, date applied, contact and notes"
```

## Part B: landing page and deploy preparation

### Task 8: Landing page

**Files:**
- Modify: `frontend/src/app/page.tsx`
- Create: `frontend/src/components/landing/DemoButton.tsx`, `frontend/src/app/page.test.tsx`, `frontend/.env.example`

**Interfaces:**
- Consumes: `Logo`, `buttonClass`, `Button`, `Alert`, `ScoreLine`, `MissingSkillsDiff`, `login`, `errorMessage`.
- Produces: the landing page. A top bar holds `Logo` and a `TextLink` "Log in". Then two columns at 950 px and wider, stacked below. On the left: `h1` "See how well your resume fits the job, before you apply"; the line "JobMatch scores your resume against a job post from 0 to 100, lists the skills the post asks for that your resume is missing, and keeps every application on one board."; and the buttons "Create account" (primary link) and "Log in" (secondary link), with `DemoButton` after them. On the right, a white card "Sample result": "Junior Backend Developer" in muted text, `ScoreLine score={72}`, and `MissingSkillsDiff missing={["Docker", "Kubernetes"]}`.
- Produces: `DemoButton()`. It renders only when `NEXT_PUBLIC_DEMO_EMAIL` and `NEXT_PUBLIC_DEMO_PASSWORD` are both set: a quiet `Button` "Try the demo account" (loading "Opening the demo…") that calls `login(email, password)` and then `router.push("/tracker")`. On failure it shows an error `Alert` with `errorMessage(error)`.
- Produces: `frontend/.env.example` with `NEXT_PUBLIC_API_URL=http://localhost:8000` and both demo keys empty, each with a one-line comment.

- [ ] **Step 1: Write the failing tests**

```ts
test("the landing page names what JobMatch does and links to sign up and log in", ...)  // hrefs /register and /login
test("the sample result shows a score and missing skills", ...)
test("the demo button is hidden without demo settings", ...)
test("the demo button logs in and opens the tracker", ...)      // env set in the test; login mocked; push("/tracker")
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx jest src/app/page`
Expected: FAIL.

- [ ] **Step 3: Implement** the page and `DemoButton`. Read `NEXT_PUBLIC_*` as `process.env.NEXT_PUBLIC_DEMO_EMAIL` written out in full, so Next.js inlines it at build time.

- [ ] **Step 4: Run the tests, lint and build**

Run: `npx jest; npm run lint; npm run build`
Expected: all pass; `/` stays static (○).

- [ ] **Step 5: Commit**

```bash
git add frontend
git commit -m "feat(frontend): landing page with a sample result and the demo account"
```

### Task 9: Demo account script and hosting config

**Files:**
- Create: `backend/scripts/seed_demo.py`, `backend/data/demo/resume.txt`, `backend/data/demo/jobs.json`, `backend/tests/test_seed_demo.py`, `render.yaml`, `docs/deploy.md`
- Modify: `backend/app/config.py`, `backend/.env.example`, `backend/tests/test_config.py`

**Interfaces:**
- Consumes: `detect_sections`, `extract_skills`, `score_match`, `hash_password`, the models, `SessionLocal`, `app.clock.today`.
- Produces: `Settings.demo_email: str = ""` and `Settings.demo_password: str = ""` (`DEMO_EMAIL`, `DEMO_PASSWORD`).
- Produces: `seed_demo(db: Session, email: str, password: str, data_dir: Path = DEMO_DIR) -> DemoReport` with `DemoReport(resumes: int, jobs: int, matches: int, applications: int)`. It deletes the user with that email, if any (the database cascades the rest), and rebuilds: a user named "Aina Rahman" with target role "Junior Software Developer"; one default resume labelled "Software Developer" (file name `aina-rahman-resume.pdf`) from `resume.txt`; and for each entry of `jobs.json`, a job, a match scored by `score_match`, and an application. `main()` reads the two settings, prints `"Set DEMO_EMAIL and DEMO_PASSWORD first."` and exits 1 when either is empty, and otherwise prints `"Demo account ready: 1 resume, 9 jobs, 9 matches, 9 applications."`.
- Produces: `resume.txt`, a fictional fresh IT graduate's resume with the headings Skills, Education, Experience and Projects (so the section score is 1.0) and 10–14 skills from `skills.csv`. It names no real person and gives no real contact details.
- Produces: `jobs.json`, nine entries `{title, company, location, text, stage, days_ago, contact_name, notes}` with fictional companies (for example "Kedai Data Sdn Bhd"), `url` left out, and texts of 80–200 words naming 4–8 skills from `skills.csv` (mixed fits, so scores spread from about 30 to 90). Stages: 2 saved, 3 applied, 2 interview, 1 offer, 1 rejected; the rejected one went through an interview (`responded` true). `date_applied` is `today() - days_ago` for every stage but saved; `updated_at` is now minus `days_ago`.
- Produces: `render.yaml` at the repository root, one web service:

```yaml
services:
  - type: web
    name: jobmatch-api
    runtime: python
    plan: free
    region: singapore
    rootDir: backend
    buildCommand: pip install -r requirements.txt
    startCommand: uvicorn app.main:app --host 0.0.0.0 --port $PORT
    healthCheckPath: /health
    envVars:
      - key: PYTHON_VERSION
        value: 3.12.10
      - key: JWT_SECRET
        generateValue: true
      - key: JWT_EXPIRE_HOURS
        value: "24"
      - key: MAX_UPLOAD_MB
        value: "5"
      - key: DATABASE_URL
        sync: false
      - key: CORS_ORIGINS
        sync: false
      - key: GEMINI_API_KEY
        sync: false
      - key: GEMINI_MODEL
        sync: false
```

- Produces: `docs/deploy.md`, the Task 11 steps written for the user, in the order Task 11 runs them.

- [ ] **Step 1: Write the failing tests** in `test_seed_demo.py`:

```python
def test_seed_demo_builds_the_account(db_session):  # report == DemoReport(1, 9, 9, 9); stages counted 2/3/2/1/1;
    # the rejected one has responded True; every non-saved one has date_applied; resume.sections has all four keys
def test_seed_demo_twice_resets_instead_of_adding(db_session):  # same counts after the second run; one user with that email
def test_seed_demo_leaves_other_users_alone(db_session):  # another user's resume and job still there
def test_seed_demo_password_works(client, db_session):  # after seeding, POST /auth/login with the demo email and password -> 200
def test_main_refuses_without_settings(monkeypatch, capsys):  # exit code 1, the copy above
```

and in `test_config.py`: `test_demo_settings_default_to_empty`.

- [ ] **Step 2: Run them to verify they fail**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_seed_demo.py -q`
Expected: FAIL, `No module named 'scripts.seed_demo'`.

- [ ] **Step 3: Implement** the settings, the data files, the script, `render.yaml` and `docs/deploy.md`. Check `render.yaml` against Render's Blueprint spec (https://render.com/docs/blueprint-spec) before committing.

- [ ] **Step 4: Run the tests, and the script on local SQLite**

Run: `.\.venv\Scripts\python.exe -m pytest -q`, then with `$env:DATABASE_URL="sqlite:///./jobmatch.db"; $env:DEMO_EMAIL="demo@example.com"; $env:DEMO_PASSWORD="<any 8+ characters>"` run `.\.venv\Scripts\python.exe -m alembic upgrade head` and `.\.venv\Scripts\python.exe -m scripts.seed_demo`.
Expected: all pass; the script prints "Demo account ready: 1 resume, 9 jobs, 9 matches, 9 applications."

- [ ] **Step 5: Commit**

```bash
git add backend render.yaml docs/deploy.md
git commit -m "feat: demo account script, Render blueprint and deploy guide"
```

### Task 10: Local milestone check

**Files:** none, unless a check fails.

- [ ] **Step 1: Full suites**

Run: `cd backend; .\.venv\Scripts\python.exe -m pytest -q`, then `cd ../frontend; npx jest; npm run lint; npm run build`
Expected: all pass.

- [ ] **Step 2: End to end on local SQLite (T7)**

Start your own backend on port 8001 with `DATABASE_URL=sqlite:///./jobmatch.db`, `CORS_ORIGINS=http://localhost:3001` and the demo variables, and `next start -p 3001` on the build with `NEXT_PUBLIC_API_URL=http://localhost:8001` set at build time. In headless Chrome, at 360 px and 1440 px:
1. On the landing page, "Try the demo account" opens the tracker with 9 cards in five columns.
2. "Move to" Interview moves a card, and the move survives a reload.
3. Drag a card to Offer.
4. Open a card, change the notes, press "Save changes" and reload: the notes are kept.
5. From New match, run a match on a new job and press "Save as application": the card appears in Saved.

Expected: each step works, no console errors, and no horizontal overflow outside the board's own scroll area. At 360 px the board scrolls sideways and the page does not. Stop both servers afterwards.

- [ ] **Step 3: UI check by a separate agent**

Run `ui-consistency:verifying` with a separate agent on the Tracker, Application detail, Match result and landing pages, against the Task 4 checklist, with a calibration plant first. Fix what it reports, each fix with a test that failed first, and re-check. Run `audit_ui` on the changed files and fix high and medium findings.

- [ ] **Step 4: Commit any fixes** with messages that name what was fixed.

## Part B2: fill in a job from its post or its link (added Dec 23, by request)

The user asked on Dec 23 for an easier New match than typing each field, and chose "paste the post, AI fills it" (roadmap D10, moved here from M4), plus "paste a link". It runs **after Task 10 and before Task 11**, so the first deploy has it.

### Task 12: Fill in the job from a pasted post or link

**Files:**
- Create: `backend/app/services/job_page.py`, `backend/app/services/job_extract.py`, an Alembic migration for `extract_usage`
- Modify: `backend/app/models.py`, `backend/app/schemas.py`, `backend/app/routers/jobs.py`, `docs/deploy.md`
- Test: `backend/tests/test_job_page.py`, `backend/tests/test_job_extract_api.py`
- Create: `frontend/src/components/match/JobFill.tsx` (+ test)
- Modify: `frontend/src/lib/types.ts`, `frontend/src/lib/endpoints.ts`, `frontend/src/app/(app)/match/new/page.tsx` (+ its test)

**Interfaces:**
- Consumes: `get_current_user`, `get_db`, `app.clock.today()`, `Settings.gemini_api_key` / `gemini_model`, `MAX_JOB_TEXT` (20,000), the New match form's values (`title`, `company`, `location`, `url`, `text`).
- Produces: `POST /jobs/extract`, body `JobExtractIn {text: str | None, url: str | None}` with exactly one set → 200 `JobExtractOut {title, company, location, url, description: str, source: "page" | "ai"}`; a field the post does not state is `""`. Nothing is saved.
- Produces: `job_page.fetch_page(url) -> FetchedPage {url, html}`, `job_page.job_from_html(html, url) -> JobFields | None` (schema.org `JobPosting` in `application/ld+json`, including `@graph` and lists), `job_page.page_text(html) -> str`; `job_extract.extract_job(text, ask) -> JobFields`, where `ask(prompt) -> str` is the Gemini call. Routes get both through dependencies (`get_page_fetcher`, `get_gemini`) so tests override them.
- Produces: `endpoints.extractJob({text} | {url}): Promise<JobExtract>` and `JobFill({ onFill })`.

Rules:
- **Input:** `text` 1–50,000 characters after trimming ("Paste the job post or its link." when empty; "Paste at most 50,000 characters." when longer). A whole-page copy often passes 20,000, so the box takes more than a description, and the returned `description` is cut to `MAX_JOB_TEXT`. `url` must match `^https?://` and be at most 2,000 characters ("Enter a link that starts with http:// or https://."). Both or neither → 422 "Paste the job post or its link.".
- **Daily cap:** 30 calls per user per Malaysia day, counted in a new table `extract_usage (user_id FK ON DELETE CASCADE, day DATE, count INT, UNIQUE(user_id, day))` before the work starts. Call 31 → 429 "You have filled in 30 jobs today. Type the details in, or try again tomorrow."
- **Link:** `fetch_page` refuses anything but `http`/`https` on the default port, URLs with a user name or password, and hosts that resolve to a non-global address (private, loopback, link-local, reserved, multicast; IPv4 and IPv6). It connects to the address it checked (Host header and TLS SNI set to the name), follows at most 3 redirects and checks each one again, waits at most 10 s, reads at most 2 MB, and needs a 200 with an HTML content type. A page with a `JobPosting` fills the fields from it with no Gemini call (`source: "page"`). Any other page sends `page_text(html)` (scripts, styles, nav, header and footer removed, cut to 50,000) to Gemini (`source: "ai"`).
  - Refused address → 422 "That link points to a private address. Use the job post's public link."
  - Fetch failed, timed out, not 200, or not HTML → 422 "Could not read that page. Some sites, such as LinkedIn and JobStreet, block this. Copy the job post and paste it instead."
- **Gemini:** temperature 0, JSON output with the five fields, 15-second timeout. The prompt says to copy only what the text states, leave a field empty when the text does not state it, never guess, and keep `description` to the job post itself, without the site's menus, footers or "similar jobs". Only the pasted text goes to Gemini, never resume data.
  - No key or model set → 503 "Filling in the details is not set up on this server. Type them in instead."
  - Timeout, API error, or a reply that is not that JSON → 502 "Could not fill in the details just now. Type them in, or try again in a minute."
- **Frontend:** above the form's fields, `JobFill` shows a multiline `TextField` "Paste the job post or its link" with the hint "Copy the whole job page (Ctrl+A, then Ctrl+C) or its web address. The text goes to Google Gemini to read the details.", and a secondary `Button` "Fill in the details" (`loading`). A trimmed value that is one `http(s)://` link with no spaces is sent as `{url}`, anything else as `{text}`. On success, each non-empty returned field replaces the form's value (`description` → `text`); a link with no `url` returned fills the link field with the pasted link. Then `Alert tone="success"`: "Filled in from the page. Check the details, then press Analyse." (`page`) or "Filled in by Gemini. Check the details, then press Analyse." (`ai`). On failure, `Alert tone="error"` with the server's message, and the form keeps what was typed. Empty box → the field error "Paste the job post or its link.", no request.

- [ ] **Step 1: Backend tests first** — `test_job_page.py`: `job_from_html` reads a `JobPosting` (title, company, "Kuala Lumpur, Malaysia" from the address, description HTML to text) also inside `@graph` and a list, and returns `None` without one; `page_text` drops `script`, `style`, `nav`, `header`, `footer`; `fetch_page` refuses `ftp://`, `http://user:pw@…`, port 8080, `localhost`, `127.0.0.1`, `10.0.0.5`, `169.254.169.254`, `[::1]`, and a redirect to `127.0.0.1` (resolver and transport injected, no network). `test_job_extract_api.py`: text → fields with `source: "ai"` and no job saved; a field the fake Gemini leaves empty comes back `""`; link with `JobPosting` → `source: "page"` and Gemini not called; link without one → Gemini gets the page text; private link 422; blocked page 422; Gemini timeout 502; Gemini reply not JSON 502; no key 503; empty and both-set 422; 50,001 characters 422; description longer than 20,000 cut to 20,000; call 31 in a day 429 and call 1 the next day 200; 401 without a token.
- [ ] **Step 2: Run them, watch them fail** — `.\.venv\Scripts\python.exe -m pytest tests/test_job_page.py tests/test_job_extract_api.py -q`. Expected: import errors / 404s.
- [ ] **Step 3: Implement** the model and migration, the two services and the route. Expected: those tests pass, then the full backend suite.
- [ ] **Step 4: Frontend tests first** — `JobFill.test.tsx`: text sends `{text}`; a lone link sends `{url}`; non-empty fields fill and empty ones keep the typed value; the two success messages; the error message and kept values; empty box shows the field error and sends nothing. New match page test: filling then Analyse sends the filled values. Run, watch them fail, implement, run the full suite, lint and build.
- [ ] **Step 5: One live Gemini call** with a fictional job post through the real endpoint on local SQLite, to prove the SDK call and the model name work. Expected: 200 with the fictional title and company.
- [ ] **Step 6: UI check** — `ui-consistency:adjusting` for the New match region, then `verifying` by a separate agent with one plant at that position; `audit_ui` on the changed files.
- [ ] **Step 7: Commit**, and add to `docs/deploy.md` that `GEMINI_API_KEY` and `GEMINI_MODEL` must be set on Render for this.

## Part C: go live

### Task 11: Deploy to Render, Vercel and Neon

This task needs the user. Stop before Step 1 and ask.

- [ ] **Step 1: Merge** (the user's decision): pull request #1 into `main`; pull request #2, with its base changed to `main`; this plan's pull request, with its base changed to `main`.
- [ ] **Step 2: Neon** (from the PC; `backend/.env` points at the Neon `production` branch): `alembic upgrade head`, `python -m scripts.seed_skills` (expect "0 added"), and `python -m scripts.seed_demo` with `DEMO_EMAIL` and `DEMO_PASSWORD` added to `backend/.env`.
- [ ] **Step 3: Render** (user's account): New → Blueprint → the `JobMatch` repository → `render.yaml`. Fill in `DATABASE_URL` (the **pooled** `DATABASE_URL` from the root `.env.local`, with its start changed to `postgresql+psycopg://`), `GEMINI_API_KEY`, `GEMINI_MODEL`, and for now `CORS_ORIGINS=http://localhost:3000`. Deploy.
Expected: `https://<service>.onrender.com/health` returns `{"status":"ok"}`.
- [ ] **Step 4: Vercel** (user's account): Add New → Project → the `JobMatch` repository, root directory `frontend`, framework Next.js. Set `NEXT_PUBLIC_API_URL` to the Render URL, plus `NEXT_PUBLIC_DEMO_EMAIL` and `NEXT_PUBLIC_DEMO_PASSWORD`, before the first build: `NEXT_PUBLIC_*` values are fixed at build time. Deploy.
- [ ] **Step 5: CORS**: on Render, set `CORS_ORIGINS` to the Vercel production URL, `https://<project>.vercel.app`, with no trailing slash. Render redeploys.
Expected: `curl -i -X OPTIONS <render>/auth/login -H "Origin: https://<project>.vercel.app" -H "Access-Control-Request-Method: POST"` shows `access-control-allow-origin: https://<project>.vercel.app`.
- [ ] **Step 6: Live check**: repeat Task 10 Step 2 on the Vercel URL. Measure `POST /match` with a 2-page resume once the server is awake (under 3 s), and watch Render's memory graph during a match (the free plan has 512 MB). Then run `seed_demo` again, so the demo starts clean.
- [ ] **Step 7: The user tries it on their phone.**

Done when: someone with only the Vercel link can log in as the demo user, analyse a JD and drag a card.
