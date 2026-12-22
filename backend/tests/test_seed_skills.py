from sqlalchemy import select

from app.models import Resume, Skill, User
from scripts.seed_skills import seed

HEADER = "name,aliases,category,exact_case\n"


def write_csv(tmp_path, rows: str):
    path = tmp_path / "skills.csv"
    path.write_text(HEADER + rows, encoding="utf-8")
    return path


def test_seed_loads_every_row(db_session, tmp_path):
    path = write_csv(tmp_path, "Python,Python3,language,\nGo,Golang,language,yes\n")
    report = seed(db_session, path)
    assert (report.total, report.added) == (2, 2)
    go = db_session.scalar(select(Skill).where(Skill.name == "Go"))
    assert go.aliases == ["Golang"]
    assert go.category == "language"
    assert go.exact_case is True


def test_seed_twice_changes_nothing(db_session, tmp_path):
    path = write_csv(tmp_path, "Python,Python3,language,\n")
    seed(db_session, path)
    report = seed(db_session, path)
    assert (report.added, report.updated, report.removed) == (0, 0, 0)


def test_seed_updates_changed_rows(db_session, tmp_path):
    seed(db_session, write_csv(tmp_path, "Python,Python3,language,\n"))
    report = seed(db_session, write_csv(tmp_path, "Python,Python3|Py,language,\n"))
    assert report.updated == 1
    assert db_session.scalar(select(Skill).where(Skill.name == "Python")).aliases == ["Python3", "Py"]


def test_seed_removes_dropped_skills(db_session, tmp_path):
    seed(db_session, write_csv(tmp_path, "Python,,language,\nRust,,language,yes\n"))
    report = seed(db_session, write_csv(tmp_path, "Python,,language,\n"))
    assert report.removed == 1
    assert db_session.scalars(select(Skill.name)).all() == ["Python"]


def test_seed_refreshes_old_resumes(db_session):
    user = User(name="Siti", email="siti@example.com", password_hash="x")
    db_session.add(user)
    db_session.flush()
    resume = Resume(user_id=user.id, label="cv", file_name="cv.pdf", raw_text="Python and Docker", sections={}, skills=[])
    db_session.add(resume)
    db_session.commit()

    report = seed(db_session)

    db_session.refresh(resume)
    assert resume.skills == ["Docker", "Python"]
    assert report.resumes == 1
    assert report.total >= 300
