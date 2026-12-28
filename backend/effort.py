"""After a workout: in which exercises was there strength left? Asked only where the answer changes the next offer."""

from fastapi import APIRouter, Depends, HTTPException, Path
from sqlmodel import Session, col, func, select

from auth import get_current_user
from database import MAX_ID, get_session
from feel import questions_for
from models import User, Workout, WorkoutSet
from progress import history_of, suggest
from schemas import StrengthLeftIn
from workouts import get_own_workout

router = APIRouter()

# A longer list is not read by anyone who just finished training
MOST_ASKED = 10


def done_in(session: Session, workout: Workout) -> list[int]:
    """The exercises of the workout, in the order they were started. Warm-ups don't count."""
    return list(session.exec(
        select(WorkoutSet.exercise_id)
        .where(WorkoutSet.workout_id == workout.id, col(WorkoutSet.warmup).is_(False))
        .group_by(col(WorkoutSet.exercise_id))
        .order_by(func.min(WorkoutSet.id))
    ).all())


def answer_matters(session: Session, user: User, workout: Workout, exercise_id: int) -> bool:
    """Whether "there was strength left" would bring an offer next time that would not come without it."""
    past = history_of(session, user, exercise_id, workout.program_day_id)
    if past is None or not past[0]:
        return False
    history, target = past
    if_left = [*history[:-1], history[-1]._replace(strength_left=True)]
    return suggest(history, target) is None and suggest(if_left, target) is not None


@router.get(
    "/workouts/{workout_id}/effort-question",
    response_model=list[int],
    responses={404: {"description": "Workout not found"}},
)
def read_question(
    workout_id: int = Path(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """The exercises to ask about, right after the workout ended. Empty when there is nothing to ask."""
    workout = get_own_workout(session, user, workout_id)
    if workout.ended_at is None or workout.strength_left is not None or workout.readiness in ("tired", "sick"):
        return []
    # One question at a time, and whether it hurt matters more
    if questions_for(session, user.id, workout_id):
        return []
    done = done_in(session, workout)[:MOST_ASKED]
    return [exercise_id for exercise_id in done if answer_matters(session, user, workout, exercise_id)]


# PUT and not POST: the whole answer is replaced, so sending it twice changes nothing
@router.put(
    "/workouts/{workout_id}/strength-left",
    status_code=204,
    responses={404: {"description": "Workout not found"}, 409: {"description": "Workout is still running"}},
)
def save_answer(
    body: StrengthLeftIn,
    workout_id: int = Path(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    workout = get_own_workout(session, user, workout_id)
    if workout.ended_at is None:
        raise HTTPException(status_code=409, detail="Workout is still running")
    if not set(body.exercise_ids) <= set(done_in(session, workout)):
        raise HTTPException(status_code=422, detail="This was not done in the workout")
    workout.strength_left = sorted(set(body.exercise_ids))
    session.add(workout)
    session.commit()
