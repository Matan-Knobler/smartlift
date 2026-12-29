"""After a workout: did an injured area hurt in one of its exercises? Asked only when there is a reason to."""

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Path
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, select

from auth import get_current_user
from database import MAX_ID, get_session
from models import Exercise, ExerciseFeel, Injury, User, Workout, WorkoutSet
from schemas import FeelAnswers, FeelQuestion, PendingFeel
from routers.workouts import as_utc, find_active_workout, get_own_workout

router = APIRouter()

# Later than this nobody remembers how a set felt, so the question is dropped
ASK_WITHIN = timedelta(hours=24)


def questions_for(session: Session, user_id: int, workout_id: int) -> list[FeelQuestion]:
    """For each injured area, the exercises of the workout that load it. Empty when there is nothing to ask."""
    areas = session.exec(
        select(Injury.area)
        .where(Injury.user_id == user_id, col(Injury.resolved_at).is_(None))
        .order_by(col(Injury.started_at), col(Injury.id))
    ).all()
    if not areas:
        return []
    done = select(WorkoutSet.exercise_id).where(WorkoutSet.workout_id == workout_id)
    exercises = session.exec(select(Exercise).where(col(Exercise.id).in_(done)).order_by(col(Exercise.name))).all()
    questions = []
    for area in areas:
        loading = [exercise.id for exercise in exercises if area in exercise.loads_areas]
        if loading:
            questions.append(FeelQuestion(area=area, exercise_ids=loading))
    return questions


@router.get("/feel-questions/pending", response_model=PendingFeel | None)
def pending_questions(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """What to ask about the last workout, or null. Also null while a workout is running."""
    # Ends a forgotten workout first, so that one is asked about too
    if find_active_workout(session, user) is not None:
        return None
    with_sets = select(WorkoutSet.workout_id).where(WorkoutSet.user_id == user.id)
    workout = session.exec(
        select(Workout)
        .where(Workout.user_id == user.id, col(Workout.id).in_(with_sets))
        .order_by(col(Workout.started_at).desc())
        .limit(1)
    ).first()
    if workout is None or datetime.now(timezone.utc) - as_utc(workout.ended_at) > ASK_WITHIN:
        return None
    answered = session.exec(select(ExerciseFeel.id).where(ExerciseFeel.workout_id == workout.id).limit(1)).first()
    if answered is not None:
        return None
    questions = questions_for(session, user.id, workout.id)
    return PendingFeel(workout_id=workout.id, questions=questions) if questions else None


@router.post(
    "/workouts/{workout_id}/feel",
    status_code=204,
    responses={404: {"description": "Workout not found"}, 409: {"description": "Still running, or already answered"}},
)
def save_answers(
    body: FeelAnswers,
    workout_id: int = Path(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    workout = get_own_workout(session, user, workout_id)
    if workout.ended_at is None:
        raise HTTPException(status_code=409, detail="Workout is still running")
    # Only what would be asked can be answered, so no row says something about an exercise that wasn't done
    asked = {
        (question.area, exercise_id)
        for question in questions_for(session, user.id, workout_id)
        for exercise_id in question.exercise_ids
    }
    for answer in body.answers:
        if (answer.area, answer.exercise_id) not in asked:
            raise HTTPException(status_code=422, detail="This was not asked about this workout")
        session.add(ExerciseFeel(workout_id=workout_id, **answer.model_dump()))
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=409, detail="Already answered")
