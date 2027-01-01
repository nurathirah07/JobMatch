from fastapi import APIRouter, Depends, HTTPException
from fastapi.exceptions import RequestValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user
from app.models import Application, JobDescription, MatchResult, Resume, User
from app.routers.jobs import own_job
from app.routers.resumes import own_resume
from app.schemas import MatchIn, MatchJobOut, MatchOut, MatchResumeOut, Suggestion, SuggestionsIn
from app.services.gemini import Ask
from app.services.scoring import SECTION_KEYS, score_match
from app.services.suggestions import SuggestFailed, get_suggest_ask, resume_bullets, suggest
from app.services.usage import count_use

router = APIRouter(prefix="/match", tags=["match"])

NOT_FOUND = "Match not found."
NO_SKILLS_WARNING = (
    "This job description names no skills JobMatch knows, so the score uses text similarity and sections only."
)

DAILY_SUGGESTIONS = 10
NO_SKILLS_TICKED = "Choose at least one missing skill you have."
NOT_MISSING = "Choose only skills this match is missing."
NO_BULLETS = "Your resume has no experience or project bullets to rewrite."
SUGGEST_NOT_SET_UP = "Suggestions are not set up on this server."
TOO_MANY_SUGGESTIONS = "You have used today's 10 suggestion requests. Try again tomorrow."
SUGGEST_FAILED = "Could not get suggestions just now. Try again in a minute."


def own_match(db: Session, user: User, match_id: int) -> MatchResult:
    """The user's match, or 404 with the same body whether it is missing or another user's."""
    match = db.scalar(select(MatchResult).where(MatchResult.id == match_id, MatchResult.user_id == user.id))
    if match is None:
        raise HTTPException(status_code=404, detail=NOT_FOUND)
    return match


def _skills_error(message: str) -> RequestValidationError:
    return RequestValidationError([{"loc": ("body", "skills"), "msg": message, "type": "value_error"}])


def _match_out(db: Session, match: MatchResult, resume: Resume, job: JobDescription) -> MatchOut:
    return MatchOut(
        id=match.id,
        total_score=match.total_score,
        keyword_score=match.keyword_score,
        similarity_score=match.similarity_score,
        section_score=match.section_score,
        matched=match.matched,
        missing=match.missing,
        sections_found=[key for key in SECTION_KEYS if (resume.sections.get(key) or "").strip()],
        resume=MatchResumeOut.model_validate(resume),
        job=MatchJobOut.model_validate(job),
        warning=NO_SKILLS_WARNING if match.keyword_score is None else None,
        created_at=match.created_at,
        application_id=db.scalar(
            select(Application.id).where(Application.job_id == match.job_id, Application.user_id == match.user_id)
        ),
        suggestions=match.suggestions,
    )


# Plain `def`: scoring is CPU work, so it runs in FastAPI's thread pool.
@router.post("", status_code=201, response_model=MatchOut)
def create_match(body: MatchIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> MatchOut:
    resume = own_resume(db, user, body.resume_id)
    job = own_job(db, user, body.job_id)
    scores = score_match(resume.raw_text, resume.sections, job.raw_text)
    match = MatchResult(
        user_id=user.id,
        resume_id=resume.id,
        job_id=job.id,
        total_score=scores.total,
        keyword_score=scores.keyword,
        similarity_score=scores.similarity,
        section_score=scores.section,
        matched=scores.matched,
        missing=scores.missing,
    )
    db.add(match)
    db.commit()
    db.refresh(match)
    return _match_out(db, match, resume, job)


@router.get("/{match_id}", response_model=MatchOut)
def get_match(match_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> MatchOut:
    match = own_match(db, user, match_id)
    # Both exist: deleting a resume or job deletes its matches (roadmap G6).
    resume = db.get(Resume, match.resume_id)
    job = db.get(JobDescription, match.job_id)
    return _match_out(db, match, resume, job)


# Plain `def`: the Gemini call blocks, so it runs in FastAPI's thread pool.
@router.post("/{match_id}/suggestions", response_model=list[Suggestion])
def create_suggestions(
    match_id: int,
    body: SuggestionsIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    ask: Ask | None = Depends(get_suggest_ask),
) -> list[Suggestion]:
    """FR-12: rewrites resume bullets with the missing skills the user says they have. Saved on the match."""
    match = own_match(db, user, match_id)
    if not any(skill.strip() for skill in body.skills):
        raise _skills_error(NO_SKILLS_TICKED)
    missing = {skill.casefold(): skill for skill in match.missing}
    skills: list[str] = []
    for ticked in body.skills:
        key = ticked.strip().casefold()
        if not key:
            continue
        if key not in missing:
            raise _skills_error(NOT_MISSING)
        if missing[key] not in skills:
            skills.append(missing[key])
    bullets = resume_bullets(db.get(Resume, match.resume_id).sections, name=user.name)
    if not bullets:
        raise HTTPException(status_code=422, detail=NO_BULLETS)
    if ask is None:
        raise HTTPException(status_code=503, detail=SUGGEST_NOT_SET_UP)
    # Counted before the call: a failed call counts too (plan U8).
    count_use(db, user, "suggest", DAILY_SUGGESTIONS, TOO_MANY_SUGGESTIONS)
    try:
        result = suggest(bullets, skills, ask)
    except SuggestFailed:
        raise HTTPException(status_code=502, detail=SUGGEST_FAILED) from None
    match.suggestions = [item.model_dump() for item in result]
    db.commit()
    return result
