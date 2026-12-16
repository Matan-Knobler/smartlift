from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone

from fastapi import Cookie, Depends, FastAPI, HTTPException, Path, Query, Request, Response
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, select

import account
import coaching
import injuries
import notes
import programs
import templates
from auth import COOKIE_OPTIONS, get_current_user, user_from_token
from config import COOKIE_SECURE, FRONTEND_URL
from database import MAX_ID, engine, get_session, run_migrations
from limits import BodySizeLimit
from login_limiter import LoginLimiter
from models import Exercise, User, Workout, WorkoutSet
from schemas import (
    ExerciseDetail,
    ExerciseSummary,
    LoginRequest,
    QueryTime,
    UserCreate,
    UserPublic,
    WorkoutDetail,
    WorkoutSetCreate,
    WorkoutSummary,
    WorkoutUpdate,
)
from security import (
    DUMMY_HASH,
    TOKEN_LIFETIME,
    create_access_token,
    hash_password,
    verify_password,
)
from seed import fill_hebrew_instructions, fill_hebrew_names, seed_exercises


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Runs on startup, not on import, so importing main in tests doesn't touch the real database."""
    # Creates the tables on a fresh database, and applies any new migrations to an existing one
    run_migrations()
    with Session(engine) as session:
        seed_exercises(session)
        fill_hebrew_names(session)
        fill_hebrew_instructions(session)
    yield


def docs_settings(secure: bool) -> dict:
    """The API documentation pages are for development. A deployed server (HTTPS) keeps them closed,
    so strangers don't get a free map of every endpoint."""
    if secure:
        return {"docs_url": None, "redoc_url": None, "openapi_url": None}
    return {}


# COOKIE_SECURE is false only on localhost, so it also tells us whether this is development
app = FastAPI(lifespan=lifespan, **docs_settings(COOKIE_SECURE))

# Added before CORS so CORS wraps it: a refused big request still gets the headers the browser needs to read the 413
app.add_middleware(BodySizeLimit)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[FRONTEND_URL],
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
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


app.include_router(coaching.router)
app.include_router(injuries.router)
app.include_router(programs.router)
app.include_router(templates.router)
app.include_router(notes.router)
app.include_router(account.router)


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


@app.get("/sets")
def get_sets(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    # Ordered by id, so "the last set" on the screen is the last one saved, not whatever order SQLite picks
    return session.exec(
        select(WorkoutSet).where(WorkoutSet.user_id == user.id).order_by(col(WorkoutSet.id))
    ).all()


@app.get("/sets/last")
def get_last_sets(
    exercise_id: int = Query(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """The user's sets of one exercise, from the last finished workout that had it."""
    mine = (
        select(WorkoutSet)
        .join(Workout)
        .where(WorkoutSet.user_id == user.id)
        .where(WorkoutSet.exercise_id == exercise_id)
        .where(col(Workout.ended_at).is_not(None))
    )
    # A query inside the query: which workout had the newest of those sets. With none it is NULL,
    # which matches no set, so the answer is an empty list
    last_workout_id = (
        mine.with_only_columns(WorkoutSet.workout_id)
        .order_by(col(WorkoutSet.id).desc())
        .limit(1)
        .scalar_subquery()
    )
    same_workout = mine.where(WorkoutSet.workout_id == last_workout_id)
    return session.exec(same_workout.order_by(col(WorkoutSet.id))).all()


# A workout with no new set for this long was forgotten, and the server ends it by itself.
# Long enough for an hour of cardio, which isn't logged as sets yet
FORGOTTEN_AFTER = timedelta(minutes=90)
# No strength workout lasts longer than this. Past it the workout ends at its last set,
# even if "Still training" was pressed every 20 minutes, so a day-long workout can't spoil the stats
MAX_WORKOUT_LENGTH = timedelta(hours=5)


def as_utc(moment: datetime) -> datetime:
    """SQLite keeps times without a time zone. They were saved in UTC, so they are marked UTC again."""
    return moment if moment.tzinfo is not None else moment.replace(tzinfo=timezone.utc)


def last_set_time(session: Session, workout: Workout) -> datetime:
    """When the workout's last set was saved, or when it started if it has no sets yet."""
    # MAX in SQL: the latest time among this workout's sets, or None when it has none
    last_set_at = session.exec(
        select(func.max(WorkoutSet.created_at)).where(WorkoutSet.workout_id == workout.id)
    ).one()
    return as_utc(last_set_at if last_set_at is not None else workout.started_at)


def last_activity(session: Session, workout: Workout) -> datetime:
    """The last set, or the last "still training" answer when that is later."""
    last = last_set_time(session, workout)
    # "Still training" answers count too, when they are later than the last set
    if workout.last_seen_at is not None:
        last = max(last, as_utc(workout.last_seen_at))
    return last


def find_active_workout(session: Session, user: User) -> Workout | None:
    """The user's workout that hasn't ended yet. There is never more than one.

    A forgotten one is ended here, when someone asks for it, instead of by a job running in the
    background. Every path that needs the active workout comes through here, so none can miss it.
    """
    workout = session.exec(
        select(Workout).where(
            Workout.user_id == user.id, col(Workout.ended_at).is_(None)
        )
    ).first()
    if workout is None:
        return None
    now = datetime.now(timezone.utc)
    started = as_utc(workout.started_at)
    if now - started > MAX_WORKOUT_LENGTH:
        # Too long to be real. Ends at the last set, and never later than the limit itself
        workout.ended_at = min(last_set_time(session, workout), started + MAX_WORKOUT_LENGTH)
        session.add(workout)
        session.commit()
        return None
    last = last_activity(session, workout)
    if now - last > FORGOTTEN_AFTER:
        # Ends at the last set, not now, so a forgotten workout doesn't count as a 4 hour one
        workout.ended_at = last
        session.add(workout)
        session.commit()
        return None
    return workout


def start_workout(session: Session, user: User) -> Workout:
    """Save a new workout that starts now. The time comes from the server, in UTC.

    The database allows one running workout per user (a unique index). If two requests arrive
    together, the second one's insert is refused, and it uses the workout the first one made.
    """
    workout = Workout(user_id=user.id, started_at=datetime.now(timezone.utc))
    session.add(workout)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        running = find_active_workout(session, user)
        if running is None:
            raise
        return running
    session.refresh(workout)
    return workout


@app.post(
    "/workouts",
    status_code=201,
    response_model=Workout,
    responses={409: {"description": "A workout is already running"}},
)
def create_workout(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    # One at a time, so the timer and the new sets always belong to a single workout
    if find_active_workout(session, user) is not None:
        raise HTTPException(status_code=409, detail="A workout is already running")
    return start_workout(session, user)


# The user's workouts that started at or after `since`, oldest first.
# The week strip asks from Sunday; a monthly summary will ask from the 1st
@app.get("/workouts", response_model=list[Workout])
def list_workouts(
    since: datetime,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    # Ends a forgotten workout first, so it shows with its real length
    find_active_workout(session, user)
    return session.exec(
        select(Workout)
        .where(Workout.user_id == user.id, Workout.started_at >= as_utc(since))
        .order_by(col(Workout.started_at))
    ).all()


# The history screen: the user's own workouts with their totals, newest first
@app.get("/workouts/history", response_model=list[WorkoutSummary])
def list_workout_history(
    since: QueryTime,
    # The day screen asks for one day, so it also says where to stop
    until: QueryTime | None = None,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    find_active_workout(session, user)
    return coaching.workout_summaries(session, user.id, since, until)


@app.get("/workouts/history/{workout_id}", response_model=WorkoutDetail)
def read_workout_history(
    workout_id: int = Path(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    return coaching.workout_detail(session, user.id, workout_id)


# null when nothing is running, so the screen knows to show the Start button
@app.get("/workouts/current", response_model=Workout | None)
def get_current_workout(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    return find_active_workout(session, user)


# "Still training": the workout is alive although no set was logged for a while
@app.post(
    "/workouts/current/ping",
    status_code=204,
    responses={404: {"description": "No workout is running"}},
)
def ping_workout(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    workout = find_active_workout(session, user)
    if workout is None:
        raise HTTPException(status_code=404, detail="No workout is running")
    workout.last_seen_at = datetime.now(timezone.utc)
    session.add(workout)
    session.commit()


def get_own_workout(session: Session, user: User, workout_id: int) -> Workout:
    """The user's workout. Someone else's gets the same 404 as a missing one, like sets."""
    workout = session.get(Workout, workout_id)
    if workout is None or workout.user_id != user.id:
        raise HTTPException(status_code=404, detail="Workout not found")
    return workout


@app.post(
    "/workouts/{workout_id}/end",
    response_model=Workout,
    responses={
        404: {"description": "Workout not found"},
        409: {"description": "Workout already ended"},
    },
)
def end_workout(
    workout_id: int = Path(ge=1, le=MAX_ID),
    # From the "Still training?" question: the workout really ended at its last set, not now.
    # A plain End button press leaves it False
    at_last_set: bool = False,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    workout = get_own_workout(session, user, workout_id)
    if workout.ended_at is not None:
        raise HTTPException(status_code=409, detail="Workout already ended")
    workout.ended_at = last_activity(session, workout) if at_last_set else datetime.now(timezone.utc)
    session.add(workout)
    session.commit()
    session.refresh(workout)
    return workout


# PATCH: change some fields of something that exists, here how the day felt
@app.patch(
    "/workouts/{workout_id}",
    response_model=Workout,
    responses={404: {"description": "Workout not found"}},
)
def update_workout(
    changes: WorkoutUpdate,
    workout_id: int = Path(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    workout = get_own_workout(session, user, workout_id)
    # Allowed after the workout ended too, in case marking the day was forgotten
    workout.readiness = changes.readiness
    session.add(workout)
    session.commit()
    session.refresh(workout)
    return workout


def is_new_record(session: Session, user: User, exercise_id: int, weight_kg: float, reps: int) -> bool:
    """Whether a new set beats the user's best in this exercise:

    - a weight heavier than ever, or
    - the heaviest weight ever, for more reps than ever at it (100 kg x 5 after 100 kg x 3).
    Bodyweight-only exercises (always 0 kg) work the same way: more reps is a record.
    The first set of an exercise is never a record: there is nothing to beat.
    """
    # The database finds the best values itself and returns one number each,
    # instead of sending every earlier set to Python just to take a maximum
    mine = (WorkoutSet.user_id == user.id, WorkoutSet.exercise_id == exercise_id)
    top_weight = session.exec(select(func.max(WorkoutSet.weight_kg)).where(*mine)).one()
    if top_weight is None:
        return False
    if weight_kg != top_weight:
        return weight_kg > top_weight
    top_reps = session.exec(
        select(func.max(WorkoutSet.reps)).where(*mine, WorkoutSet.weight_kg == top_weight)
    ).one()
    return reps > top_reps


def find_set_by_client_id(session: Session, user: User, client_id: str | None) -> WorkoutSet | None:
    """The user's set that was saved with this client_id, if there is one."""
    if client_id is None:
        return None
    return session.exec(
        select(WorkoutSet).where(WorkoutSet.user_id == user.id, WorkoutSet.client_id == client_id)
    ).first()


@app.post("/sets", status_code=201)
def create_set(
    new_set: WorkoutSetCreate,
    response: Response,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    # The same tap sent again (the answer was lost, so the browser retried): return the set that
    # was saved the first time, with 200 instead of 201, and save nothing
    already_saved = find_set_by_client_id(session, user, new_set.client_id)
    if already_saved is not None:
        response.status_code = 200
        return already_saved
    # The database would refuse a missing exercise too, but checking first gives a clear 422
    # instead of a database error
    if session.get(Exercise, new_set.exercise_id) is None:
        raise HTTPException(status_code=422, detail="Unknown exercise")
    # The first set starts a workout by itself, in case Start was forgotten
    workout = find_active_workout(session, user) or start_workout(session, user)
    record = is_new_record(session, user, new_set.exercise_id, new_set.weight_kg, new_set.reps)
    # The owner comes from the token, never from the request body
    db_set = WorkoutSet.model_validate(
        new_set,
        update={
            "user_id": user.id,
            "workout_id": workout.id,
            # Set by the server, like the owner: a client's clock can be wrong
            "created_at": datetime.now(timezone.utc),
            "is_record": record,
        },
    )
    session.add(db_set)
    try:
        session.commit()
    except IntegrityError:
        # Two requests with the same client_id at the same moment: the other one won
        session.rollback()
        winner = find_set_by_client_id(session, user, new_set.client_id)
        if winner is None:
            raise
        response.status_code = 200
        return winner
    # Reload from the database to get the id it assigned
    session.refresh(db_set)
    return db_set


@app.delete(
    "/sets/{set_id}",
    status_code=204,
    responses={404: {"description": "Set not found"}},
)
def delete_set(
    set_id: int = Path(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    set_to_delete = session.get(WorkoutSet, set_id)
    # Someone else's set gets the same 404 as a missing one, so ids can't be probed
    if set_to_delete is None or set_to_delete.user_id != user.id:
        raise HTTPException(status_code=404, detail="Set not found")
    session.delete(set_to_delete)
    session.commit()


# response_model filters the reply to UserPublic's fields, so the hash can never leak
@app.post(
    "/users",
    status_code=201,
    response_model=UserPublic,
    responses={409: {"description": "Email already registered"}},
)
def create_user(new_user: UserCreate, session: Session = Depends(get_session)):
    # Checked here for a clear 409. The unique column still guards against two sign-ups at once
    existing = session.exec(select(User).where(User.email == new_user.email)).first()
    if existing is not None:
        raise HTTPException(status_code=409, detail="Email already registered")
    user = User(
        email=new_user.email,
        hashed_password=hash_password(new_user.password),
        role=new_user.role,
    )
    session.add(user)
    session.commit()
    session.refresh(user)
    return user


# Counts failed logins in this process's memory. Its limits are explained in login_limiter.py
login_limiter = LoginLimiter()

# Used when the connection has no address, e.g. in some test clients
UNKNOWN_IP = "unknown"


@app.post(
    "/login",
    response_model=UserPublic,
    responses={
        401: {"description": "Wrong email or password"},
        429: {"description": "Too many failed logins, try again later"},
    },
)
def login(
    credentials: LoginRequest,
    request: Request,
    response: Response,
    session: Session = Depends(get_session),
):
    # The address that connected to us. On Render it is the proxy's, the same for everyone;
    # see login_limiter.py. X-Forwarded-For isn't read here: any client can fake it
    ip = request.client.host if request.client is not None else UNKNOWN_IP
    # Checked before the database and before the slow password check: a blocked guess costs
    # almost nothing, and the answer is the same whether the email has an account or not
    wait_seconds = login_limiter.start_attempt(credentials.email, ip)
    if wait_seconds > 0:
        raise HTTPException(
            status_code=429,
            detail="Too many failed logins, try again later",
            headers={"Retry-After": str(wait_seconds)},
        )
    user = session.exec(select(User).where(User.email == credentials.email)).first()
    # The password is always checked, against a dummy hash when the email has no account,
    # so both cases take the same time and the timing can't tell who has an account
    hashed = user.hashed_password if user is not None else DUMMY_HASH
    password_ok = verify_password(credentials.password, hashed)
    # The same answer for an unknown email and a wrong password,
    # so nobody can use this endpoint to find out who has an account
    if user is None or not password_ok:
        raise HTTPException(status_code=401, detail="Wrong email or password")
    login_limiter.login_succeeded(credentials.email, ip)
    response.set_cookie(
        **COOKIE_OPTIONS,
        value=create_access_token(user.id, user.token_version),
        max_age=int(TOKEN_LIFETIME.total_seconds()),
    )
    return user


# Logging out ends the session on every device, not only this one: a token doesn't know which
# device it is on, so the only way to kill this one is to kill all of them. Works without a
# valid cookie too, so the button never fails: there is just nothing to end
@app.post("/logout", status_code=204)
def logout(
    response: Response,
    access_token: str | None = Cookie(default=None),
    session: Session = Depends(get_session),
):
    user = user_from_token(session, access_token)
    # Only a still-valid token can end the sessions. An old, already dead token can't,
    # so someone holding one can't keep logging the owner out
    if user is not None:
        user.token_version += 1
        session.add(user)
        session.commit()
    response.delete_cookie(**COOKIE_OPTIONS)


@app.get(
    "/me",
    response_model=UserPublic,
    responses={401: {"description": "Not logged in"}},
)
def read_me(user: User = Depends(get_current_user)):
    return user


# The exercise library changes only when the server is redeployed with a new library file, so the browser
# may keep it for an hour. "private": only the user's own browser keeps it, never a shared proxy
LIBRARY_CACHE = "private, max-age=3600"


# The list leaves out the long fields, so opening the picker stays fast on a phone
@app.get("/exercises", response_model=list[ExerciseSummary])
def get_exercises(
    response: Response,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    response.headers["Cache-Control"] = LIBRARY_CACHE
    # Sorted, so the list reads the same every time
    return session.exec(select(Exercise).order_by(Exercise.name)).all()


@app.get(
    "/exercises/{exercise_id}",
    response_model=ExerciseDetail,
    responses={404: {"description": "Exercise not found"}},
)
def get_exercise(
    response: Response,
    exercise_id: int = Path(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    response.headers["Cache-Control"] = LIBRARY_CACHE
    exercise = session.get(Exercise, exercise_id)
    if exercise is None:
        raise HTTPException(status_code=404, detail="Exercise not found")
    return exercise
