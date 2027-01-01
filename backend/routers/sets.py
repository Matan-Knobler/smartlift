"""Sets: logging one (which starts a workout if none is running), changing or deleting one, and reading them back."""

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Response
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, select

from routers import workouts
from auth import get_current_user
from database import MAX_ID, get_session
from routers.goals import best_lift, find_strength_goal
from limits import SETS_PER_DAY, check_daily_limit
from models import Exercise, SetAnalysis, User, Workout, WorkoutSet
from routers.rep_record import most_reps
from schemas import WorkoutSetCreate, WorkoutSetUpdate
from schemas.workouts import LATE_SET_DAYS

router = APIRouter()


def shown_while_training(user_id: int):
    """The condition for the sets of the running workout, the user's last set, and their last record."""
    running = select(Workout.id).where(Workout.user_id == user_id, col(Workout.ended_at).is_(None))
    # By time and not by id: sorted by id, PostgreSQL goes back through everyone's sets until it meets one of
    # this user's, which is slow for someone who comes back after months
    newest_first = (
        select(WorkoutSet.id)
        .where(WorkoutSet.user_id == user_id)
        .order_by(col(WorkoutSet.created_at).desc(), col(WorkoutSet.id).desc())
        .limit(1)
    )
    last_set = newest_first.scalar_subquery()
    last_record = newest_first.where(col(WorkoutSet.is_record).is_(True)).scalar_subquery()
    return or_(col(WorkoutSet.workout_id).in_(running), WorkoutSet.id == last_set, WorkoutSet.id == last_record)


@router.get("/sets")
def get_sets(
    # Only one exercise. After a set is deleted, corrected or becomes a warm-up, the records of its exercise can move to other sets
    exercise_id: int | None = Query(default=None, ge=1, le=MAX_ID),
    # Only what the workout screen shows. All of them would be read again on every open, and there are more every week
    recent: bool = False,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    # Ordered by id, so "the last set" on the screen is the last one saved, not whatever order SQLite picks
    mine = select(WorkoutSet).where(WorkoutSet.user_id == user.id)
    if exercise_id is not None:
        mine = mine.where(WorkoutSet.exercise_id == exercise_id)
    if recent:
        mine = mine.where(shown_while_training(user.id))
    return session.exec(mine.order_by(col(WorkoutSet.id))).all()


@router.get("/sets/last")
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
        .where(col(Workout.ended_at).is_not(None), col(WorkoutSet.warmup).is_(False))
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


def is_new_record(session: Session, user: User, exercise_id: int, weight_kg: float, reps: int) -> bool:
    """Whether a new set beats the user's best in this exercise:

    - a weight heavier than ever, or
    - the heaviest weight ever, for more reps than ever at it (100 kg x 5 after 100 kg x 3).
    Bodyweight-only exercises (always 0 kg) work the same way: more reps is a record.
    The first set of an exercise is never a record: there is nothing to beat.
    """
    # The database finds the best values itself and returns one number each,
    # instead of sending every earlier set to Python just to take a maximum
    mine = (WorkoutSet.user_id == user.id, WorkoutSet.exercise_id == exercise_id, col(WorkoutSet.warmup).is_(False))
    top_weight = session.exec(select(func.max(WorkoutSet.weight_kg)).where(*mine)).one()
    if top_weight is None:
        return False
    if weight_kg != top_weight:
        return weight_kg > top_weight
    top_reps = session.exec(
        select(func.max(WorkoutSet.reps)).where(*mine, WorkoutSet.weight_kg == top_weight)
    ).one()
    return reps > top_reps


def refresh_records(session: Session, user: User, exercise_id: int) -> None:
    """Goes over the sets of one exercise again, by the same rule as is_new_record, and corrects which ones are records.
    Needed when one of them is deleted, corrected or becomes a warm-up. The caller commits."""
    session.flush()
    best: tuple[float, int] | None = None
    for one in session.exec(
        select(WorkoutSet)
        .where(WorkoutSet.user_id == user.id, WorkoutSet.exercise_id == exercise_id)
        .order_by(col(WorkoutSet.id))
    ):
        now = (one.weight_kg, one.reps)
        record = not one.warmup and best is not None and now > best
        if one.is_record != record:
            one.is_record = record
            session.add(one)
        if not one.warmup:
            best = now if best is None else max(best, now)


def find_set_by_client_id(session: Session, user: User, client_id: str | None) -> WorkoutSet | None:
    """The user's set that was saved with this client_id, if there is one."""
    if client_id is None:
        return None
    return session.exec(
        select(WorkoutSet).where(WorkoutSet.user_id == user.id, WorkoutSet.client_id == client_id)
    ).first()


def mark_goal_reached(session: Session, user: User, new_set: WorkoutSet) -> bool:
    """True when this set is the first to reach the user's strength goal in its exercise."""
    goal = find_strength_goal(session, user.id, new_set.exercise_id)
    if goal is None or goal.achieved_at is not None or new_set.weight_kg < goal.target_kg:
        return False
    goal.achieved_at = new_set.created_at
    session.add(goal)
    session.commit()
    return True


def lower_goal_start(session: Session, user: User, exercise_id: int) -> None:
    """A goal remembers the best lift from the day it was set. If that was a typo that is now deleted or corrected, it goes down."""
    goal = find_strength_goal(session, user.id, exercise_id)
    if goal is None or goal.start_kg is None:
        return
    best = best_lift(session, user.id, exercise_id)
    if best is None or best < goal.start_kg:
        goal.start_kg = best
        session.add(goal)


def refresh_goal(session: Session, user: User, exercise_id: int) -> None:
    """The strength goal of this exercise is reached at the first working set that lifts the target, or not at all.
    Worked out again when a set is deleted, corrected or changes between warm-up and working. The caller commits."""
    goal = find_strength_goal(session, user.id, exercise_id)
    if goal is None:
        return
    first = session.exec(
        select(WorkoutSet)
        .where(
            WorkoutSet.user_id == user.id,
            WorkoutSet.exercise_id == exercise_id,
            col(WorkoutSet.warmup).is_(False),
            WorkoutSet.weight_kg >= goal.target_kg,
        )
        .order_by(col(WorkoutSet.id))
    ).first()
    goal.achieved_at = first.created_at if first else None
    session.add(goal)


def place_late_set(session: Session, user: User, workout_id: int, seconds_ago: int) -> tuple[Workout, datetime]:
    """The workout of a set that is sent late, and when it was done. It goes where it was done,
    also when that workout is over by now, and doesn't start a new one."""
    workout = workouts.get_own_workout(session, user, workout_id)
    started = workouts.as_utc(workout.started_at)
    now = datetime.now(timezone.utc)
    if now - started > timedelta(days=LATE_SET_DAYS):
        raise HTTPException(status_code=422, detail="Too old to add to")
    # The daily limit goes by the time of the set, which is in the past here, so a workout has a limit of its own
    in_workout = session.exec(select(func.count()).select_from(WorkoutSet).where(WorkoutSet.workout_id == workout.id)).one()
    if in_workout >= SETS_PER_DAY:
        raise HTTPException(status_code=429, detail="This workout is full")
    # Inside the workout, whatever the phone says
    done_at = min(max(now - timedelta(seconds=seconds_ago), started), started + workouts.MAX_WORKOUT_LENGTH, now)
    # A workout that ended by itself ended at the last set the server knew about
    if workout.ended_at is not None and workouts.as_utc(workout.ended_at) < done_at:
        workout.ended_at = done_at
        session.add(workout)
    return workout, done_at


@router.post("/sets", status_code=201, responses={404: {"description": "Workout not found"}})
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
    check_daily_limit(session, WorkoutSet, WorkoutSet.user_id == user.id, limit=SETS_PER_DAY)
    if new_set.workout_id is None:
        # The first set starts a workout by itself, in case Start was forgotten
        workout = workouts.find_active_workout(session, user) or workouts.start_workout(session, user)
        done_at = datetime.now(timezone.utc)
    else:
        workout, done_at = place_late_set(session, user, new_set.workout_id, new_set.seconds_ago)
    record = is_new_record(session, user, new_set.exercise_id, new_set.weight_kg, new_set.reps)
    # Only a set that went for a rep record can break one, and only if there was something to beat
    best = most_reps(session, user, new_set.exercise_id, new_set.weight_kg) if new_set.record_try else None
    # The owner comes from the token, never from the request body
    db_set = WorkoutSet.model_validate(
        new_set,
        update={
            "user_id": user.id,
            "workout_id": workout.id,
            # Set by the server, like the owner: a client's clock can be wrong
            "created_at": done_at,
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
    # Read before the goal is saved: a commit empties the object, and it would be read from the database again
    saved = db_set.model_dump()
    return {
        **saved,
        "goal_reached": mark_goal_reached(session, user, db_set),
        "rep_record": best is not None and saved["reps"] > best,
    }


def get_own_set(session: Session, user: User, set_id: int) -> WorkoutSet:
    """The user's set. Someone else's gets the same 404 as a missing one, so ids can't be probed."""
    found = session.get(WorkoutSet, set_id)
    if found is None or found.user_id != user.id:
        raise HTTPException(status_code=404, detail="Set not found")
    return found


@router.patch("/sets/{set_id}", response_model=WorkoutSet, responses={404: {"description": "Set not found"}})
def update_set(
    body: WorkoutSetUpdate,
    set_id: int = Path(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """Corrects the numbers of a set, or marks it as a warm-up and back. When it was done stays the same."""
    changed = get_own_set(session, user, set_id)
    changed.sqlmodel_update(body.model_dump(exclude_none=True))
    session.add(changed)
    refresh_records(session, user, changed.exercise_id)
    refresh_goal(session, user, changed.exercise_id)
    lower_goal_start(session, user, changed.exercise_id)
    session.commit()
    session.refresh(changed)
    return changed


@router.delete(
    "/sets/{set_id}",
    status_code=204,
    responses={404: {"description": "Set not found"}},
)
def delete_set(
    set_id: int = Path(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    set_to_delete = get_own_set(session, user, set_id)
    # Its video analysis points to it, so it goes first
    found = session.get(SetAnalysis, set_id)
    if found is not None:
        session.delete(found)
        session.flush()
    session.delete(set_to_delete)
    refresh_records(session, user, set_to_delete.exercise_id)
    refresh_goal(session, user, set_to_delete.exercise_id)
    lower_goal_start(session, user, set_to_delete.exercise_id)
    session.commit()
