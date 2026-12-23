from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user
from app.models import JobDescription, User
from app.schemas import JobIn, JobOut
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
