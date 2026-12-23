"""Score a resume against a job description.

Total = 100 x (0.6 x Keyword + 0.3 x Similarity + 0.1 x Section). When the job
names no known skill, the keyword part is undefined and the total becomes
100 x (0.75 x Similarity + 0.25 x Section), which keeps the 3:1 ratio of the
other two parts (roadmap G5).
"""

import logging
import math
from dataclasses import dataclass

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app.services.skills import extract_skills, get_nlp

logger = logging.getLogger(__name__)

SECTION_KEYS = ("skills", "education", "experience", "projects")


@dataclass
class MatchScores:
    total: int
    keyword: float | None
    similarity: float
    section: float
    matched: list[str]
    missing: list[str]


def clean_text(text: str) -> str:
    """Lowercase lemmas without stop words, punctuation or spaces. Used for TF-IDF only."""
    return " ".join(
        token.lemma_.lower() for token in get_nlp()(text) if not (token.is_stop or token.is_punct or token.is_space)
    )


def keyword_score(job_skills: list[str], resume_skills: list[str]) -> float | None:
    if not job_skills:
        return None
    found = set(resume_skills)
    return sum(skill in found for skill in job_skills) / len(job_skills)


def similarity_score(resume_text: str, job_text: str) -> float:
    resume_clean, job_clean = clean_text(resume_text), clean_text(job_text)
    if not resume_clean or not job_clean:
        return 0.0
    # Fitted on the pair only (roadmap G7); M5 checks whether a background set does better.
    matrix = TfidfVectorizer(ngram_range=(1, 2)).fit_transform([resume_clean, job_clean])
    return min(1.0, max(0.0, float(cosine_similarity(matrix[0], matrix[1])[0][0])))


def section_score(sections: dict[str, str]) -> float:
    return sum(bool((sections.get(key) or "").strip()) for key in SECTION_KEYS) / len(SECTION_KEYS)


def total_score(keyword: float | None, similarity: float, section: float) -> int:
    if keyword is None:
        raw = 0.75 * similarity + 0.25 * section
    else:
        raw = 0.6 * keyword + 0.3 * similarity + 0.1 * section
    # Round half up; the inner round() removes float noise such as 46.49999999.
    return max(0, min(100, math.floor(round(100 * raw, 6) + 0.5)))


def score_match(resume_text: str, resume_sections: dict[str, str], job_text: str) -> MatchScores:
    job_skills = extract_skills(job_text)
    resume_skills = set(extract_skills(resume_text))
    keyword = keyword_score(job_skills, sorted(resume_skills))
    similarity = similarity_score(resume_text, job_text)
    section = section_score(resume_sections)
    total = total_score(keyword, similarity, section)
    logger.info("match keyword=%s similarity=%.4f section=%.2f total=%d", keyword, similarity, section, total)
    return MatchScores(
        total=total,
        keyword=keyword,
        similarity=similarity,
        section=section,
        matched=[skill for skill in job_skills if skill in resume_skills],
        missing=[skill for skill in job_skills if skill not in resume_skills],
    )
