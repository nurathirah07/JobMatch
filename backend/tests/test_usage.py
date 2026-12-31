from datetime import date

import pytest
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import sessionmaker

import app.services.usage as usage_module
from app.db import Base, make_engine
from app.models import AiUsage, User
from app.services.usage import count_use

DAY = date(2026, 12, 23)
TOO_MANY = "Too many today."


@pytest.fixture
def sessions(tmp_path, monkeypatch):
    """A file database, so two sessions really are two connections (moved from the M3 fill-in tests)."""
    engine = make_engine(f"sqlite:///{tmp_path / 'cap.db'}")
    Base.metadata.create_all(engine)
    monkeypatch.setattr(usage_module, "today", lambda: DAY)
    yield sessionmaker(bind=engine)
    engine.dispose()


def make_owner(Session):
    with Session() as setup:
        user = User(name="Siti", email="siti@example.com", password_hash="x")
        setup.add(user)
        setup.commit()
        return user.id


def test_two_calls_that_read_the_same_count_both_count(sessions):  # M3 final review, Important 3
    Session = sessions
    user_id = make_owner(Session)
    with Session() as setup:
        setup.add(AiUsage(user_id=user_id, day=DAY, kind="extract", count=5))
        setup.commit()
    first, second = Session(), Session()
    try:
        # Both sessions have read count 5 before either adds; keep the rows referenced, because
        # a session holds loaded rows only while something refers to them.
        read = [session.scalar(select(AiUsage).where(AiUsage.user_id == user_id)) for session in (first, second)]
        assert [row.count for row in read] == [5, 5]
        count_use(first, first.get(User, user_id), "extract", 30, TOO_MANY)
        count_use(second, second.get(User, user_id), "extract", 30, TOO_MANY)
        with Session() as check:
            assert check.scalar(select(AiUsage.count).where(AiUsage.user_id == user_id)) == 7
    finally:
        first.close()
        second.close()


def test_kinds_count_apart(sessions):
    Session = sessions
    user_id = make_owner(Session)
    with Session() as db:
        user = db.get(User, user_id)
        for _ in range(10):
            count_use(db, user, "suggest", 10, TOO_MANY)
        count_use(db, user, "extract", 30, TOO_MANY)
        with pytest.raises(HTTPException) as refused:
            count_use(db, user, "suggest", 10, TOO_MANY)
        assert (refused.value.status_code, refused.value.detail) == (429, TOO_MANY)
        counts = dict(db.execute(select(AiUsage.kind, AiUsage.count).where(AiUsage.user_id == user_id)).all())
        assert counts == {"suggest": 10, "extract": 1}
