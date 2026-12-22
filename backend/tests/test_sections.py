from app.services.sections import detect_sections

CV = """Siti Aminah
siti@example.com
SUMMARY
Fresh graduate who likes backend work.
EDUCATION
Bachelor of Computer Science, Universiti Malaya
Technical Skills:
Python, Java, SQL
Work Experience
Intern, Acme Sdn Bhd
Project Experience
JobMatch resume matcher
CERTIFICATIONS
AWS Cloud Practitioner
"""


def test_detects_four_sections_with_synonyms():
    sections = detect_sections(CV)
    assert set(sections) == {"skills", "education", "experience", "projects"}
    assert sections["education"] == "Bachelor of Computer Science, Universiti Malaya"
    assert sections["skills"] == "Python, Java, SQL"
    assert sections["experience"] == "Intern, Acme Sdn Bhd"


def test_project_experience_is_projects_and_stop_heading_ends_it():
    assert detect_sections(CV)["projects"] == "JobMatch resume matcher"


def test_inline_heading_content():
    sections = detect_sections("Skills: Python, React\nEducation: Diploma in IT, UiTM")
    assert sections == {"skills": "Python, React", "education": "Diploma in IT, UiTM"}


def test_numbered_and_bulleted_headings():
    sections = detect_sections("1. EDUCATION\nDiploma in IT\n• Personal Projects\nCampus Market app")
    assert sections == {"education": "Diploma in IT", "projects": "Campus Market app"}


def test_missing_sections_are_absent():
    assert detect_sections("Employment History\nCashier, 7-Eleven") == {"experience": "Cashier, 7-Eleven"}


def test_text_without_headings():
    assert detect_sections("") == {}
    assert detect_sections("I have skills in Python and experience with SQL") == {}


def test_repeated_heading_types_are_joined():
    sections = detect_sections("Experience\nIntern A\nInternships\nIntern B")
    assert sections["experience"] == "Intern A\nIntern B"


def test_sub_labels_inside_skills_stay_in_skills():
    text = "TECHNICAL SKILLS\nLanguages: Python, Java, C++\nFrameworks: React, Django\nTools: Git, Docker"
    assert detect_sections(text) == {
        "skills": "Languages: Python, Java, C++\nFrameworks: React, Django\nTools: Git, Docker"
    }


def test_inline_synonym_inside_a_section_is_content():
    text = "EXPERIENCE\nIntern, Acme Sdn Bhd\nTechnologies: React, Node.js\nBuilt an admin dashboard"
    assert detect_sections(text) == {
        "experience": "Intern, Acme Sdn Bhd\nTechnologies: React, Node.js\nBuilt an admin dashboard"
    }


def test_title_case_stop_word_inside_a_section_is_content():
    assert detect_sections("SKILLS\nPython\nLeadership\nPublic speaking") == {
        "skills": "Python\nLeadership\nPublic speaking"
    }
