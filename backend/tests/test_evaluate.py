"""The score evaluation script (M5 plan V9, V10). Every person and company here is fictional."""

import pytest

from app.services.scoring import similarity_score
from scripts.evaluate import DEFAULT_WEIGHTS, EvaluationError, band_agrees, evaluate, load_pairs, main, render, weight_grid
from tests.fixture_files import docx_file, text_pdf

RESUME_LINES = [
    "SKILLS",
    "Python, SQL, React, Git, Docker",
    "EDUCATION",
    "Bachelor of Computer Science, Universiti Teknologi Malaysia, 2022 - 2026",
    "EXPERIENCE",
    "Intern at Kedai Data Sdn Bhd: built a stock report with Python and SQL",
    "PROJECTS",
    "Bus route planner for Johor Bahru written in React",
]
RESUME_SENTENCE = "built a stock report with Python and SQL"
JOBS = {
    "p1": "Junior Python developer. We use Python, SQL and Docker to keep our reports running every night.",
    "p2": "Frontend developer with React and TypeScript for our booking screens in Kuala Lumpur.",
    "p3": "Accounts clerk. Prepare invoices, chase payments and reconcile the bank statement each month.",
    "p4": "Data analyst with SQL, Excel and Power BI to explain sales trends to the managers.",
}
JOB_SENTENCE = "reconcile the bank statement each month"


def write_set(folder, ratings=None, resume_kind=None):
    """Four pairs rated 5, 4, 1, 3. resume_kind maps a pair to "pdf" or "docx" instead of "txt"."""
    ratings = ratings or {"p1": 5, "p2": 4, "p3": 1, "p4": 3}
    resume_kind = resume_kind or {}
    lines = ["pair,rating"] + [f"{name},{rating}" for name, rating in ratings.items()]
    (folder / "ratings.csv").write_text("\n".join(lines) + "\n", encoding="utf-8")
    for name in ratings:
        pair = folder / name
        pair.mkdir(exist_ok=True)
        (pair / "job.txt").write_text(JOBS.get(name, JOBS["p1"]), encoding="utf-8")
        kind = resume_kind.get(name, "txt")
        if kind == "pdf":
            (pair / "resume.pdf").write_bytes(text_pdf([RESUME_LINES]))
        elif kind == "docx":
            (pair / "resume.docx").write_bytes(docx_file(RESUME_LINES))
        else:
            (pair / "resume.txt").write_text("\n".join(RESUME_LINES), encoding="utf-8")
    return folder


def test_weight_grid_has_66_triples_summing_to_1():
    grid = weight_grid()
    assert len(grid) == 66
    assert len(set(grid)) == 66
    assert all(abs(sum(triple) - 1) < 1e-9 for triple in grid)
    assert DEFAULT_WEIGHTS in grid


@pytest.mark.parametrize(
    "rating, total, agrees",
    [(1, 49, True), (2, 50, False), (3, 50, True), (3, 69, True), (3, 70, False), (4, 70, True), (5, 69, False)],
)
def test_band_agrees(rating, total, agrees):
    assert band_agrees(rating, total) is agrees


def test_load_pairs_reads_txt_pdf_and_docx(tmp_path):
    write_set(tmp_path, resume_kind={"p1": "pdf", "p2": "docx"})
    pairs = load_pairs(tmp_path)
    assert [(pair.name, pair.rating) for pair in pairs] == [("p1", 5), ("p2", 4), ("p3", 1), ("p4", 3)]
    assert all(RESUME_SENTENCE in pair.resume_text for pair in pairs)
    assert all(set(pair.sections) == {"skills", "education", "experience", "projects"} for pair in pairs)
    assert pairs[2].job_text == JOBS["p3"]


def _no_job(folder):
    (folder / "p2" / "job.txt").unlink()


def _no_resume(folder):
    (folder / "p2" / "resume.txt").unlink()


def _rating_6(folder):
    (folder / "ratings.csv").write_text("pair,rating\np1,5\np2,6\n", encoding="utf-8")


def _listed_twice(folder):
    (folder / "ratings.csv").write_text("pair,rating\np1,5\np2,4\np1,3\n", encoding="utf-8")


def _no_ratings(folder):
    (folder / "ratings.csv").unlink()


@pytest.mark.parametrize(
    "break_it, message",
    [
        (_no_job, "Pair p2: job.txt is missing."),
        (_no_resume, "Pair p2: no resume.pdf, resume.docx or resume.txt."),
        (_rating_6, "Pair p2: the rating must be 1 to 5."),
        (_listed_twice, "Pair p1 is listed twice in ratings.csv."),
        (_no_ratings, "ratings.csv is missing."),
    ],
)
def test_load_pairs_stops_on_a_bad_folder(tmp_path, break_it, message):
    write_set(tmp_path)
    break_it(tmp_path)
    with pytest.raises(EvaluationError) as raised:
        load_pairs(tmp_path)
    assert str(raised.value) == message


def test_background_similarity_differs_from_the_pair_only_one():
    resume, job = "\n".join(RESUME_LINES), JOBS["p1"]
    pair_only = similarity_score(resume, job)
    with_background = similarity_score(resume, job, background=list(JOBS.values()))
    assert 0 <= pair_only <= 1 and 0 <= with_background <= 1
    assert with_background != pair_only


def test_evaluate_reports_default_and_best(tmp_path):
    report = evaluate(load_pairs(write_set(tmp_path)))
    assert report.pairs == 4
    assert [version.name for version in report.versions] == ["pair", "background", "rescaled"]
    for version in report.versions:
        assert version.default.weights == DEFAULT_WEIGHTS
        assert version.best.agreements >= version.default.agreements
        assert 0 <= version.default.agreements <= 4
    assert [row.name for row in report.rows] == ["p1", "p2", "p3", "p4"]
    assert all(0 <= row.default_total <= 100 for row in report.rows)


def test_evaluate_rho_is_none_for_constant_ratings(tmp_path):
    report = evaluate(load_pairs(write_set(tmp_path, ratings={"p1": 3, "p2": 3, "p3": 3, "p4": 3})))
    assert all(version.default.rho is None for version in report.versions)
    assert "n/a" in render(report)


def test_render_has_numbers_and_names_but_no_text(tmp_path):
    markdown = render(evaluate(load_pairs(write_set(tmp_path))))
    assert "p1" in markdown and "p4" in markdown
    assert "0.6 / 0.3 / 0.1" in markdown
    assert RESUME_SENTENCE not in markdown
    assert JOB_SENTENCE not in markdown
    assert "Kedai Data" not in markdown


def test_cli_writes_results_md(tmp_path, capsys):
    write_set(tmp_path)
    assert main(["--folder", str(tmp_path)]) == 0
    written = (tmp_path / "results.md").read_text(encoding="utf-8")
    assert "p3" in written
    assert written.strip() == capsys.readouterr().out.strip()


def test_cli_stops_with_one_line_on_a_bad_folder(tmp_path, capsys):
    write_set(tmp_path)
    _rating_6(tmp_path)
    assert main(["--folder", str(tmp_path)]) == 1
    assert capsys.readouterr().err.strip() == "Pair p2: the rating must be 1 to 5."
    assert not (tmp_path / "results.md").exists()


def test_default_total_is_the_apps_score(tmp_path):
    from app.services.scoring import score_match

    pairs = load_pairs(write_set(tmp_path))
    report = evaluate(pairs)
    assert [row.default_total for row in report.rows] == [
        score_match(pair.resume_text, pair.sections, pair.job_text).total for pair in pairs
    ]
