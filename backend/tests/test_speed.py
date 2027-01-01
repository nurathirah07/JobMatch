"""NFR-01: a match for a 2-page resume returns within 3 seconds. Fictional text only."""

import time

from app.services.extract import extract_text
from app.services.scoring import score_match
from app.services.sections import detect_sections
from app.services.skills import warm_up
from tests.fixture_files import text_pdf

PAGE_ONE = [
    "SKILLS",
    "Python, JavaScript, TypeScript, React, Node.js, PostgreSQL, Docker, Git, REST APIs, Linux",
    "EDUCATION",
    "Bachelor of Computer Science (Software Engineering), Universiti Teknologi Malaysia, 2022 - 2026",
    "Final year project: a bus arrival predictor for Johor Bahru built with Python and scikit-learn",
    "EXPERIENCE",
] + [
    f"- Built and tested feature {n} of the stock report service with Python, SQL and Docker for the finance team"
    for n in range(1, 40)
]
PAGE_TWO = ["PROJECTS"] + [
    f"- Project {n}: a React and Node.js web app with a PostgreSQL database, deployed with Docker on Linux"
    for n in range(1, 45)
]
JOB_SENTENCES = [
    "We are hiring a junior software developer to join our platform team in Kuala Lumpur.",
    "You will build REST APIs in Python and Node.js and store data in PostgreSQL.",
    "Our frontend is written in React and TypeScript, and every service runs in Docker on Linux.",
    "You will write tests, review pull requests in Git and help keep the build green.",
    "Experience with Kubernetes, AWS or GraphQL is a plus but not required for this role.",
    "We value clear writing, steady delivery and care for the people who use what we build.",
]


def test_two_page_match_scores_in_under_3_seconds():
    resume_text = extract_text(text_pdf([PAGE_ONE, PAGE_TWO]), "cv.pdf")
    sections = detect_sections(resume_text)
    job_text = " ".join(JOB_SENTENCES * 6)
    assert len(job_text.split()) >= 400
    warm_up()

    started = time.perf_counter()
    scores = score_match(resume_text, sections, job_text)
    elapsed = time.perf_counter() - started

    assert scores.total > 0
    assert elapsed < 3.0, f"scoring took {elapsed:.2f} s"
