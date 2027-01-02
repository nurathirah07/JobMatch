"""Build, or rebuild, the public demo account (M3 plan T10).

Run from backend/ with DEMO_EMAIL and DEMO_PASSWORD set (in .env or the shell):

    .venv\\Scripts\\python.exe -m scripts.seed_demo

It deletes the account with that email, if there is one, and builds it again: two
resume versions and nine jobs, each with a match and an application, with follow-ups
due, one overdue and one gone quiet, so every Dashboard section has something in it
(M4 plan Task 13). The jobs, companies and the person are fictional. Run it again to
undo what visitors changed.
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
from app.services.ats import check_text
from app.services.scoring import score_match
from app.services.sections import detect_sections
from app.services.skills import extract_skills

DEMO_DIR = Path(__file__).resolve().parent.parent / "data" / "demo"
RESPONDED = {Stage.interview, Stage.offer}
SECOND_LABEL = "CV v2, projects first"


def projects_first(text: str) -> str:
    """The same resume with its Projects section moved up, under the name and role."""
    lines = text.rstrip().splitlines()
    skills, projects = lines.index("Skills"), lines.index("Projects")
    body = lines[skills:projects]
    while body and not body[-1].strip():
        body.pop()
    return "\n".join(lines[:skills] + lines[projects:] + [""] + body) + "\n"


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
        key_skills=["Python", "SQL", "React", "Git"],
    )
    db.add(user)
    db.flush()

    first_text = (data_dir / "resume.txt").read_text(encoding="utf-8")
    versions = {}
    for key, label, file_name, text in (
        ("v1", "Software Developer", "aina-rahman-resume.pdf", first_text),
        ("v2", SECOND_LABEL, "aina-rahman-resume-v2.pdf", projects_first(first_text)),
    ):
        sections = detect_sections(text)
        resume = Resume(
            user_id=user.id,
            label=label,
            file_name=file_name,
            raw_text=text,
            sections=sections,
            skills=extract_skills(text),
            # Built from text, so only the text facts: pages, images and tables show as not checked.
            ats=check_text(text, sections),
            is_default=key == "v1",
        )
        db.add(resume)
        versions[key] = resume
    db.flush()

    now = datetime.now(timezone.utc)
    entries = json.loads((data_dir / "jobs.json").read_text(encoding="utf-8"))
    for entry in entries:
        stage = Stage(entry["stage"])
        days_ago = entry["days_ago"]
        resume = versions[entry.get("resume", "v1")]
        follow_up = entry.get("follow_up_in_days")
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

        scores = score_match(resume.raw_text, resume.sections, entry["text"])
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
                offered=stage == Stage.offer,
                date_applied=None if stage == Stage.saved else today() - timedelta(days=days_ago),
                follow_up_date=None if follow_up is None else today() + timedelta(days=follow_up),
                contact_name=entry.get("contact_name"),
                notes=entry.get("notes"),
                updated_at=now - timedelta(days=days_ago),
            )
        )

    db.commit()
    return DemoReport(resumes=len(versions), jobs=len(entries), matches=len(entries), applications=len(entries))


def main() -> None:
    settings = get_settings()
    if not settings.demo_email.strip() or not settings.demo_password:
        print("Set DEMO_EMAIL and DEMO_PASSWORD first.")
        sys.exit(1)

    from app.db import SessionLocal

    with SessionLocal() as db:
        report = seed_demo(db, settings.demo_email, settings.demo_password)
    print(
        f"Demo account ready: {report.resumes} resumes, {report.jobs} jobs, "
        f"{report.matches} matches, {report.applications} applications."
    )


if __name__ == "__main__":
    main()
