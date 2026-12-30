"""The progress list and the graph of one exercise, for the trainee and for their coach. The calculation is in progress_curve.py."""

from collections import defaultdict
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Path
from sqlmodel import Session, col, select

from auth import get_current_user
from database import MAX_ID, get_session
from models import Exercise, Injury, User, Workout, WorkoutSet
from progress_curve import Point, SetDone, best_lately, best_of_each_workout, trend
from routers.coaching import get_coached_trainee
from routers.workouts import as_utc
from schemas import CoachExerciseProgress, CoachProgressRow, ExerciseProgress, ProgressInjury, ProgressPoint, ProgressRecord, ProgressRow, ProgressSet, SmallLinePoint

router = APIRouter()

# The small line in the list shows the same range that the big graph opens on
SMALL_LINE = timedelta(days=90)


def find_exercise(exercise_id: int = Path(ge=1, le=MAX_ID), session: Session = Depends(get_session)) -> Exercise:
    exercise = session.get(Exercise, exercise_id)
    if exercise is None:
        raise HTTPException(status_code=404, detail="Exercise not found")
    return exercise


def shown_set(point: Point) -> ProgressSet:
    return ProgressSet(weight_kg=point.weight_kg, reps=point.reps, height=point.score)


def working_sets(session: Session, user_id: int, exercise_id: int | None = None) -> dict[int, list[SetDone]]:
    """Working sets of finished workouts, by exercise: one exercise, or all of them when none is named.

    Nothing is saved, so fixing or deleting a set changes the graph."""
    query = (
        select(
            WorkoutSet.exercise_id,
            WorkoutSet.workout_id,
            Workout.started_at,
            WorkoutSet.weight_kg,
            WorkoutSet.reps,
            Workout.readiness,
            WorkoutSet.is_record,
        )
        .join(Workout, col(Workout.id) == WorkoutSet.workout_id)
        .where(
            WorkoutSet.user_id == user_id,
            col(WorkoutSet.warmup).is_(False),
            col(Workout.ended_at).is_not(None),
        )
        # So that of two equal sets the same one is picked every time
        .order_by(col(WorkoutSet.id))
    )
    if exercise_id is not None:
        query = query.where(WorkoutSet.exercise_id == exercise_id)

    sets = defaultdict(list)
    for exercise, workout_id, started_at, weight_kg, reps, readiness, is_record in session.exec(query):
        easy_day = readiness in ("tired", "sick")
        sets[exercise].append(SetDone(workout_id, as_utc(started_at), weight_kg, reps, easy_day, is_record))
    return sets


def graph_of(session: Session, user_id: int, exercise_id: int) -> tuple[str, list[ProgressPoint]]:
    graph = best_of_each_workout(working_sets(session, user_id, exercise_id).get(exercise_id, []))
    points = [
        ProgressPoint(
            **shown_set(point).model_dump(),
            when=point.when,
            easy_day=point.easy_day,
            record=point.record and ProgressRecord(**point.record._asdict()),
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


def rows_of(session: Session, user_id: int) -> list[ProgressRow]:
    """Every exercise the user has done, the latest first. One query for all of them."""
    now = datetime.now(timezone.utc)
    rows = []
    for exercise_id, sets in working_sets(session, user_id).items():
        graph = best_of_each_workout(sets)
        last = graph.points[-1]
        rows.append(ProgressRow(
            exercise_id=exercise_id,
            kind=graph.kind,
            workouts=len(graph.points),
            last_done=last.when,
            last=shown_set(last),
            trend=trend(graph.points, now),
            line=[
                SmallLinePoint(when=point.when, height=best.score)
                for point, best in zip(graph.points, best_lately(graph.points))
                if point.when >= last.when - SMALL_LINE
            ],
        ))
    return sorted(rows, key=lambda row: (row.last_done, row.exercise_id), reverse=True)


@router.get("/progress", response_model=list[ProgressRow])
def list_my_progress(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    return rows_of(session, user.id)


@router.get("/trainees/{trainee_id}/progress", response_model=list[CoachProgressRow])
def list_trainee_progress(
    trainee: User = Depends(get_coached_trainee),
    session: Session = Depends(get_session),
):
    rows = rows_of(session, trainee.id)
    # One query for the open injuries and one for the exercises, however long the list is
    open_areas = list(dict.fromkeys(session.exec(
        select(Injury.area)
        .where(Injury.user_id == trainee.id, col(Injury.resolved_at).is_(None))
        .order_by(col(Injury.started_at), col(Injury.id))
    )))
    loads = dict(session.exec(
        select(Exercise.id, Exercise.loads_areas).where(col(Exercise.id).in_([row.exercise_id for row in rows]))
    ).all())
    return [
        CoachProgressRow(
            **row.model_dump(),
            hurting_areas=[area for area in open_areas if area in loads[row.exercise_id]],
        )
        for row in rows
    ]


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
