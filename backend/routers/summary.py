"""The summary card: what the user did in one week or month."""

from datetime import timezone

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlmodel import Session, col, select

from auth import get_current_user
from database import get_session
from models import User, Workout, WorkoutSet
from routers import coaching, workouts
from schemas import QueryTime, Summary

router = APIRouter()


@router.get("/summary", response_model=Summary)
def read_summary(
    since: QueryTime,
    # Empty for the current week or month, which has no end yet
    until: QueryTime | None = None,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    # Ends a forgotten workout first, like the other lists
    workouts.find_active_workout(session, user)
    period = [Workout.user_id == user.id, Workout.started_at >= since.astimezone(timezone.utc)]
    if until is not None:
        period.append(Workout.started_at < until.astimezone(timezone.utc))

    # The times and not a number of days: only the browser knows where the user's midnight is
    starts = session.exec(
        select(Workout.started_at).where(*period, coaching.counts_as_training()).order_by(col(Workout.started_at))
    ).all()

    # The sets of the period, without warm-ups
    def of_period(*columns):
        return (
            select(*columns)
            .join(Workout, col(Workout.id) == WorkoutSet.workout_id)
            .where(*period, col(WorkoutSet.warmup).is_(False))
        )

    counts = session.exec(
        of_period(WorkoutSet.exercise_id, func.count()).group_by(col(WorkoutSet.exercise_id))
    ).all()
    # Oldest first, and every record beats the ones before it, so the last one of an exercise is its best
    records = {}
    for one in session.exec(
        of_period(WorkoutSet.exercise_id, WorkoutSet.weight_kg, WorkoutSet.reps)
        .where(col(WorkoutSet.is_record).is_(True))
        .order_by(col(WorkoutSet.id))
    ):
        # Taken out first, so the exercise moves to the end: the dictionary stays in the order of the newest records
        records.pop(one.exercise_id, None)
        records[one.exercise_id] = one
    return {
        "starts": [workouts.as_utc(start) for start in starts],
        "exercises": [{"exercise_id": exercise_id, "sets": sets} for exercise_id, sets in counts],
        # The newest record first
        "records": [record._asdict() for record in reversed(records.values())],
    }
