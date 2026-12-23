"""Find known skills in resume and job text with spaCy's PhraseMatcher.

The skill list is backend/data/skills.csv. Matching runs on the raw text, not
the cleaned text, so "C++", "C#" and "CI/CD" keep their symbols.
"""

import csv
import re
from dataclasses import dataclass
from functools import cache
from pathlib import Path

import spacy
from spacy.language import Language
from spacy.matcher import PhraseMatcher
from spacy.tokens import Doc, Span
from spacy.util import compile_infix_regex, compile_prefix_regex, filter_spans

SKILLS_CSV = Path(__file__).resolve().parents[2] / "data" / "skills.csv"

# pdfplumber can glue a bullet to the next word: "•Python", or Word's Symbol-font bullet U+F0B7.
BULLETS = ("•", "", "▪")
# Split "Node.js/Express", "Python;Java" and "SQL(PostgreSQL)" so each skill is its own token.
EXTRA_INFIXES = (r"/", r";", r"\(")
# A one-letter skill followed by a full stop ("R.") is one token, like an initial in "R. Kumar".
# It counts as the skill only after one of these, as at the end of "Python or R.".
LIST_JOINERS = frozenset({",", "/", "&", "and", "or"})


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


def _splits_dotted_names(pattern: str) -> bool:
    """spaCy's infix that splits a full stop between a lowercase and an uppercase letter.

    It turns "Node.JS" into "Node . JS" while the pattern "Node.js" stays one token.
    """
    return pattern.startswith("(?<=[a-z") and r"\.(?=[" in pattern


@cache
def get_nlp() -> Language:
    nlp = spacy.load("en_core_web_sm", disable=["parser", "ner"])
    # The tokenizer treats "Node.js/Express" as a web address and keeps it whole.
    # Splitting on "/" lets both skills match; patterns split the same way.
    nlp.tokenizer.url_match = None
    infixes = [pattern for pattern in nlp.Defaults.infixes if not _splits_dotted_names(pattern)]
    nlp.tokenizer.infix_finditer = compile_infix_regex([*infixes, *EXTRA_INFIXES]).finditer
    prefixes = [re.escape(bullet) for bullet in BULLETS]
    nlp.tokenizer.prefix_search = compile_prefix_regex([*prefixes, *nlp.Defaults.prefixes]).search
    return nlp


def _is_all_caps(term: str) -> bool:
    """An alias such as REST, ML or JS: matched only as written, so "the rest of" is not REST API."""
    return term.isalpha() and term.isupper()


@cache
def _matchers() -> tuple[PhraseMatcher, PhraseMatcher]:
    nlp = get_nlp()
    any_case = PhraseMatcher(nlp.vocab, attr="LOWER")
    exact_case = PhraseMatcher(nlp.vocab, attr="ORTH")
    for skill in load_skills():
        exact_terms = [skill.name] if skill.exact_case else []
        any_terms = [] if skill.exact_case else [skill.name]
        for alias in skill.aliases:
            (exact_terms if _is_all_caps(alias) else any_terms).append(alias)
        if any_terms:
            any_case.add(skill.name, [nlp.make_doc(term) for term in any_terms])
        if exact_terms:
            exact_case.add(skill.name, [nlp.make_doc(term) for term in exact_terms])
    return any_case, exact_case


@cache
def _one_letter_skills() -> frozenset[str]:
    return frozenset(skill.name for skill in load_skills() if skill.exact_case and len(skill.name) == 1)


def _letter_skills_ending_a_list(doc: Doc) -> list[Span]:
    """ "R." in "Python or R.": a one-letter skill with its full stop, right after a list joiner."""
    names = _one_letter_skills()
    return [
        Span(doc, token.i, token.i + 1, label=token.text[0])
        for token in doc[1:]
        if len(token.text) == 2
        and token.text[1] == "."
        and token.text[0] in names
        and doc[token.i - 1].lower_ in LIST_JOINERS
    ]


def extract_skills(text: str) -> list[str]:
    """Canonical names of the skills in the text, without duplicates, sorted A to Z."""
    if not text.strip():
        return []
    doc = get_nlp().make_doc(text)
    spans = [span for matcher in _matchers() for span in matcher(doc, as_spans=True)]
    spans += _letter_skills_ending_a_list(doc)
    # Keep the longest match where two overlap: "C#" over "C", "React Native" over "React".
    return sorted({span.label_ for span in filter_spans(spans)}, key=str.casefold)


def warm_up() -> None:
    """Load the model and build the matchers now, so the first request is not slow."""
    extract_skills("Python")
