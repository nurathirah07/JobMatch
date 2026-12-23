from collections.abc import Callable
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.clock import today
from app.db import get_db
from app.deps import get_current_user
from app.models import ExtractUsage, JobDescription, User
from app.schemas import MAX_JOB_TEXT, JobExtractIn, JobExtractOut, JobIn, JobOut
from app.services.job_extract import Ask, ExtractFailed, JobFields, extract_job, get_gemini
from app.services.job_page import FetchedPage, PageRefused, PageUnreadable, get_page_fetcher, job_from_html, page_text
from app.services.skills import extract_skills

router = APIRouter(prefix="/jobs", tags=["jobs"])

NOT_FOUND = "Job not found."


def own_job(db: Session, user: User, job_id: int) -> JobDescription:
    job = db.scalar(select(JobDescription).where(JobDescription.id == job_id, JobDescription.user_id == user.id))
    if job is None:
        raise HTTPException(status_code=404, detail=NOT_FOUND)
    return job


# Plain `def`: skill extraction is CPU work, so it runs in FastAPI's thread pool.
@router.post("", status_code=201, response_model=JobOut)
def create_job(body: JobIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> JobDescription:
    job = JobDescription(
        user_id=user.id,
        title=body.title,
        company=body.company,
        location=body.location,
        url=body.url,
        raw_text=body.text,
        skills=extract_skills(body.text),
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    return job


@router.get("/{job_id}", response_model=JobOut)
def get_job(job_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> JobDescription:
    return own_job(db, user, job_id)


DAILY_EXTRACTS = 30
TOO_MANY = "You have filled in 30 jobs today. Type the details in, or try again tomorrow."
PRIVATE_LINK = "That link points to a private address. Use the job post's public link."
UNREADABLE = (
    "Could not read that page. Some sites, such as LinkedIn and JobStreet, block this. "
    "Copy the job post and paste it instead."
)
NOT_SET_UP = "Filling in the details is not set up on this server. Type them in instead."
GEMINI_FAILED = "Could not fill in the details just now. Type them in, or try again in a minute."


def _count_extract(db: Session, user: User) -> None:
    """Counts this call against the user's 30 a day (Malaysia days), or refuses it."""
    day = today()
    todays = (ExtractUsage.user_id == user.id, ExtractUsage.day == day)
    for attempt in range(2):
        # One statement reads and adds, so calls made at the same moment cannot both count once.
        counted = db.execute(
            update(ExtractUsage)
            .where(*todays, ExtractUsage.count < DAILY_EXTRACTS)
            .values(count=ExtractUsage.count + 1)
            .returning(ExtractUsage.count)
        ).scalar_one_or_none()
        if counted is not None:
            db.commit()
            return
        if db.scalar(select(ExtractUsage.id).where(*todays)) is not None:
            db.rollback()
            raise HTTPException(status_code=429, detail=TOO_MANY)
        db.add(ExtractUsage(user_id=user.id, day=day, count=1))
        try:
            db.commit()
            return
        except IntegrityError:
            # Two first calls of the day at once: the other one created the row, so count on it.
            db.rollback()
            if attempt == 1:
                raise


def _fields_out(fields: JobFields, source: Literal["page", "ai"]) -> JobExtractOut:
    """Cut each field to what a job can hold, so the filled form passes the job's own checks."""
    return JobExtractOut(
        title=fields.title[:200],
        company=fields.company[:200],
        location=fields.location[:200],
        url=fields.url if len(fields.url) <= 500 else "",
        description=fields.description[:MAX_JOB_TEXT],
        source=source,
    )


# Plain `def`: the page fetch and the Gemini call block, so they run in FastAPI's thread pool.
@router.post("/extract", response_model=JobExtractOut)
def extract_job_fields(
    body: JobExtractIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    fetch: Callable[[str], FetchedPage] = Depends(get_page_fetcher),
    ask: Ask | None = Depends(get_gemini),
) -> JobExtractOut:
    """Fills in a job's fields from a pasted post or link. Nothing is saved."""
    _count_extract(db, user)
    text = body.text or ""
    page_url = ""
    if body.url is not None:
        try:
            page = fetch(body.url)
        except PageRefused:
            raise HTTPException(status_code=422, detail=PRIVATE_LINK) from None
        except PageUnreadable:
            raise HTTPException(status_code=422, detail=UNREADABLE) from None
        from_page = job_from_html(page.html, page.url)
        if from_page is not None:
            return _fields_out(from_page, "page")
        text, page_url = page_text(page.html), page.url
        if not text:
            raise HTTPException(status_code=422, detail=UNREADABLE)
    if ask is None:
        raise HTTPException(status_code=503, detail=NOT_SET_UP)
    try:
        fields = extract_job(text, ask)
    except ExtractFailed:
        raise HTTPException(status_code=502, detail=GEMINI_FAILED) from None
    if page_url and not fields.url:
        fields.url = page_url
    return _fields_out(fields, "ai")
