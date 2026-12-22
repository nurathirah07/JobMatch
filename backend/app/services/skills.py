"""Find known skills in resume and job text with spaCy's PhraseMatcher.

The skill list is backend/data/skills.csv. Matching runs on the raw text, not
the cleaned text, so "C++", "C#" and "CI/CD" keep their symbols.
"""

import csv
from dataclasses import dataclass
from functools import cache
from pathlib import Path

import spacy
from spacy.language import Language
from spacy.matcher import PhraseMatcher
from spacy.util import compile_infix_regex, filter_spans

SKILLS_CSV = Path(__file__).resolve().parents[2] / "data" / "skills.csv"


@dataclass(frozen=True)
class SkillEntry:
    name: str
    aliases: tuple[str, ...]
    category: str
    # Applies to the name only: "Go" must be written "Go", but "golang" still counts.
    exact_case: bool


def load_skills(path: Path = SKILLS_CSV) -> list[SkillEntry]:
    with path.open(encoding="utf-8", newline="") as file:
        return [
            SkillEntry(
                name=row["name"].strip(),
                aliases=tuple(alias.strip() for alias in row["aliases"].split("|") if alias.strip()),
                category=row["category"].strip(),
                exact_case=row["exact_case"].strip().lower() == "yes",
            )
            for row in csv.DictReader(file)
        ]


@cache
def get_nlp() -> Language:
    nlp = spacy.load("en_core_web_sm", disable=["parser", "ner"])
    # The tokenizer treats "Node.js/Express" as a web address and keeps it whole.
    # Splitting on "/" lets both skills match; patterns split the same way.
    nlp.tokenizer.url_match = None
    nlp.tokenizer.infix_finditer = compile_infix_regex([*nlp.Defaults.infixes, r"/"]).finditer
    return nlp


@cache
def _matchers() -> tuple[PhraseMatcher, PhraseMatcher]:
    nlp = get_nlp()
    any_case = PhraseMatcher(nlp.vocab, attr="LOWER")
    exact_case = PhraseMatcher(nlp.vocab, attr="ORTH")
    for skill in load_skills():
        terms = list(skill.aliases) if skill.exact_case else [skill.name, *skill.aliases]
        if terms:
            any_case.add(skill.name, [nlp.make_doc(term) for term in terms])
        if skill.exact_case:
            exact_case.add(skill.name, [nlp.make_doc(skill.name)])
    return any_case, exact_case


def extract_skills(text: str) -> list[str]:
    """Canonical names of the skills in the text, without duplicates, sorted A to Z."""
    if not text.strip():
        return []
    doc = get_nlp().make_doc(text)
    spans = [span for matcher in _matchers() for span in matcher(doc, as_spans=True)]
    # Keep the longest match where two overlap: "C#" over "C", "React Native" over "React".
    return sorted({span.label_ for span in filter_spans(spans)}, key=str.casefold)


def warm_up() -> None:
    """Load the model and build the matchers now, so the first request is not slow."""
    extract_skills("Python")
