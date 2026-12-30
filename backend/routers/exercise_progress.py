"""The progress graph of one exercise, for the trainee and for their coach. The calculation is in progress_curve.py."""

from fastapi import APIRouter, Depends, HTTPException, Path
from sqlmodel import Session, col, select

from auth import get_current_user
from database import MAX_ID, get_session
from models import Exercise, Injury, User, Workout, WorkoutSet
from progress_curve import Point, SetDone, best_lately, best_of_each_workout
from routers.coaching import get_coached_trainee
from routers.workouts import as_utc
from schemas import CoachExerciseProgress, ExerciseProgress, ProgressInjury, ProgressPoint, ProgressSet

router = APIRouter()


def find_exercise(exercise_id: int = Path(ge=1, le=MAX_ID), session: Session = Depends(get_session)) -> Exercise:
    exercise = session.get(Exercise, exercise_id)
    if exercise is None:
        raise HTTPException(status_code=404, detail="Exercise not found")
    return exercise


def shown_set(point: Point) -> ProgressSet:
    return ProgressSet(weight_kg=point.weight_kg, reps=point.reps, height=point.score)


def graph_of(session: Session, user_id: int, exercise_id: int) -> tuple[str, list[ProgressPoint]]:
    """Working sets of finished workouts only. Nothing is saved, so fixing or deleting a set changes the graph."""
    rows = session.exec(
        select(
            WorkoutSet.workout_id,
            Workout.started_at,
            WorkoutSet.weight_kg,
            WorkoutSet.reps,
            Workout.readiness,
            WorkoutSet.record_try,
        )
        .join(Workout, col(Workout.id) == WorkoutSet.workout_id)
        .where(
            WorkoutSet.user_id == user_id,
            WorkoutSet.exercise_id == exercise_id,
            col(WorkoutSet.warmup).is_(False),
            col(Workout.ended_at).is_not(None),
        )
        # So that of two equal sets the same one is picked every time
        .order_by(col(WorkoutSet.id))
    )
    graph = best_of_each_workout([
        SetDone(workout_id, as_utc(started_at), weight_kg, reps, readiness in ("tired", "sick"), record_try)
        for workout_id, started_at, weight_kg, reps, readiness, record_try in rows
    ])
    points = [
        ProgressPoint(
            **shown_set(point).model_dump(),
            when=point.when,
            easy_day=point.easy_day,
            record_try=point.record_try,
            line=shown_set(best),
        )
        for point, best in zip(graph.points, best_lately(graph.points))
    ]
    return graph.kind, points


def injuries_of(session: Session, user_id: int, exercise: Exercise, only_open: bool = False) -> list[Injury]:
    """The user's injuries of areas this exercise loads, oldest first."""
    query = select(Injury).where(Injury.user_id == user_id, col(Injury.area).in_(exercise.loads_areas))
    if only_open:
        query = query.where(col(Injury.resolved_at).is_(None))
    return list(session.exec(query.order_by(col(Injury.started_at), col(Injury.id))))


@router.get("/exercises/{exercise_id}/progress", response_model=ExerciseProgress)
def read_my_progress(
    user: User = Depends(get_current_user),
    exercise: Exercise = Depends(find_exercise),
    session: Session = Depends(get_session),
):
    kind, points = graph_of(session, user.id, exercise.id)
    injuries = [
        ProgressInjury(
            area=injury.area,
            started_at=as_utc(injury.started_at),
            resolved_at=injury.resolved_at and as_utc(injury.resolved_at),
        )
        for injury in injuries_of(session, user.id, exercise)
    ]
    return ExerciseProgress(kind=kind, points=points, injuries=injuries)


@router.get("/trainees/{trainee_id}/exercises/{exercise_id}/progress", response_model=CoachExerciseProgress)
def read_trainee_progress(
    trainee: User = Depends(get_coached_trainee),
    exercise: Exercise = Depends(find_exercise),
    session: Session = Depends(get_session),
):
    kind, points = graph_of(session, trainee.id, exercise.id)
    hurting = [injury.area for injury in injuries_of(session, trainee.id, exercise, only_open=True)]
    return CoachExerciseProgress(kind=kind, points=points, hurting_areas=hurting)
