"""GET /stats: the dashboard's numbers in one request (FR-19, M4 plan U4-U7).

A user has dozens of applications, not thousands, so one query loads them and Python counts.
"""

from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.clock import KUALA_LUMPUR, today
from app.db import get_db
from app.deps import get_current_user
from app.models import Application, Stage, User
from app.schemas import ResumeStatsOut, StatsOut, WeekCount

router = APIRouter(tags=["stats"])

FOLLOW_UP_WINDOW_DAYS = 3
STALE_AFTER_DAYS = 14
STALE_STAGES = {Stage.applied, Stage.interview}
WEEKS = 8


def _rate(part: int, whole: int) -> float | None:
    return round(part / whole, 3) if whole else None


def _weekly(sent: list[Application], day: date) -> list[WeekCount]:
    """Applications sent in each of the last WEEKS Monday-to-Sunday weeks, ending with this one."""
    this_monday = day - timedelta(days=day.weekday())
    mondays = [this_monday - timedelta(weeks=back) for back in range(WEEKS - 1, -1, -1)]
    counts = dict.fromkeys(mondays, 0)
    for a in sent:
        if a.date_applied is None:
            continue
        monday = a.date_applied - timedelta(days=a.date_applied.weekday())
        if monday in counts:
            counts[monday] += 1
    return [WeekCount(week_start=monday, count=count) for monday, count in counts.items()]


def _malaysian_day(moment: datetime) -> date:
    # SQLite hands back naive datetimes; they were stored in UTC.
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return moment.astimezone(KUALA_LUMPUR).date()


@router.get("/stats", response_model=StatsOut)
def read_stats(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> StatsOut:
    applications = list(db.scalars(select(Application).where(Application.user_id == user.id)).unique())
    day = today()

    sent = [a for a in applications if a.stage != Stage.saved]
    responded = sum(a.responded for a in sent)
    offered = sum(a.offered for a in sent)
    scores = [a.match.total_score for a in applications if a.match is not None]

    open_ones = [a for a in applications if a.stage != Stage.rejected]
    with_follow_up = sorted((a for a in open_ones if a.follow_up_date), key=lambda a: (a.follow_up_date, a.id))
    due = [a for a in with_follow_up if day <= a.follow_up_date <= day + timedelta(days=FOLLOW_UP_WINDOW_DAYS)]
    overdue = [a for a in with_follow_up if a.follow_up_date < day]
    stale_before = day - timedelta(days=STALE_AFTER_DAYS)
    stale = sorted(
        (a for a in open_ones if a.stage in STALE_STAGES and _malaysian_day(a.updated_at) < stale_before),
        key=lambda a: (a.updated_at, a.id),
    )

    by_resume: dict[int, ResumeStatsOut] = {}
    for a in sent:
        if a.resume is None:
            continue
        row = by_resume.setdefault(
            a.resume.id, ResumeStatsOut(resume_id=a.resume.id, label=a.resume.label, applications=0, responses=0)
        )
        row.applications += 1
        row.responses += int(a.responded)

    return StatsOut(
        total=len(applications),
        by_stage={stage: sum(a.stage == stage for a in applications) for stage in Stage},
        response_rate=_rate(responded, len(sent)),
        offer_rate=_rate(offered, len(sent)),
        interview_to_offer=_rate(offered, responded),
        average_score=round(sum(scores) / len(scores)) if scores else None,
        follow_ups_due=due,
        overdue=overdue,
        stale=stale,
        by_resume=sorted(by_resume.values(), key=lambda row: (-row.applications, row.label)),
        weekly=_weekly(sent, day),
    )
