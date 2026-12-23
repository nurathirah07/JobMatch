import pytest

from app.services.scoring import (
    clean_text,
    keyword_score,
    score_match,
    section_score,
    similarity_score,
    total_score,
)

ALL_SECTIONS = {
    "skills": "Python, Docker",
    "education": "BSc Computer Science",
    "experience": "Intern at Acme",
    "projects": "JobMatch",
}


@pytest.mark.parametrize(
    "args,expected",
    [
        ((1.0, 1.0, 1.0), 100),
        ((0.0, 0.0, 0.0), 0),
        ((0.5, 0.3, 0.75), 47),
        ((0.25, 0.1, 0.5), 23),
        ((None, 0.4, 1.0), 55),
        ((None, 0.0, 0.0), 0),
    ],
)
def test_total_score(args, expected):
    assert total_score(*args) == expected


def test_clean_text_lemmatises_and_drops_stop_words():
    assert clean_text("The developers were developing REST APIs!") == "developer develop rest api"


def test_keyword_score():
    assert keyword_score(["Python", "SQL"], ["Python"]) == 0.5
    assert keyword_score([], ["Python"]) is None


def test_section_score_ignores_blank_sections():
    assert section_score({"skills": "x", "education": "y", "projects": "  "}) == 0.5
    assert section_score({}) == 0.0


def test_similarity():
    text = "Python developer building REST APIs"
    assert similarity_score(text, text) == 1.0
    assert similarity_score("Python developer building APIs", "Registered nurse caring for patients") == 0.0
    assert similarity_score("", text) == 0.0


def test_resume_with_every_job_skill_and_all_sections():
    scores = score_match("Python and Docker developer", ALL_SECTIONS, "We need Python and Docker.")
    assert scores.keyword == 1.0
    assert scores.section == 1.0
    assert scores.matched == ["Docker", "Python"]
    assert scores.missing == []


def test_job_with_no_known_skill():
    scores = score_match("Python developer", ALL_SECTIONS, "We need a friendly barista for our cafe.")
    assert scores.keyword is None
    assert scores.matched == scores.missing == []
    assert scores.total == total_score(None, scores.similarity, scores.section)
