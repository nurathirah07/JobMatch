"""One Gemini client for every AI feature: job fill-in (M3 Task 12) and bullet suggestions (M4 Task 6).

Each feature passes its own JSON schema; the timeout and the retry on an overloaded model are shared.
"""

import time
from collections.abc import Callable

from google import genai
from google.genai import errors, types

from app.config import get_settings

Ask = Callable[[str], str]

# Measured Dec 23: answers took 6 to 13 s, and the model sometimes answers 503 "high demand".
TIMEOUT_MS = 25_000
RETRY_PAUSE_SECONDS = 1.0


def with_one_retry(call: Callable[[], str]) -> str:
    """Tries again once when Gemini is overloaded (5xx). A quota error (429) is not tried again."""
    try:
        return call()
    except errors.ServerError:
        time.sleep(RETRY_PAUSE_SECONDS)
        return call()


def make_ask(schema: object) -> Ask | None:
    """A Gemini call that answers JSON in `schema`, or None when no key or model is set."""
    settings = get_settings()
    if not settings.gemini_api_key or not settings.gemini_model:
        return None
    client = genai.Client(api_key=settings.gemini_api_key, http_options=types.HttpOptions(timeout=TIMEOUT_MS))
    config = types.GenerateContentConfig(temperature=0, response_mime_type="application/json", response_schema=schema)

    def ask(prompt: str) -> str:
        def call() -> str:
            response = client.models.generate_content(model=settings.gemini_model, contents=prompt, config=config)
            return response.text or ""

        return with_one_retry(call)

    return ask
