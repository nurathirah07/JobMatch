"""Daily limits for the AI features, counted per user, per Malaysian day and per kind (M4 plan U8)."""

from fastapi import HTTPException
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.clock import today
from app.models import AiUsage, User


def count_use(db: Session, user: User, kind: str, limit: int, too_many: str) -> None:
    """Counts one use of `kind` against the user's `limit` for today, or refuses it with 429."""
    day = today()
    todays = (AiUsage.user_id == user.id, AiUsage.day == day, AiUsage.kind == kind)
    for attempt in range(2):
        # One statement reads and adds, so calls made at the same moment cannot both count once.
        counted = db.execute(
            update(AiUsage)
            .where(*todays, AiUsage.count < limit)
            .values(count=AiUsage.count + 1)
            .returning(AiUsage.count)
        ).scalar_one_or_none()
        if counted is not None:
            db.commit()
            return
        if db.scalar(select(AiUsage.id).where(*todays)) is not None:
            db.rollback()
            raise HTTPException(status_code=429, detail=too_many)
        db.add(AiUsage(user_id=user.id, day=day, kind=kind, count=1))
        try:
            db.commit()
            return
        except IntegrityError:
            # Two first calls of the day at once: the other one created the row, so count on it.
            db.rollback()
            if attempt == 1:
                raise
