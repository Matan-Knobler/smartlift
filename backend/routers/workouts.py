"""Workouts: starting one, keeping it alive, ending it, and the lists of past workouts.

A workout that was forgotten open ends by itself, so the stats stay right."""

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Path
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, select

from routers import coaching
from auth import get_current_user
from database import MAX_ID, get_session
from limits import WORKOUTS_PER_DAY, check_daily_limit
from models import User, Workout, WorkoutSet
from schemas import (
    QueryTime,
    WorkoutDetail,
    WorkoutSummary,
    WorkoutUpdate,
)

router = APIRouter()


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
    check_daily_limit(session, Workout, Workout.user_id == user.id, limit=WORKOUTS_PER_DAY, saved_at=Workout.started_at)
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


@router.post(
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


# The user's training since `since`, oldest first. A workout that was only started is left out,
# so its day isn't marked and can't be opened to an empty screen.
# The week strip asks from Sunday; a monthly summary will ask from the 1st
@router.get("/workouts", response_model=list[Workout])
def list_workouts(
    since: QueryTime,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    # Ends a forgotten workout first, so it shows with its real length
    find_active_workout(session, user)
    return session.exec(
        select(Workout)
        .where(Workout.user_id == user.id, Workout.started_at >= as_utc(since), coaching.counts_as_training())
        .order_by(col(Workout.started_at))
    ).all()


# The history screen: the user's own workouts with their totals, newest first
@router.get("/workouts/history", response_model=list[WorkoutSummary])
def list_workout_history(
    since: QueryTime,
    # The day screen asks for one day, so it also says where to stop
    until: QueryTime | None = None,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    find_active_workout(session, user)
    return coaching.workout_summaries(session, user.id, since, until)


@router.get("/workouts/history/{workout_id}", response_model=WorkoutDetail)
def read_workout_history(
    workout_id: int = Path(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    return coaching.workout_detail(session, user.id, workout_id)


# null when nothing is running, so the screen knows to show the Start button
@router.get("/workouts/current", response_model=Workout | None)
def get_current_workout(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    return find_active_workout(session, user)


# "Still training": the workout is alive although no set was logged for a while
@router.post(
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


@router.post(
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
@router.patch(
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
