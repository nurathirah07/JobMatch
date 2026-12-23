import pytest
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError, StatementError

from app.models import Application, JobDescription, MatchResult, Resume, Stage, User


def seed(db):
    user = User(name="Siti", email="siti@example.com", password_hash="x")
    db.add(user)
    db.flush()
    resume = Resume(user_id=user.id, label="CV", file_name="cv.pdf", raw_text="t", sections={}, skills=[])
    job = JobDescription(user_id=user.id, title="Dev", company="Acme", raw_text="jd", skills=[])
    db.add_all([resume, job])
    db.flush()
    match = MatchResult(
        user_id=user.id, resume_id=resume.id, job_id=job.id, total_score=70,
        keyword_score=0.8, similarity_score=0.3, section_score=1.0, matched=[], missing=[],
    )
    db.add(match)
    db.flush()
    application = Application(user_id=user.id, job_id=job.id, resume_id=resume.id, match_id=match.id)
    db.add(application)
    db.commit()
    return user, resume, job, match, application


def count(db, model):
    return db.scalar(select(func.count()).select_from(model))


def test_application_defaults(db_session):
    *_, application = seed(db_session)
    assert application.stage == Stage.saved
    assert application.responded is False
    assert db_session.execute(text("SELECT stage FROM applications")).scalar() == "saved"


def test_deleting_resume_deletes_matches_and_unlinks_applications(db_session):
    _, resume, _, _, application = seed(db_session)
    db_session.delete(resume)
    db_session.commit()
    db_session.expire_all()
    assert count(db_session, MatchResult) == 0
    assert application.resume_id is None
    assert application.match_id is None
    assert application.job_id is not None


def test_deleting_user_deletes_all_their_rows(db_session):
    user, *_ = seed(db_session)
    db_session.delete(user)
    db_session.commit()
    for model in (Resume, JobDescription, MatchResult, Application):
        assert count(db_session, model) == 0


def test_email_is_unique(db_session):
    seed(db_session)
    db_session.add(User(name="Other", email="siti@example.com", password_hash="y"))
    with pytest.raises(IntegrityError):
        db_session.commit()


def test_stage_rejects_unknown_value(db_session):
    *_, application = seed(db_session)
    application.stage = "hired"
    with pytest.raises(StatementError):
        db_session.commit()
