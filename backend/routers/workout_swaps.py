"""Swapping a planned exercise in one workout, for example when the machine is taken. Tomorrow the plan is as it was.

An exercise that loads an injured area is swapped in programs.py instead, until the injury heals."""

from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Path as PathParam
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, delete, select

from routers.alternatives import HOW_MANY, load_json
from auth import get_current_user
from database import MAX_ID, get_session
from models import Exercise, ProgramExercise, User, Workout, WorkoutSwap
from routers.programs import blocking_areas, injury_marks
from schemas import SwapIn
from routers.workouts import get_own_workout

router = APIRouter()

# Exercises that train the same movement, so one can stand in for another. The first in each family is offered first
FAMILIES_PATH = Path(__file__).parent.parent / "data" / "movement_families.json"
# In one family, but so alike that offering one instead of the other helps nobody: both need the same dumbbells
SAME_THING = [{"Dumbbell Shoulder Press", "Seated Dumbbell Press"}]

NOT_FOUND = {404: {"description": "Workout not found, or no such exercise in its plan"}}
WORKOUT_OVER = {409: {"description": "The workout is over"}}


def family_of(name: str) -> list[str]:
    """What can stand in for this exercise, the first choice first. Empty when nothing does."""
    for family in load_json(FAMILIES_PATH).values():
        if name in family:
            return [other for other in family if other != name and {name, other} not in SAME_THING]
    return []


def choose(original: Exercise, candidates: list[Exercise]) -> list[Exercise]:
    """The first few, with at least one that needs other equipment: the usual reason to swap is that this one is taken."""
    chosen = candidates[:HOW_MANY]
    if all(exercise.equipment == original.equipment for exercise in chosen):
        other = next((exercise for exercise in candidates if exercise.equipment != original.equipment), None)
        if other is not None:
            chosen[-1] = other
    return chosen


def running_plan(
    workout_id: int = PathParam(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
) -> Workout:
    """The user's own workout, while it is still going. Every route here depends on this."""
    workout = get_own_workout(session, user, workout_id)
    if workout.ended_at is not None:
        raise HTTPException(status_code=409, detail="Workout already ended")
    return workout


def planned_exercise(
    position: int = PathParam(ge=0, lt=10),
    workout: Workout = Depends(running_plan),
    session: Session = Depends(get_session),
) -> Exercise:
    """What the plan asks for in this place of the workout's day."""
    exercise = session.exec(
        select(Exercise)
        .join(ProgramExercise, col(ProgramExercise.exercise_id) == Exercise.id)
        .where(ProgramExercise.day_id == workout.program_day_id, ProgramExercise.position == position)
    ).first()
    if exercise is None:
        raise HTTPException(status_code=404, detail="No such exercise in this workout's plan")
    return exercise


@router.get("/workouts/{workout_id}/swaps/{position}/options", response_model=list[int], responses=NOT_FOUND | WORKOUT_OVER)
def list_swap_options(
    workout: Workout = Depends(running_plan),
    planned: Exercise = Depends(planned_exercise),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """Up to three exercises to do instead, the best first. Empty when only the full list can help."""
    family = family_of(planned.name)
    found = {exercise.name: exercise for exercise in session.exec(select(Exercise).where(col(Exercise.name).in_(family)))}
    # Already part of today, planned or swapped in, so it wouldn't be instead of anything
    today = set(session.exec(select(ProgramExercise.exercise_id).where(ProgramExercise.day_id == workout.program_day_id)))
    today.update(session.exec(select(WorkoutSwap.exercise_id).where(WorkoutSwap.workout_id == workout.id)))
    hurting = blocking_areas(session, user.id, {exercise.id for exercise in found.values()})
    candidates = [found[name] for name in family if found[name].id not in today and found[name].id not in hurting]
    return [exercise.id for exercise in choose(planned, candidates)]


@router.put(
    "/workouts/{workout_id}/swaps/{position}",
    status_code=204,
    responses=NOT_FOUND | {409: {"description": "The workout is over, or the exercise is swapped until an injury heals"},
                           422: {"description": "The other exercise loads an injury, or is not another exercise"}},
)
def save_workout_swap(
    body: SwapIn,
    position: int,
    workout: Workout = Depends(running_plan),
    planned: Exercise = Depends(planned_exercise),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """Do another exercise in this place, in this workout only. Choosing again replaces the first choice."""
    marks = {mark.exercise_id: mark for mark in injury_marks(session, user.id, {planned.id, body.exercise_id})}
    if planned.id in marks:
        raise HTTPException(status_code=409, detail="This exercise loads an open injury, swap it until it heals")
    if session.get(Exercise, body.exercise_id) is None or body.exercise_id == planned.id or (
        body.exercise_id in marks and not marks[body.exercise_id].caution
    ):
        raise HTTPException(status_code=422, detail="This exercise can't be the replacement")
    swap = session.exec(
        select(WorkoutSwap).where(WorkoutSwap.workout_id == workout.id, WorkoutSwap.position == position)
    ).first() or WorkoutSwap(workout_id=workout.id, position=position)
    swap.exercise_id = body.exercise_id
    session.add(swap)
    try:
        session.commit()
    except IntegrityError:
        # Two taps at the same moment. The other one is saved, and that is as good
        session.rollback()


@router.delete("/workouts/{workout_id}/swaps/{position}", status_code=204, responses=NOT_FOUND | WORKOUT_OVER)
def delete_workout_swap(
    position: int = PathParam(ge=0, lt=10),
    workout: Workout = Depends(running_plan),
    session: Session = Depends(get_session),
):
    """Back to what the plan says. Nothing to delete is fine too."""
    session.exec(delete(WorkoutSwap).where(WorkoutSwap.workout_id == workout.id, WorkoutSwap.position == position))
    session.commit()
