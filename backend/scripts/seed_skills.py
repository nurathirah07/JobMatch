"""Copy backend/data/skills.csv into the skills table and refresh stored skill lists.

Run from backend/ after changing skills.csv:

    .venv\\Scripts\\python.exe -m scripts.seed_skills

Matching reads the CSV directly, so this keeps the table (the spec's data model)
and the skills shown on resumes and jobs in step with it.
"""

from dataclasses import dataclass
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import JobDescription, Resume, Skill
from app.services.skills import SKILLS_CSV, extract_skills, load_skills


@dataclass
class SeedReport:
    total: int
    added: int
    updated: int
    removed: int
    resumes: int
    jobs: int


def seed(db: Session, path: Path = SKILLS_CSV) -> SeedReport:
    """Upsert the skills table from `path`, then re-extract skills on every resume and job.

    The re-extraction uses the app's skill list (SKILLS_CSV), whatever `path` is.
    """
    entries = load_skills(path)
    existing = {skill.name: skill for skill in db.scalars(select(Skill))}
    added = updated = 0
    for entry in entries:
        values = {"aliases": list(entry.aliases), "category": entry.category, "exact_case": entry.exact_case}
        row = existing.pop(entry.name, None)
        if row is None:
            db.add(Skill(name=entry.name, **values))
            added += 1
        elif any(getattr(row, field) != value for field, value in values.items()):
            for field, value in values.items():
                setattr(row, field, value)
            updated += 1
    for row in existing.values():
        db.delete(row)

    resumes = list(db.scalars(select(Resume)))
    for resume in resumes:
        resume.skills = extract_skills(resume.raw_text)
    jobs = list(db.scalars(select(JobDescription)))
    for job in jobs:
        job.skills = extract_skills(job.raw_text)
    db.commit()
    return SeedReport(len(entries), added, updated, len(existing), len(resumes), len(jobs))


def main() -> None:
    from app.db import SessionLocal

    with SessionLocal() as db:
        report = seed(db)
    print(
        f"Skills: {report.total} in the list ({report.added} added, {report.updated} updated, "
        f"{report.removed} removed). Refreshed {report.resumes} resumes and {report.jobs} jobs."
    )


if __name__ == "__main__":
    main()
