"""Build, or rebuild, the public demo account (M3 plan T10).

Run from backend/ with DEMO_EMAIL and DEMO_PASSWORD set (in .env or the shell):

    .venv\\Scripts\\python.exe -m scripts.seed_demo

It deletes the account with that email, if there is one, and builds it again: one
resume and nine jobs, each with a match and an application. The jobs, companies and
the person are fictional. Run it again to undo what visitors changed.
"""

import json
import sys
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.clock import today
from app.config import get_settings
from app.models import Application, JobDescription, MatchResult, Resume, Stage, User
from app.security import hash_password
from app.services.scoring import score_match
from app.services.sections import detect_sections
from app.services.skills import extract_skills

DEMO_DIR = Path(__file__).resolve().parent.parent / "data" / "demo"
RESPONDED = {Stage.interview, Stage.offer}


@dataclass(frozen=True)
class DemoReport:
    resumes: int
    jobs: int
    matches: int
    applications: int


def seed_demo(db: Session, email: str, password: str, data_dir: Path = DEMO_DIR) -> DemoReport:
    email = email.strip().lower()
    existing = db.scalar(select(User).where(User.email == email))
    if existing is not None:
        # The database cascades the delete to the user's resumes, jobs, matches and applications.
        db.delete(existing)
        db.flush()

    user = User(
        name="Aina Rahman",
        email=email,
        password_hash=hash_password(password),
        target_role="Junior Software Developer",
    )
    db.add(user)
    db.flush()

    resume_text = (data_dir / "resume.txt").read_text(encoding="utf-8")
    sections = detect_sections(resume_text)
    resume = Resume(
        user_id=user.id,
        label="Software Developer",
        file_name="aina-rahman-resume.pdf",
        raw_text=resume_text,
        sections=sections,
        skills=extract_skills(resume_text),
        is_default=True,
    )
    db.add(resume)
    db.flush()

    now = datetime.now(timezone.utc)
    entries = json.loads((data_dir / "jobs.json").read_text(encoding="utf-8"))
    for entry in entries:
        stage = Stage(entry["stage"])
        days_ago = entry["days_ago"]
        job = JobDescription(
            user_id=user.id,
            title=entry["title"],
            company=entry["company"],
            location=entry.get("location"),
            raw_text=entry["text"],
            skills=extract_skills(entry["text"]),
            created_at=now - timedelta(days=days_ago),
        )
        db.add(job)
        db.flush()

        scores = score_match(resume_text, sections, entry["text"])
        match = MatchResult(
            user_id=user.id,
            resume_id=resume.id,
            job_id=job.id,
            total_score=scores.total,
            keyword_score=scores.keyword,
            similarity_score=scores.similarity,
            section_score=scores.section,
            matched=scores.matched,
            missing=scores.missing,
            created_at=now - timedelta(days=days_ago),
        )
        db.add(match)
        db.flush()

        db.add(
            Application(
                user_id=user.id,
                job_id=job.id,
                resume_id=resume.id,
                match_id=match.id,
                stage=stage,
                # Rejected ones in the demo went through an interview first (plan Task 9).
                responded=stage in RESPONDED or stage == Stage.rejected,
                date_applied=None if stage == Stage.saved else today() - timedelta(days=days_ago),
                contact_name=entry.get("contact_name"),
                notes=entry.get("notes"),
                updated_at=now - timedelta(days=days_ago),
            )
        )

    db.commit()
    return DemoReport(resumes=1, jobs=len(entries), matches=len(entries), applications=len(entries))


def main() -> None:
    settings = get_settings()
    if not settings.demo_email.strip() or not settings.demo_password:
        print("Set DEMO_EMAIL and DEMO_PASSWORD first.")
        sys.exit(1)

    from app.db import SessionLocal

    with SessionLocal() as db:
        report = seed_demo(db, settings.demo_email, settings.demo_password)
    print(
        f"Demo account ready: {report.resumes} resume, {report.jobs} jobs, "
        f"{report.matches} matches, {report.applications} applications."
    )


if __name__ == "__main__":
    main()
