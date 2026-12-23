from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user
from app.models import Application, MatchResult, User
from app.routers.match import NOT_FOUND as MATCH_NOT_FOUND
from app.schemas import ApplicationCreateIn, ApplicationOut

router = APIRouter(prefix="/applications", tags=["applications"])

NOT_FOUND = "Application not found."


def own_application(db: Session, user: User, application_id: int) -> Application:
    application = db.scalar(
        select(Application).where(Application.id == application_id, Application.user_id == user.id)
    )
    if application is None:
        raise HTTPException(status_code=404, detail=NOT_FOUND)
    return application


def _for_job(db: Session, user: User, job_id: int) -> Application | None:
    return db.scalar(select(Application).where(Application.job_id == job_id, Application.user_id == user.id))


@router.post("", status_code=201, response_model=ApplicationOut)
def create_application(
    body: ApplicationCreateIn,
    response: Response,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Application:
    match = db.scalar(select(MatchResult).where(MatchResult.id == body.match_id, MatchResult.user_id == user.id))
    if match is None:
        raise HTTPException(status_code=404, detail=MATCH_NOT_FOUND)

    # One application per job (plan T1): saving the job again returns the one already saved.
    existing = _for_job(db, user, match.job_id)
    if existing is not None:
        response.status_code = 200
        return existing

    application = Application(user_id=user.id, job_id=match.job_id, resume_id=match.resume_id, match_id=match.id)
    db.add(application)
    try:
        db.commit()
    except IntegrityError:
        # Another request saved the same job first; the unique index on job_id stopped this one.
        db.rollback()
        existing = _for_job(db, user, match.job_id)
        if existing is None:
            raise
        response.status_code = 200
        return existing
    db.refresh(application)
    return application


@router.get("", response_model=list[ApplicationOut])
def list_applications(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> list[Application]:
    query = (
        select(Application)
        .where(Application.user_id == user.id)
        .order_by(Application.updated_at.desc(), Application.id.desc())
    )
    return list(db.scalars(query))


@router.get("/{application_id}", response_model=ApplicationOut)
def get_application(
    application_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> Application:
    return own_application(db, user, application_id)


@router.delete("/{application_id}", status_code=204)
def delete_application(
    application_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> Response:
    db.delete(own_application(db, user, application_id))
    db.commit()
    return Response(status_code=204)
