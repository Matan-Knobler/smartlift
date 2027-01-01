"""The last planned set as a try for a rep record: the same weight, as many reps as possible.

The same weight and not a heavier one: it is safer alone, and going above the target already leads to
"ready to progress" the next time."""

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from sqlmodel import Session, and_, col, func, or_, select

from routers import workouts
from auth import get_current_user
from database import MAX_ID, get_session
from models import Exercise, Profile, User, WorkoutSet
from routers.progress import plan_targets, pushable
from schemas import RepRecord

router = APIRouter()

# With fewer reps the weight is too heavy to try alone, and with more it is a test of patience and not of strength
TARGET_REPS = range(3, 11)
# How long an exercise rests after a try. A choice and not from a study: hard sets take longer to recover from
TRY_AGAIN_AFTER = timedelta(weeks=4)
# Fast, technical lifts and jumps: going until the reps run out is how they go wrong
NOT_TRIED = ("plyometrics", "olympic weightlifting", "strongman")


def most_reps(session: Session, user: User, exercise_id: int, weight_kg: float, outside_workout: int | None = None) -> int | None:
    """The most reps the user did in this exercise with exactly this weight. None if never."""
    query = select(func.max(WorkoutSet.reps)).where(
        WorkoutSet.user_id == user.id,
        WorkoutSet.exercise_id == exercise_id,
        WorkoutSet.weight_kg == weight_kg,
        col(WorkoutSet.warmup).is_(False),
    )
    if outside_workout is not None:
        query = query.where(WorkoutSet.workout_id != outside_workout)
    return session.exec(query).one()


def may_try(session: Session, user: User, exercise_id: int) -> bool:
    """Not in exercises that are risky to push to the end, and not for trainees who may be under 18.
    Only the birth year is known, so 18 this year counts too, like in the nutrition targets. No year: offered."""
    category = session.exec(select(Exercise.category).where(Exercise.id == exercise_id)).first()
    born = session.exec(select(Profile.birth_year).where(Profile.user_id == user.id)).first()
    minor = born is not None and datetime.now(timezone.utc).year - born <= 18
    return category not in NOT_TRIED and not minor


def tried_lately(session: Session, user: User, exercise_id: int, workout_id: int) -> bool:
    """One try in a workout, and one in a few weeks for each exercise."""
    since = datetime.now(timezone.utc) - TRY_AGAIN_AFTER
    lately = and_(WorkoutSet.exercise_id == exercise_id, WorkoutSet.created_at > since)
    return session.exec(
        select(WorkoutSet.id)
        .where(
            WorkoutSet.user_id == user.id,
            col(WorkoutSet.record_try).is_(True),
            or_(WorkoutSet.workout_id == workout_id, lately),
        )
        .limit(1)
    ).first() is not None


@router.get("/sets/rep-record", response_model=RepRecord | None)
def offer_rep_record(
    exercise_id: int = Query(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """The rep record to go for in the next set, or null when this is not the moment."""
    workout = workouts.find_active_workout(session, user)
    # A tired or sick day is not a day to push. Without a plan nobody knows which set is the last
    if workout is None or workout.program_day_id is None or workout.readiness in ("tired", "sick"):
        return None
    targets = plan_targets(session, workout.program_day_id, [exercise_id]).get(exercise_id, [])
    if len(targets) != 1 or targets[0].reps not in TARGET_REPS:
        return None
    target = targets[0]
    today = session.exec(
        select(WorkoutSet.weight_kg, WorkoutSet.reps).where(
            WorkoutSet.workout_id == workout.id,
            WorkoutSet.exercise_id == exercise_id,
            col(WorkoutSet.warmup).is_(False),
        )
    ).all()
    # Exactly one set is left, and the sets before it went as planned, all with one weight
    if len(today) == 0 or len(today) != target.sets - 1 or len({weight for weight, _ in today}) > 1:
        return None
    weight_kg = today[0][0]
    if min(reps for _, reps in today) < target.reps or weight_kg < (target.weight_kg or 0):
        return None
    if not may_try(session, user, exercise_id):
        return None
    if not pushable(session, user, [exercise_id]) or tried_lately(session, user, exercise_id, workout.id):
        return None
    before = most_reps(session, user, exercise_id, weight_kg, outside_workout=workout.id)
    # The first time with this weight: there is nothing to beat
    if before is None:
        return None
    return RepRecord(weight_kg=weight_kg, reps=max(before, *(reps for _, reps in today)))
