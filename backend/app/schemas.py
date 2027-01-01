import re
from datetime import date, datetime, timezone
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.models import Stage

MAX_PASSWORD_BYTES = 72  # bcrypt ignores or rejects anything longer


def _as_utc(value: datetime) -> datetime:
    # SQLite returns naive datetimes; every stored time is UTC.
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


UtcDatetime = Annotated[datetime, AfterValidator(_as_utc)]


class RegisterIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8, max_length=64)

    @field_validator("email", mode="before")
    @classmethod
    def normalise_email(cls, value: object) -> object:
        return value.strip().lower() if isinstance(value, str) else value

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Enter your name.")
        return value

    @field_validator("password")
    @classmethod
    def password_fits_bcrypt(cls, value: str) -> str:
        if len(value.encode()) > MAX_PASSWORD_BYTES:
            raise ValueError("Password is too long. Use fewer special characters.")
        return value


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: str
    target_role: str | None
    key_skills: list[str]
    created_at: UtcDatetime

    @field_validator("key_skills", mode="before")
    @classmethod
    def none_is_empty(cls, value: object) -> object:
        return [] if value is None else value


class ResumePatchIn(BaseModel):
    """PATCH /resumes/{id}: rename it, or make it the default (FR-06). Only `is_default: true` is allowed."""

    label: str | None = None
    is_default: bool | None = None

    @field_validator("label")
    @classmethod
    def check_label(cls, value: str | None) -> str | None:
        return None if value is None else _required(value, "Enter a name for this resume.", 100)

    @field_validator("is_default")
    @classmethod
    def only_true(cls, value: bool | None) -> bool | None:
        if value is False:
            raise ValueError("To change the default, set another resume as default.")
        return value


MAX_KEY_SKILLS = 30
MAX_SKILL_LENGTH = 50


class ProfileIn(BaseModel):
    """PUT /me: the whole profile. Email and password are not changed here."""

    name: str
    target_role: str | None = None
    key_skills: list[str] = []

    @field_validator("name")
    @classmethod
    def check_name(cls, value: str) -> str:
        return _required(value, "Enter your name.", 100)

    @field_validator("target_role")
    @classmethod
    def check_target_role(cls, value: str | None) -> str | None:
        return _optional(value, 100)

    @field_validator("key_skills")
    @classmethod
    def check_key_skills(cls, value: list[str]) -> list[str]:
        skills: list[str] = []
        seen: set[str] = set()
        for raw in value:
            skill = raw.strip()
            if not skill or skill.casefold() in seen:
                continue
            if len(skill) > MAX_SKILL_LENGTH:
                raise ValueError(f"Keep each skill under {MAX_SKILL_LENGTH} characters.")
            seen.add(skill.casefold())
            skills.append(skill)
        if len(skills) > MAX_KEY_SKILLS:
            raise ValueError(f"List up to {MAX_KEY_SKILLS} skills.")
        return skills


class TokenOut(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"


class ResumeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    label: str
    file_name: str
    sections: dict[str, str]
    skills: list[str]
    is_default: bool
    uploaded_at: UtcDatetime


class AtsReport(BaseModel):
    """The format check's facts; the page turns them into words. File facts are None
    for a Word file's page count, and for a resume built from text."""

    file_type: Literal["pdf", "docx"] | None
    pages: int | None
    images: int | None
    tables: int | None
    missing_sections: list[str]
    has_cgpa: bool
    has_muet: bool
    has_spm_stpm: bool
    personal: list[str]


class ResumeDetailOut(ResumeOut):
    raw_text: str
    ats: AtsReport | None = None


MAX_JOB_TEXT = 20_000
URL_PATTERN = re.compile(r"^https?://\S+$", re.IGNORECASE)


def _required(value: str, message: str, max_length: int) -> str:
    value = value.strip()
    if not value:
        raise ValueError(message)
    if len(value) > max_length:
        raise ValueError(f"Use at most {max_length} characters.")
    return value


def _optional(value: str | None, max_length: int) -> str | None:
    value = (value or "").strip()
    if len(value) > max_length:
        raise ValueError(f"Use at most {max_length} characters.")
    return value or None


class JobIn(BaseModel):
    title: str
    company: str
    location: str | None = None
    url: str | None = None
    text: str

    @field_validator("title")
    @classmethod
    def check_title(cls, value: str) -> str:
        return _required(value, "Enter the job title.", 200)

    @field_validator("company")
    @classmethod
    def check_company(cls, value: str) -> str:
        return _required(value, "Enter the company name.", 200)

    @field_validator("location")
    @classmethod
    def check_location(cls, value: str | None) -> str | None:
        return _optional(value, 200)

    @field_validator("url")
    @classmethod
    def check_url(cls, value: str | None) -> str | None:
        value = _optional(value, 500)
        if value is not None and not URL_PATTERN.match(value):
            raise ValueError("Enter a link that starts with http:// or https://.")
        return value

    @field_validator("text")
    @classmethod
    def check_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Paste the job description.")
        if len(value) > MAX_JOB_TEXT:
            raise ValueError("The job description is too long. Paste at most 20,000 characters.")
        return value


class JobOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    company: str
    location: str | None
    url: str | None
    raw_text: str
    skills: list[str]
    created_at: UtcDatetime


MAX_PASTE = 50_000
MAX_LINK = 2_000
EXTRACT_EMPTY = "Paste the job post or its link."


class JobExtractIn(BaseModel):
    """A pasted job post or one link to it; exactly one of the two."""

    text: str | None = None
    url: str | None = None

    @field_validator("text")
    @classmethod
    def check_text(cls, value: str | None) -> str | None:
        value = (value or "").strip()
        if len(value) > MAX_PASTE:
            raise ValueError("Paste at most 50,000 characters.")
        return value or None

    @field_validator("url")
    @classmethod
    def check_url(cls, value: str | None) -> str | None:
        value = (value or "").strip()
        if value and (len(value) > MAX_LINK or not URL_PATTERN.match(value)):
            raise ValueError("Enter a link that starts with http:// or https://.")
        return value or None

    @model_validator(mode="after")
    def one_of_text_or_url(self) -> "JobExtractIn":
        if (self.text is None) == (self.url is None):
            raise ValueError(EXTRACT_EMPTY)
        return self


class JobExtractOut(BaseModel):
    title: str
    company: str
    location: str
    url: str
    description: str
    source: Literal["page", "ai"]


class MatchIn(BaseModel):
    resume_id: int
    job_id: int


class MatchResumeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    label: str


class MatchJobOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    company: str
    location: str | None
    url: str | None


class Suggestion(BaseModel):
    """One rewritten resume bullet (FR-12); also the JSON shape Gemini answers in."""

    original: str
    rewritten: str
    added_keywords: list[str]


class SuggestionsIn(BaseModel):
    # The missing skills the user says they have (M4 plan U3). Checked against the match in the route.
    skills: list[str]


class MatchOut(BaseModel):
    id: int
    total_score: int
    keyword_score: float | None
    similarity_score: float
    section_score: float
    matched: list[str]
    missing: list[str]
    sections_found: list[str]
    resume: MatchResumeOut
    job: MatchJobOut
    warning: str | None
    created_at: UtcDatetime
    # The application saved for this match's job, if any.
    application_id: int | None
    # None until the user first asks for suggestions.
    suggestions: list[Suggestion] | None


class ApplicationCreateIn(BaseModel):
    match_id: int


class ApplicationMatchOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    total_score: int


class ApplicationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    stage: Stage
    responded: bool
    date_applied: date | None
    follow_up_date: date | None
    contact_name: str | None
    notes: str | None
    updated_at: UtcDatetime
    job: MatchJobOut
    resume: MatchResumeOut | None
    match: ApplicationMatchOut | None


STAGE_ERROR = "Choose one of the five stages."


class ApplicationPatchIn(BaseModel):
    """Only the fields a request sends change (`model_fields_set`); null clears the optional ones."""

    stage: Stage | None = None
    date_applied: date | None = None
    contact_name: str | None = None
    notes: str | None = None
    follow_up_date: date | None = None

    @field_validator("stage", mode="before")
    @classmethod
    def check_stage(cls, value: object) -> object:
        if value not in {stage.value for stage in Stage}:
            raise ValueError(STAGE_ERROR)
        return value

    @field_validator("contact_name")
    @classmethod
    def check_contact_name(cls, value: str | None) -> str | None:
        return _optional(value, 200)

    @field_validator("notes")
    @classmethod
    def check_notes(cls, value: str | None) -> str | None:
        return _optional(value, 5000)


class ResumeStatsOut(BaseModel):
    """One resume version's sent applications and how many got a response (M4 plan U6)."""

    resume_id: int
    label: str
    applications: int
    responses: int


class WeekCount(BaseModel):
    week_start: date  # a Monday
    count: int


class StatsOut(BaseModel):
    """GET /stats (FR-19). Rates are 0 to 1, or None when nothing could be counted yet."""

    total: int
    by_stage: dict[Stage, int]
    response_rate: float | None
    offer_rate: float | None
    interview_to_offer: float | None
    average_score: int | None
    follow_ups_due: list[ApplicationOut]
    overdue: list[ApplicationOut]
    stale: list[ApplicationOut]
    by_resume: list[ResumeStatsOut]
    weekly: list[WeekCount]  # applications sent per week, oldest first
