"""All of a user's applications as a CSV file (FR-21, M5 plan V7)."""

import csv
import io
from collections.abc import Iterator

from app.clock import malaysian_day
from app.models import Application

HEADER = (
    "Company", "Job title", "Location", "Link", "Stage", "Date applied", "Follow-up date",
    "Contact", "Notes", "Match score", "Resume", "Last updated",
)
# A spreadsheet treats a cell starting with one of these as a formula (OWASP CSV injection).
_FORMULA_STARTS = ("=", "+", "-", "@", "\t", "\r")


def safe_cell(value: str) -> str:
    """The text as a spreadsheet should show it: a leading ' stops it from running as a formula."""
    return "'" + value if value.startswith(_FORMULA_STARTS) else value


def _line(values: tuple[str, ...]) -> str:
    buffer = io.StringIO()
    csv.writer(buffer).writerow(values)
    return buffer.getvalue()


def _row(a: Application) -> tuple[str, ...]:
    text = (a.job.company, a.job.title, a.job.location, a.job.url)
    return (
        *(safe_cell(value or "") for value in text),
        a.stage.value.capitalize(),
        a.date_applied.isoformat() if a.date_applied else "",
        a.follow_up_date.isoformat() if a.follow_up_date else "",
        safe_cell(a.contact_name or ""),
        safe_cell(a.notes or ""),
        str(a.match.total_score) if a.match is not None else "",
        safe_cell(a.resume.label) if a.resume is not None else "",
        malaysian_day(a.updated_at).isoformat(),
    )


def applications_csv(applications: list[Application]) -> Iterator[str]:
    """A byte order mark first, so Excel reads Malay and Chinese names as UTF-8, then the rows."""
    yield "\ufeff"
    yield _line(HEADER)
    for application in applications:
        yield _line(_row(application))
