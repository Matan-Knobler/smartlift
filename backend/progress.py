""""Ready to progress": after the trainee did all the reps, the screen offers one more rep or more weight.

Nothing is saved: it is worked out from the finished workouts on every read. It never offers less,
and never names a weight: machines go up in different jumps, so how much is the trainee's choice."""

from typing import NamedTuple

from fastapi import APIRouter, Depends, Query
from sqlmodel import Session, col, or_, select

import workouts
from auth import get_current_user
from database import MAX_ID, get_session
from models import Exercise, Program, ProgramDay, ProgramExercise, User, Workout, WorkoutSet
from programs import blocking_areas
from schemas import Ready

router = APIRouter()

# From here on, more reps build little strength, so only more weight is offered
MANY_REPS = 15
# Under this a single jump of weight is large (2.5 kg on 5 kg is half as much again), so reps come first
LIGHT_KG = 25
# How far above the target a light weight must be before more weight is offered
LIGHT_EXTRA_REPS = 2
# Enough past sets to look back over, so a long history doesn't make the question slower
SETS_LOOKED_AT = 200
# Kinds of exercise where more reps or more weight is not progress
NOT_PUSHED = ("stretching", "cardio")


class Target(NamedTuple):
    sets: int
    reps: int
    weight_kg: float | None


class PastWorkout(NamedTuple):
    """One past workout in one exercise: the heaviest working weight, and the reps of each set at it."""

    weight_kg: float
    reps: list[int]
    # The trainee said they could have done more
    strength_left: bool = False


def suggest(history: list[PastWorkout], target: Target | None) -> Ready | None:
    """history is oldest first. The answer is about the newest workout in it.

    With a plan the workout must reach the planned sets and reps, and then one more sign is needed: it went above
    them, it reached them the time before as well, or the trainee said there was strength left.
    Without a plan it must match the time before. At a new weight there is no time before, and strength left is enough.
    After a suggestion, the next workout at the same weight stays quiet: ignoring it must not nag."""
    before: PastWorkout | None = None
    reached_before = False
    shown = None
    for now in history:
        same_weight = before is not None and before.weight_kg == now.weight_kg
        if not same_weight:
            shown, reached_before = None, False
        if target is None:
            kept = min(before.reps) if same_weight else min(now.reps)
            reached = same_weight and len(now.reps) >= len(before.reps) and min(now.reps) >= kept
            above = reached and min(now.reps) > kept
            streak = reached
            ready = reached or (now.strength_left and not same_weight)
        else:
            kept = target.reps
            planned_weight = target.weight_kg or 0
            reached = len(now.reps) >= target.sets and min(now.reps) >= kept and now.weight_kg >= planned_weight
            above = reached and max(now.reps) > kept
            streak = reached and reached_before
            ready = above or streak or (reached and now.strength_left)
        if ready and shown is None:
            shown = offer(now, kept, "above" if above else "streak" if streak else "effort", planned=target is not None)
        else:
            shown = None
        before, reached_before = now, reached
    return shown


def offer(done: PastWorkout, target_reps: int, reason: str, planned: bool) -> Ready | None:
    """What can be offered after this workout, or None when there is nothing to add."""
    reps = min(done.reps)
    if done.weight_kg == 0:
        # Bodyweight: only reps can go up
        options = ["reps"] if reps < MANY_REPS else []
    elif reps >= MANY_REPS:
        options = ["weight"]
    elif done.weight_kg < LIGHT_KG:
        options = ["reps", "weight"] if reps >= target_reps + LIGHT_EXTRA_REPS else ["reps"]
    else:
        # In a plan the planned reps are the top, so only the weight goes up
        options = ["weight"] if planned else ["reps", "weight"]
    if not options:
        return None
    return Ready(weight_kg=done.weight_kg, reps=reps, target_reps=target_reps, reason=reason, options=options)


def plan_targets(session: Session, user: User, day_id: int | None, exercise_id: int) -> list[Target]:
    """What the running workout's day asks of this exercise. Empty when it isn't in the day."""
    if day_id is None:
        return []
    rows = session.exec(
        select(ProgramExercise).where(ProgramExercise.day_id == day_id, ProgramExercise.exercise_id == exercise_id)
    )
    return [Target(row.sets, row.reps, row.weight_kg) for row in rows]


def past_sessions(session: Session, user: User, exercise_id: int, target: Target | None) -> list[PastWorkout]:
    """The finished workouts with working sets of this exercise, oldest first. Tired and sick days don't count."""
    query = (
        select(WorkoutSet.workout_id, WorkoutSet.weight_kg, WorkoutSet.reps, Workout.strength_left)
        .join(Workout)
        .where(
            WorkoutSet.user_id == user.id,
            WorkoutSet.exercise_id == exercise_id,
            col(WorkoutSet.warmup).is_(False),
            col(Workout.ended_at).is_not(None),
            or_(col(Workout.readiness).is_(None), col(Workout.readiness).not_in(["tired", "sick"])),
        )
    )
    if target is not None:
        # Only workouts that followed the same target, so a heavy day and a light day are never compared.
        # Looked up by the target and not by the day: saving a program again makes new days, and old ones are kept
        same_target_days = (
            select(ProgramExercise.day_id)
            .join(ProgramDay, col(ProgramDay.id) == ProgramExercise.day_id)
            .join(Program, col(Program.id) == ProgramDay.program_id)
            .where(
                Program.trainee_id == user.id,
                ProgramExercise.exercise_id == exercise_id,
                ProgramExercise.reps == target.reps,
                ProgramExercise.weight_kg == target.weight_kg,
            )
        )
        query = query.where(col(Workout.program_day_id).in_(same_target_days))
    newest = session.exec(query.order_by(col(WorkoutSet.id).desc()).limit(SETS_LOOKED_AT)).all()

    by_workout: dict[int, list[tuple[float, int]]] = {}
    left = set()
    for workout_id, weight_kg, reps, strength_left in reversed(newest):
        by_workout.setdefault(workout_id, []).append((weight_kg, reps))
        if exercise_id in (strength_left or []):
            left.add(workout_id)
    sessions = []
    for workout_id, done in by_workout.items():
        top = max(weight for weight, _ in done)
        sessions.append(PastWorkout(top, [reps for weight, reps in done if weight == top], workout_id in left))
    return sessions


def can_push(session: Session, user: User, exercise_id: int) -> bool:
    """A stretch or a bike ride has no "one more rep" to work towards, and an injured area is not pushed."""
    exercise = session.get(Exercise, exercise_id)
    return (
        exercise is not None
        and exercise.category not in NOT_PUSHED
        and not blocking_areas(session, user.id, {exercise_id})
    )


def history_of(session: Session, user: User, exercise_id: int, day_id: int | None) -> tuple[list[PastWorkout], Target | None] | None:
    """The past workouts of an exercise and what the plan day asks of it. None when it is never pushed."""
    if not can_push(session, user, exercise_id):
        return None
    targets = plan_targets(session, user, day_id, exercise_id)
    # Twice in one day, with different targets: the past sets can't be told apart
    if len(targets) > 1:
        return None
    target = targets[0] if targets else None
    return past_sessions(session, user, exercise_id, target), target


@router.get("/sets/ready", response_model=Ready | None)
def get_ready(
    exercise_id: int = Query(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """What to offer before the first working set of this exercise in the running workout, or null."""
    workout = workouts.find_active_workout(session, user)
    # A tired or sick day is not a day to push
    if workout is None or workout.readiness in ("tired", "sick"):
        return None
    started = session.exec(
        select(WorkoutSet.id).where(
            WorkoutSet.workout_id == workout.id,
            WorkoutSet.exercise_id == exercise_id,
            col(WorkoutSet.warmup).is_(False),
        ).limit(1)
    ).first()
    if started is not None:
        return None
    past = history_of(session, user, exercise_id, workout.program_day_id)
    if past is None:
        return None
    history, target = past
    found = suggest(history, target)
    # The plan already asks for more than was done, so there is nothing to add to it
    if found is None or (target is not None and target.weight_kg is not None and found.weight_kg < target.weight_kg):
        return None
    return found
