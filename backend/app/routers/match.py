from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user
from app.models import Application, JobDescription, MatchResult, Resume, User
from app.routers.jobs import own_job
from app.routers.resumes import own_resume
from app.schemas import MatchIn, MatchJobOut, MatchOut, MatchResumeOut
from app.services.scoring import SECTION_KEYS, score_match

router = APIRouter(prefix="/match", tags=["match"])

NOT_FOUND = "Match not found."
NO_SKILLS_WARNING = (
    "This job description names no skills JobMatch knows, so the score uses text similarity and sections only."
)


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
    match = db.scalar(select(MatchResult).where(MatchResult.id == match_id, MatchResult.user_id == user.id))
    if match is None:
        raise HTTPException(status_code=404, detail=NOT_FOUND)
    # Both exist: deleting a resume or job deletes its matches (roadmap G6).
    resume = db.get(Resume, match.resume_id)
    job = db.get(JobDescription, match.job_id)
    return _match_out(db, match, resume, job)
