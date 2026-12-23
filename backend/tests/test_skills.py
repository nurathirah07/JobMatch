from app.services.skills import load_skills, extract_skills

CATEGORIES = {
    "language", "frontend", "backend", "mobile", "database", "cloud",
    "devops", "data", "testing", "tool", "practice", "soft",
}


def test_aliases_map_to_one_skill():
    assert extract_skills("Built apps with ReactJS and React.js") == ["React"]
    assert extract_skills("JS and ECMAScript") == ["JavaScript"]


def test_symbols():
    assert extract_skills("C++, C#, .NET, Node.js, CI/CD") == [".NET", "C#", "C++", "CI/CD", "Node.js"]


def test_short_skills_need_exact_case():
    assert extract_skills("I go to the office for R&D meetings.") == []
    assert extract_skills("Built services in Go and R for analysis.") == ["Go", "R"]
    # spaCy keeps a letter plus full stop as one token, like an initial.
    assert extract_skills("Siti R. Aminah") == []
    assert extract_skills("golang") == ["Go"]


def test_slash_joined_skills():
    assert extract_skills("Node.js/Express, HTML/CSS") == ["CSS", "Express", "HTML", "Node.js"]


def test_longest_skill_wins():
    assert extract_skills("C#, Objective-C") == ["C#", "Objective-C"]
    assert extract_skills("React Native apps") == ["React Native"]


def test_duplicates_and_empty():
    assert extract_skills("Python, python, PYTHON") == ["Python"]
    assert extract_skills("") == []


def test_skill_list_has_300_unique_skills():
    skills = load_skills()
    names = [skill.name.casefold() for skill in skills]
    assert len(skills) >= 300
    assert len(names) == len(set(names))


def test_no_alias_belongs_to_two_skills():
    owner: dict[str, str] = {}
    for skill in load_skills():
        for term in {skill.name.casefold(), *(alias.casefold() for alias in skill.aliases)}:
            assert term not in owner, f"{term!r} is used by {owner.get(term)} and {skill.name}"
            owner[term] = skill.name


def test_categories_are_known():
    assert {skill.category for skill in load_skills()} <= CATEGORIES


def test_mixed_case_dotted_names():
    assert extract_skills("Node.JS, Next.JS and React.JS") == ["Next.js", "Node.js", "React"]


def test_all_caps_aliases_need_exact_case():
    assert extract_skills("Work with the rest of the team. Rest breaks provided. A 500 ml bottle.") == []
    assert extract_skills("Built REST services and ML models") == ["Machine Learning", "REST API"]


def test_common_word_aliases_are_not_skills():
    assert extract_skills("Apache Superset dashboards, a lambda in Python, an unreal deadline, sap green") == ["Python"]


def test_one_letter_skill_ending_a_list():
    assert extract_skills("Proficient in Python or R.") == ["Python", "R"]
    assert extract_skills("Java, Python, C.") == ["C", "Java", "Python"]
    assert extract_skills("Supervisor: R. Kumar") == []


def test_glued_bullets_and_separators():
    assert extract_skills("•Python •Docker ▪Git") == ["Docker", "Git", "Python"]
    assert extract_skills("Python;Java;SQL") == ["Java", "Python", "SQL"]
    assert extract_skills("SQL(PostgreSQL)") == ["PostgreSQL", "SQL"]
