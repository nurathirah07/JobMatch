import pytest
from google.genai import errors

from app.services.job_extract import with_one_retry

OVERLOADED = {"error": {"code": 503, "message": "The model is overloaded.", "status": "UNAVAILABLE"}}
QUOTA = {"error": {"code": 429, "message": "Quota exceeded.", "status": "RESOURCE_EXHAUSTED"}}


def calls(*outcomes):
    """A Gemini call that gives each outcome in turn: an exception is raised, text is returned."""
    remaining = list(outcomes)
    made = []

    def call() -> str:
        made.append(1)
        outcome = remaining.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome

    return call, made


def test_an_overloaded_model_gets_one_more_try(monkeypatch):
    monkeypatch.setattr("app.services.job_extract.time.sleep", lambda seconds: None)
    call, made = calls(errors.ServerError(503, OVERLOADED), '{"title": "QA Engineer"}')
    assert with_one_retry(call) == '{"title": "QA Engineer"}'
    assert len(made) == 2


def test_a_second_overload_gives_up(monkeypatch):
    monkeypatch.setattr("app.services.job_extract.time.sleep", lambda seconds: None)
    call, made = calls(errors.ServerError(503, OVERLOADED), errors.ServerError(503, OVERLOADED))
    with pytest.raises(errors.ServerError):
        with_one_retry(call)
    assert len(made) == 2


def test_a_quota_error_is_not_tried_again():
    call, made = calls(errors.ClientError(429, QUOTA))
    with pytest.raises(errors.ClientError):
        with_one_retry(call)
    assert len(made) == 1
