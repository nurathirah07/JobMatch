from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from fastapi.responses import StreamingResponse
from fastapi.exceptions import RequestValidationError
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.clock import today
from app.db import get_db
from app.deps import get_current_user
from app.models import Application, JobDescription, MatchResult, Stage, User
from app.routers.match import NOT_FOUND as MATCH_NOT_FOUND
from app.schemas import STAGE_ERROR, ApplicationCreateIn, ApplicationOut, ApplicationPatchIn
from app.services.export import applications_csv

router = APIRouter(prefix="/applications", tags=["applications"])

NOT_FOUND = "Application not found."
FUTURE_DATE = "The date applied cannot be in the future."
PAST_FOLLOW_UP = "The follow-up date cannot be in the past."
DATE_RANGE = "The start date must be on or before the end date."
RESPONDED_STAGES = {Stage.interview, Stage.offer}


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


def _query_error(name: str, message: str) -> RequestValidationError:
    return RequestValidationError([{"loc": ("query", name), "msg": message, "type": "value_error"}])


@router.get("", response_model=list[ApplicationOut])
def list_applications(
    stage: str | None = None,
    company: str | None = Query(None, max_length=200),
    date_from: date | None = Query(None, alias="from"),
    date_to: date | None = Query(None, alias="to"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[Application]:
    """FR-18: filter by stage, company (contains, any case) and the date applied (both ends included)."""
    query = select(Application).where(Application.user_id == user.id)
    if stage is not None:
        if stage not in {item.value for item in Stage}:
            raise _query_error("stage", STAGE_ERROR)
        query = query.where(Application.stage == Stage(stage))
    if company and company.strip():
        pattern = company.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        query = query.where(
            Application.job_id.in_(
                select(JobDescription.id).where(JobDescription.company.ilike(f"%{pattern}%", escape="\\"))
            )
        )
    if date_from and date_to and date_from > date_to:
        raise _query_error("from", DATE_RANGE)
    if date_from:
        query = query.where(Application.date_applied >= date_from)
    if date_to:
        query = query.where(Application.date_applied <= date_to)
    return list(db.scalars(query.order_by(Application.updated_at.desc(), Application.id.desc())))


# Declared before /{application_id}, so "export" is never read as an id.
@router.get("/export")
def export_applications(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> StreamingResponse:
    query = (
        select(Application)
        .where(Application.user_id == user.id)
        .order_by(Application.updated_at.desc(), Application.id.desc())
    )
    applications = list(db.scalars(query).unique())
    filename = f"jobmatch-applications-{today().isoformat()}.csv"
    return StreamingResponse(
        applications_csv(applications),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/{application_id}", response_model=ApplicationOut)
def get_application(
    application_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> Application:
    return own_application(db, user, application_id)


@router.patch("/{application_id}", response_model=ApplicationOut)
def update_application(
    application_id: int,
    body: ApplicationPatchIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Application:
    application = own_application(db, user, application_id)
    sent = body.model_fields_set

    if "date_applied" in sent and body.date_applied is not None and body.date_applied > today():
        raise RequestValidationError(
            [{"loc": ("body", "date_applied"), "msg": FUTURE_DATE, "type": "value_error"}]
        )

    if "follow_up_date" in sent and body.follow_up_date is not None and body.follow_up_date < today():
        raise RequestValidationError(
            [{"loc": ("body", "follow_up_date"), "msg": PAST_FOLLOW_UP, "type": "value_error"}]
        )

    for field in sent - {"stage"}:
        setattr(application, field, getattr(body, field))

    if "stage" in sent and body.stage is not None:
        application.stage = body.stage
        if body.stage in RESPONDED_STAGES:
            # Sticky: an application that reached Interview or Offer counts as a response for good.
            application.responded = True
        if body.stage == Stage.offer:
            application.offered = True
        if body.stage == Stage.applied and "date_applied" not in sent and application.date_applied is None:
            application.date_applied = today()

    db.commit()
    db.refresh(application)
    return application


@router.delete("/{application_id}", status_code=204)
def delete_application(
    application_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> Response:
    db.delete(own_application(db, user, application_id))
    db.commit()
    return Response(status_code=204)
