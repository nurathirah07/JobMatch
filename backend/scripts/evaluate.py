"""How well does the match score agree with hand ratings? (M5 plan V9, V10; roadmap G7)

Put about 20 real resume and job pairs in backend/data/eval/ (git-ignored, never commit it):

    data/eval/ratings.csv       columns pair,rating   (rating 1 to 5, given before seeing any score)
    data/eval/<pair>/job.txt
    data/eval/<pair>/resume.pdf, resume.docx or resume.txt

Then, from backend/:

    .venv\\Scripts\\python.exe -m scripts.evaluate [--folder data/eval]

The report holds numbers and pair names only, never resume or job text, so it is safe to
read aloud or paste into the README. It is printed and written to <folder>/results.md.
"""

import argparse
import csv
import math
import sys
from dataclasses import dataclass
from pathlib import Path

from scipy.stats import spearmanr

from app.services.extract import ExtractionError, extract_text
from app.services.scoring import (
    DEFAULT_WEIGHTS,
    clean_text,
    cleaned_similarity,
    keyword_score,
    section_score,
    weighted_total,
)
from app.services.sections import detect_sections
from app.services.skills import extract_skills

__all__ = ["DEFAULT_WEIGHTS", "EvaluationError", "band_agrees", "evaluate", "load_pairs", "main", "render", "weight_grid"]

# The top of the similarity range seen on real pairs so far (roadmap G7).
RESCALE_TOP = 0.4
VERSIONS = ("pair", "background", "rescaled")
RESUME_FILES = ("resume.pdf", "resume.docx", "resume.txt")


class EvaluationError(Exception):
    """A problem with the evaluation folder, named in one sentence."""


@dataclass
class Pair:
    name: str
    rating: int
    resume_text: str
    sections: dict[str, str]
    job_text: str


@dataclass
class Fit:
    weights: tuple[float, float, float]
    rho: float | None
    agreements: int


@dataclass
class VersionResult:
    name: str
    default: Fit
    best: Fit


@dataclass
class PairRow:
    name: str
    rating: int
    keyword: float | None
    similarity: dict[str, float]
    section: float
    default_total: int


@dataclass
class Report:
    pairs: int
    versions: list[VersionResult]
    rows: list[PairRow]


def _read_ratings(folder: Path) -> list[tuple[str, str]]:
    path = folder / "ratings.csv"
    if not path.is_file():
        raise EvaluationError("ratings.csv is missing.")
    with path.open(encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        if not reader.fieldnames or {"pair", "rating"} - {name.strip() for name in reader.fieldnames}:
            raise EvaluationError("ratings.csv needs the columns pair and rating.")
        rows = [
            ((row.get("pair") or "").strip(), (row.get("rating") or "").strip())
            for row in ({key.strip(): value for key, value in raw.items() if key} for raw in reader)
        ]
    rows = [row for row in rows if row[0]]
    if not rows:
        raise EvaluationError("ratings.csv lists no pairs.")
    return rows


def _resume_text(folder: Path, name: str) -> str:
    for file_name in RESUME_FILES:
        path = folder / name / file_name
        if not path.is_file():
            continue
        if file_name.endswith(".txt"):
            return path.read_text(encoding="utf-8-sig")
        try:
            return extract_text(path.read_bytes(), file_name)
        except ExtractionError as error:
            raise EvaluationError(f"Pair {name}: {error.message}") from error
    raise EvaluationError(f"Pair {name}: no resume.pdf, resume.docx or resume.txt.")


def load_pairs(folder: Path) -> list[Pair]:
    """Every pair in ratings.csv, checked in full before anything is scored."""
    folder = Path(folder)
    seen: set[str] = set()
    checked: list[tuple[str, int]] = []
    for name, rating_text in _read_ratings(folder):
        if name in seen:
            raise EvaluationError(f"Pair {name} is listed twice in ratings.csv.")
        seen.add(name)
        if rating_text not in {"1", "2", "3", "4", "5"}:
            raise EvaluationError(f"Pair {name}: the rating must be 1 to 5.")
        checked.append((name, int(rating_text)))
    pairs = []
    for name, rating in checked:
        job_path = folder / name / "job.txt"
        if not job_path.is_file():
            raise EvaluationError(f"Pair {name}: job.txt is missing.")
        resume_text = _resume_text(folder, name)
        pairs.append(Pair(name, rating, resume_text, detect_sections(resume_text), job_path.read_text(encoding="utf-8-sig")))
    return pairs


def band_agrees(rating: int, total: int) -> bool:
    """A rating of 1-2 agrees with a total under 50, 3 with 50-69, and 4-5 with 70 or more."""
    if rating <= 2:
        return total < 50
    if rating == 3:
        return 50 <= total < 70
    return total >= 70


def weight_grid() -> list[tuple[float, float, float]]:
    """Every (keyword, similarity, section) weight triple in steps of 0.1 that sums to 1."""
    return [
        (round(k / 10, 1), round(s / 10, 1), round((10 - k - s) / 10, 1))
        for k in range(11)
        for s in range(11 - k)
    ]


def _rho(ratings: list[int], totals: list[int]) -> float | None:
    if len(ratings) < 3 or len(set(ratings)) < 2 or len(set(totals)) < 2:
        return None
    value = float(spearmanr(ratings, totals).statistic)
    return None if math.isnan(value) else round(value, 3)


def _fit(parts: list[tuple[int, float | None, float, float]], weights: tuple[float, float, float]) -> Fit:
    totals = [weighted_total(keyword, similarity, section, weights) for _, keyword, similarity, section in parts]
    ratings = [rating for rating, *_ in parts]
    agreements = sum(band_agrees(rating, total) for rating, total in zip(ratings, totals))
    return Fit(weights, _rho(ratings, totals), agreements)


def _distance(weights: tuple[float, float, float]) -> float:
    return sum(abs(a - b) for a, b in zip(weights, DEFAULT_WEIGHTS))


def evaluate(pairs: list[Pair]) -> Report:
    """Score each pair once, then try every weight triple for each similarity version."""
    job_clean = [clean_text(pair.job_text) for pair in pairs]
    rows = []
    for pair, job in zip(pairs, job_clean):
        resume = clean_text(pair.resume_text)
        pair_only = cleaned_similarity(resume, job)
        similarity = {
            "pair": pair_only,
            "background": cleaned_similarity(resume, job, job_clean),
            "rescaled": min(1.0, pair_only / RESCALE_TOP),
        }
        keyword = keyword_score(extract_skills(pair.job_text), extract_skills(pair.resume_text))
        section = section_score(pair.sections)
        rows.append(
            PairRow(pair.name, pair.rating, keyword, similarity, section,
                    weighted_total(keyword, similarity["pair"], section, DEFAULT_WEIGHTS))
        )

    versions = []
    for name in VERSIONS:
        parts = [(row.rating, row.keyword, row.similarity[name], row.section) for row in rows]
        fits = [_fit(parts, weights) for weights in weight_grid()]
        best = max(
            fits,
            key=lambda fit: (fit.agreements, -math.inf if fit.rho is None else fit.rho, -_distance(fit.weights)),
        )
        versions.append(VersionResult(name, _fit(parts, DEFAULT_WEIGHTS), best))
    return Report(len(rows), versions, rows)


def _weights(weights: tuple[float, float, float]) -> str:
    return " / ".join(f"{value:.1f}" for value in weights)


def _number(value: float | None, digits: int = 2) -> str:
    return "n/a" if value is None else f"{value:.{digits}f}"


def render(report: Report) -> str:
    """The report as Markdown: numbers and pair names only."""
    n = report.pairs
    lines = [
        "# Score evaluation",
        "",
        f"{n} pairs. Weights are keyword / similarity / section. A pair agrees when a rating of 1-2 "
        "meets a total under 50, 3 meets 50-69, and 4-5 meets 70 or more.",
        "",
        "| Similarity | Default weights | rho | Agreed | Best weights | rho | Agreed |",
        "|---|---|---|---|---|---|---|",
    ]
    for version in report.versions:
        default, best = version.default, version.best
        lines.append(
            f"| {version.name} | {_weights(default.weights)} | {_number(default.rho)} | {default.agreements} of {n} "
            f"| {_weights(best.weights)} | {_number(best.rho)} | {best.agreements} of {n} |"
        )
    lines += [
        "",
        "The best weights are fitted on these same pairs, so they flatter them; weigh them against the default.",
        "",
        "| Pair | Rating | Keyword | Similarity (pair) | Similarity (background) | Similarity (rescaled) "
        "| Section | Total (default) |",
        "|---|---|---|---|---|---|---|---|",
    ]
    for row in report.rows:
        sims = " | ".join(_number(row.similarity[name], 3) for name in VERSIONS)
        lines.append(
            f"| {row.name} | {row.rating} | {_number(row.keyword)} | {sims} | {_number(row.section)} "
            f"| {row.default_total} |"
        )
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Compare match scores with hand ratings.")
    parser.add_argument("--folder", type=Path, default=Path("data/eval"))
    args = parser.parse_args(argv)
    try:
        pairs = load_pairs(args.folder)
    except EvaluationError as error:
        print(error, file=sys.stderr)
        return 1
    markdown = render(evaluate(pairs))
    print(markdown, end="")
    (args.folder / "results.md").write_text(markdown, encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
