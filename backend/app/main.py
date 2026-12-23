import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.routers import applications, auth, jobs, match, me, resumes
from app.services.skills import warm_up

settings = get_settings()


def configure_logging() -> None:
    """Print the app's INFO lines, such as each match's part scores for the M5 evaluation.

    Uvicorn's default logging config only sets up its own loggers, so without
    this the "app" loggers stay at WARNING and their INFO lines are dropped.
    """
    logger = logging.getLogger("app")
    if not logger.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(logging.Formatter("%(levelname)s:     %(name)s - %(message)s"))
        logger.addHandler(handler)
    logger.setLevel(logging.INFO)


configure_logging()


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    # Load spaCy and build the skill matchers before the first request (NFR-01).
    warm_up()
    yield


app = FastAPI(title="JobMatch API", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


app.include_router(auth.router)
app.include_router(me.router)
app.include_router(resumes.router)
app.include_router(jobs.router)
app.include_router(match.router)
app.include_router(applications.router)
