import re

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.deps import get_current_user
from app.models import Resume, User
from app.schemas import ResumeDetailOut, ResumeOut, ResumePatchIn
from app.services.ats import check_resume
from app.services.extract import ExtractionError, UnsupportedFileType, extract_text, file_type
from app.services.sections import detect_sections
from app.services.skills import extract_skills

router = APIRouter(prefix="/resumes", tags=["resumes"])

NOT_FOUND = "Resume not found."


def _clean_file_name(raw: str | None) -> str:
    name = re.split(r"[\\/]", raw or "")[-1].strip()
    return name[:255] or "resume"


def _default_label(file_name: str) -> str:
    stem = file_name.rsplit(".", 1)[0] if "." in file_name else file_name
    return (stem.strip() or "Resume")[:100]


def own_resume(db: Session, user: User, resume_id: int) -> Resume:
    resume = db.scalar(select(Resume).where(Resume.id == resume_id, Resume.user_id == user.id))
    if resume is None:
        raise HTTPException(status_code=404, detail=NOT_FOUND)
    return resume


# Plain `def`: FastAPI runs it in its thread pool, so slow PDF parsing does not block other requests.
@router.post("", status_code=201, response_model=ResumeOut)
def upload_resume(
    file: UploadFile = File(...),
    label: str | None = Form(None, max_length=100),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Resume:
    max_mb = get_settings().max_upload_mb
    max_bytes = max_mb * 1024 * 1024
    data = file.file.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise HTTPException(status_code=413, detail=f"The file is larger than {max_mb} MB.")
    file_name = _clean_file_name(file.filename)
    try:
        text = extract_text(data, file_name)
    except ExtractionError as error:
        status = 415 if isinstance(error, UnsupportedFileType) else 422
        raise HTTPException(status_code=status, detail=error.message) from error
    sections = detect_sections(text)
    has_resume = db.scalar(select(Resume.id).where(Resume.user_id == user.id).limit(1)) is not None
    resume = Resume(
        user_id=user.id,
        label=(label or "").strip() or _default_label(file_name),
        file_name=file_name,
        raw_text=text,
        sections=sections,
        skills=extract_skills(text),
        ats=check_resume(data, file_type(data, file_name), text, sections),
        is_default=not has_resume,
    )
    db.add(resume)
    db.commit()
    db.refresh(resume)
    return resume


@router.get("", response_model=list[ResumeOut])
def list_resumes(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> list[Resume]:
    query = select(Resume).where(Resume.user_id == user.id).order_by(Resume.uploaded_at.desc(), Resume.id.desc())
    return list(db.scalars(query))


@router.get("/{resume_id}", response_model=ResumeDetailOut)
def get_resume(resume_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Resume:
    return own_resume(db, user, resume_id)


@router.delete("/{resume_id}", status_code=204)
def delete_resume(resume_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Response:
    resume = own_resume(db, user, resume_id)
    was_default = resume.is_default
    db.delete(resume)
    db.flush()
    if was_default:
        # The newest remaining version becomes the default (M4 plan U12).
        newest = db.scalar(
            select(Resume).where(Resume.user_id == user.id).order_by(Resume.uploaded_at.desc(), Resume.id.desc())
        )
        if newest is not None:
            newest.is_default = True
    db.commit()
    return Response(status_code=204)


@router.patch("/{resume_id}", response_model=ResumeOut)
def update_resume(
    resume_id: int, body: ResumePatchIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> Resume:
    resume = own_resume(db, user, resume_id)
    if body.label is not None:
        resume.label = body.label
    if body.is_default:
        # Clear the others first, in its own statement, so Postgres never sees two defaults at once.
        db.execute(
            update(Resume).where(Resume.user_id == user.id, Resume.id != resume.id).values(is_default=False)
        )
        resume.is_default = True
    db.commit()
    db.refresh(resume)
    return resume
