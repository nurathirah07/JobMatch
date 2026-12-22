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


def _match_heading(line: str, in_section: bool) -> tuple[str, str] | None:
    """Return (section key, inline content) when the line is a heading, else None.

    Inside an open section, sub-labels are content, not headings:
    - an inline stop word ("Languages: Python, Java") never ends the section;
    - an inline synonym ("Technologies: React") switches only when it is the plain section name
      ("Skills: ...") or written in capitals;
    - a stop word on its own line ("Leadership") ends the section only when written in capitals
      or followed by a colon.
    """
    rest = _LEADING_MARK.sub("", line).strip()
    whole = rest.rstrip(":").strip()
    key = _HEADING_TO_KEY.get(whole.lower())
    if key == _STOP:
        if not in_section or whole.isupper() or rest.endswith(":"):
            return _STOP, ""
        return None
    if key:
        return key, ""
    if ":" in rest:
        before, after = (part.strip() for part in rest.split(":", 1))
        key = _HEADING_TO_KEY.get(before.lower())
        if key and key != _STOP and after:
            if not in_section or before.lower() in SECTION_KEYS or before.isupper():
                return key, after
    return None


def detect_sections(text: str) -> dict[str, str]:
    collected: dict[str, list[str]] = {}
    current: str | None = None
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        heading = _match_heading(line, in_section=current not in (None, _STOP))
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
