import logging

from app.main import app  # noqa: F401  (importing the app configures its logging)


def test_match_scores_reach_the_log():
    # The M5 evaluation reads the part scores that scoring.py logs at INFO.
    assert logging.getLogger("app.services.scoring").getEffectiveLevel() == logging.INFO
    assert logging.getLogger("app").handlers
