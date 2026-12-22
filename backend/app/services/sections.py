"""Find the skills, education, experience and projects sections of a resume by their headings."""

import re

SECTION_KEYS = ("skills", "education", "experience", "projects")

_HEADINGS: dict[str, tuple[str, ...]] = {
    "skills": (
        "skills", "technical skills", "skills & tools", "skills and tools", "core skills", "key skills",
        "technical expertise", "technologies", "tech stack", "competencies", "core competencies",
    ),
    "education": (
        "education", "academic background", "academic qualifications", "education background",
        "educational background", "qualifications",
    ),
    "experience": (
        "experience", "work experience", "professional experience", "employment history", "work history",
        "employment", "internship", "internships", "internship experience",
    ),
    "projects": (
        "projects", "personal projects", "academic projects", "key projects", "project experience",
        "selected projects", "final year project",
    ),
}
_STOP = "stop"
_STOP_HEADINGS = (
    "summary", "profile", "about me", "objective", "career objective", "certifications", "certificates",
    "awards", "achievements", "languages", "interests", "hobbies", "references", "activities",
    "extracurricular activities", "leadership", "volunteering", "publications", "contact",
)

_HEADING_TO_KEY = {heading: key for key, headings in _HEADINGS.items() for heading in headings}
_HEADING_TO_KEY.update({heading: _STOP for heading in _STOP_HEADINGS})
_LEADING_MARK = re.compile(r"^\s*(?:[•\-\*▪●◦■]|\d+[.)])\s*")


def _match_heading(line: str) -> tuple[str, str] | None:
    """Return (section key, inline content) when the line is a heading, else None."""
    rest = _LEADING_MARK.sub("", line).strip()
    lowered = rest.lower()
    whole = lowered.rstrip(":").strip()
    if whole in _HEADING_TO_KEY:
        return _HEADING_TO_KEY[whole], ""
    if ":" in rest:
        before, after = rest.split(":", 1)
        key = _HEADING_TO_KEY.get(before.strip().lower())
        if key and after.strip():
            return key, after.strip()
    return None


def detect_sections(text: str) -> dict[str, str]:
    collected: dict[str, list[str]] = {}
    current: str | None = None
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        heading = _match_heading(line)
        if heading:
            current, inline = heading
            if current != _STOP:
                collected.setdefault(current, [])
                if inline:
                    collected[current].append(inline)
            continue
        if current and current != _STOP:
            collected[current].append(line)
    return {key: "\n".join(lines) for key, lines in collected.items() if lines}
