import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.config import get_settings
from app.routers import applications, auth, jobs, match, me, resumes, stats
from app.services.skills import warm_up

settings = get_settings()
logger = logging.getLogger(__name__)

SERVER_ERROR = "Something went wrong. Please try again."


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


class CrashAsJson:
    """Answers a crash with a JSON 500 that the browser can read.

    Without it, the 500 comes from Starlette's outermost layer, outside CORS, so the browser
    drops it and the page can only say it cannot reach the server.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        started = False

        async def tracked(message: Message) -> None:
            nonlocal started
            if message["type"] == "http.response.start":
                started = True
            await send(message)

        try:
            await self.app(scope, receive, tracked)
        except Exception:
            logger.exception("Unhandled error on %s %s", scope["method"], scope["path"])
            if started:
                raise
            await JSONResponse({"detail": SERVER_ERROR}, status_code=500)(scope, receive, send)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    # Load spaCy and build the skill matchers before the first request (NFR-01).
    warm_up()
    yield


app = FastAPI(title="JobMatch API", lifespan=lifespan)
# Added before CORS, so it sits inside it: CORS adds its header to this 500 too.
app.add_middleware(CrashAsJson)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_methods=["*"],
    allow_headers=["*"],
    # The CSV export names its file here; a cross-origin fetch cannot read it otherwise.
    expose_headers=["Content-Disposition"],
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
app.include_router(stats.router)
