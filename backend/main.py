"""The app itself: startup, middleware and error format. Every endpoint lives in its own file by topic."""

import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from sqlmodel import Session

from routers import account
from routers import alternatives
from routers import analysis
from routers import calorie_target
from routers import coaching
from routers import demo
from routers import effort
from routers import exercise_progress
from routers import exercises
from routers import feel
from routers import food
from routers import goals
from routers import injuries
from routers import notes
from routers import nutrition
from routers import password_reset
from routers import profiles
from routers import progress
from routers import programs
from routers import rep_record
from routers import sets
from routers import sign_up_code
from routers import summary
from routers import templates
from routers import users
from routers import workout_swaps
from routers import workouts
from config import COOKIE_SECURE, FRONTEND_URL
from database import engine, run_migrations
from limits import BodySizeLimit
from seed import refresh_exercises, seed_exercises
from turns import take_turn


# Our own log lines (audit_log.py) go to the same place as the server's, so Render shows them
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Runs on startup, not on import, so importing main in tests doesn't touch the real database."""
    # Creates the tables on a fresh database, and applies any new migrations to an existing one
    run_migrations()
    with Session(engine) as session:
        seed_exercises(session)
        refresh_exercises(session)
        # The free server restarts often, which is a good time to clear what expired
        demo.delete_old_demos(session, most=demo.DEMOS_AT_ONCE)
    yield


def docs_settings(secure: bool) -> dict:
    """The API documentation pages are for development. A deployed server (HTTPS) keeps them closed,
    so strangers don't get a free map of every endpoint."""
    if secure:
        return {"docs_url": None, "redoc_url": None, "openapi_url": None}
    return {}


# COOKIE_SECURE is false only on localhost, so it also tells us whether this is development
app = FastAPI(lifespan=lifespan, dependencies=[Depends(take_turn)], **docs_settings(COOKIE_SECURE))

# Added before CORS so CORS wraps it: a refused big request still gets the headers the browser needs to read the 413
app.add_middleware(BodySizeLimit)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[FRONTEND_URL],
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Content-Type"],
    # Page scripts on another address can only read a few basic headers. The login form reads
    # this one to say how many minutes are left after too many wrong passwords
    expose_headers=["Retry-After"],
    # Lets the browser send the login cookie from the frontend's address
    allow_credentials=True,
)
# Big replies (the exercise list is a few hundred KB of JSON) are sent compressed. Small ones are left alone
app.add_middleware(GZipMiddleware, minimum_size=1000)


# Added after GZip so it wraps it: headers are set on the final reply, and GZip still sees
# the reply's real size and leaves small ones alone
@app.middleware("http")
async def security_headers(request: Request, call_next):
    """Headers that tell the browser to be strict with our replies. The static site sets the same
    ones for the pages (render.yaml); these cover the API's own replies."""
    response = await call_next(request)
    # Don't guess the type: a reply is only ever read as what Content-Type says
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    # No other site may show an API reply inside a frame
    response.headers.setdefault("X-Frame-Options", "DENY")
    # Links followed from an API reply don't tell the other site which address they came from
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    return response


# Each part of the API lives in its own file. This one only builds the app and connects them
app.include_router(users.router)
app.include_router(demo.router)
app.include_router(workouts.router)
app.include_router(summary.router)
app.include_router(sets.router)
app.include_router(analysis.router)
app.include_router(progress.router)
app.include_router(rep_record.router)
app.include_router(exercises.router)
app.include_router(coaching.router)
app.include_router(injuries.router)
app.include_router(feel.router)
app.include_router(effort.router)
app.include_router(exercise_progress.router)
app.include_router(alternatives.router)
app.include_router(programs.router)
app.include_router(workout_swaps.router)
app.include_router(templates.router)
app.include_router(notes.router)
app.include_router(profiles.router)
app.include_router(nutrition.router)
app.include_router(calorie_target.router)
app.include_router(food.router)
app.include_router(goals.router)
app.include_router(account.router)
app.include_router(password_reset.router)
app.include_router(sign_up_code.router)


@app.exception_handler(RequestValidationError)
def validation_error_handler(request: Request, exc: RequestValidationError):
    """Return the standard 422 errors without the input, which may not be valid JSON."""
    errors = [
        {key: value for key, value in error.items() if key != "input"}
        for error in exc.errors()
    ]
    return JSONResponse(status_code=422, content=jsonable_encoder({"detail": errors}))


@app.get("/")
def read_root():
    return {"message": "SmartLift API is running"}

