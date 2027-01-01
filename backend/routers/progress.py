""""Ready to progress": after the trainee did all the reps, the screen offers one more rep or more weight.

Nothing is saved: it is worked out from the finished workouts on every read. It never offers less,
and never names a weight: machines go up in different jumps, so how much is the trainee's choice."""

from typing import NamedTuple

from fastapi import APIRouter, Depends, Query
from sqlmodel import Session, and_, col, false, func, or_, select

from routers import workouts
from auth import get_current_user
from database import MAX_ID, get_session
from models import Exercise, Program, ProgramDay, ProgramExercise, User, Workout, WorkoutSet
from routers.programs import blocking_areas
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
# Exercises that are held for time. Sets only count reps, so "one more rep" would make no sense
HOLDS = (
    "Plank", "Side Bridge", "Downward Facing Balance", "Isometric Chest Squeezes",
    "Isometric Neck Exercise - Front And Back", "Isometric Neck Exercise - Sides", "Plate Pinch", "Crucifix",
)


class Target(NamedTuple):
    sets: int
    reps: int
    weight_kg: float | None
    # The top of a rep range, or None for a single number
    reps_max: int | None = None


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
    With a rep range (6-10) the one sign is that every planned set reached the top of it.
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
            top = target.reps_max or target.reps
            planned_weight = target.weight_kg or 0
            reached = len(now.reps) >= target.sets and min(now.reps) >= top and now.weight_kg >= planned_weight
            above = reached and max(now.reps) > top
            streak = reached and reached_before
            if target.reps_max is None:
                ready = above or streak or (reached and now.strength_left)
            else:
                ready = reached
        if ready and shown is None:
            ranged = target is not None and target.reps_max is not None
            reason = "top" if ranged else "above" if above else "streak" if streak else "effort"
            shown = offer(now, kept, reason, planned=target is not None, ranged=ranged)
        else:
            shown = None
        before, reached_before = now, reached
    return shown


def offer(done: PastWorkout, target_reps: int, reason: str, planned: bool, ranged: bool = False) -> Ready | None:
    """What can be offered after this workout, or None when there is nothing to add."""
    reps = min(done.reps)
    if done.weight_kg == 0:
        # Bodyweight: only reps can go up
        options = ["reps"] if reps < MANY_REPS else []
    elif ranged or reps >= MANY_REPS:
        # A range is climbed with reps, so at its top only the weight is left to raise
        options = ["weight"]
    elif done.weight_kg < LIGHT_KG:
        options = ["reps", "weight"] if reps >= target_reps + LIGHT_EXTRA_REPS else ["reps"]
    else:
        # In a plan the planned reps are the top, so only the weight goes up
        options = ["weight"] if planned else ["reps", "weight"]
    if not options:
        return None
    return Ready(weight_kg=done.weight_kg, reps=reps, target_reps=target_reps, reason=reason, options=options)


def plan_targets(session: Session, day_id: int | None, exercise_ids: list[int]) -> dict[int, list[Target]]:
    """What the plan day of the workout asks of each of these exercises. One that isn't in the day is missing."""
    if day_id is None:
        return {}
    targets: dict[int, list[Target]] = {}
    for row in session.exec(
        select(ProgramExercise).where(ProgramExercise.day_id == day_id, col(ProgramExercise.exercise_id).in_(exercise_ids))
    ):
        targets.setdefault(row.exercise_id, []).append(Target(row.sets, row.reps, row.weight_kg, row.reps_max))
    return targets


def followed(user: User, exercise_id: int, target: Target | None):
    """The condition for a set of this exercise from a workout that can be compared with today's."""
    if target is None:
        return WorkoutSet.exercise_id == exercise_id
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
            # None turns into "IS NULL", so a single number is only compared with a single number
            ProgramExercise.reps_max == target.reps_max,
            ProgramExercise.weight_kg == target.weight_kg,
        )
    )
    return and_(WorkoutSet.exercise_id == exercise_id, col(Workout.program_day_id).in_(same_target_days))


def past_sessions(session: Session, user: User, targets: dict[int, Target | None]) -> dict[int, list[PastWorkout]]:
    """For each exercise, the finished workouts with working sets of it, oldest first. Tired and sick days don't count."""
    # Numbers the sets of each exercise from the newest, so one query can take the last ones of every exercise
    place = func.row_number().over(partition_by=col(WorkoutSet.exercise_id), order_by=col(WorkoutSet.id).desc())
    numbered = (
        select(WorkoutSet.id, WorkoutSet.exercise_id, WorkoutSet.workout_id, WorkoutSet.weight_kg, WorkoutSet.reps,
               Workout.strength_left, place.label("place"))
        .join(Workout)
        .where(
            WorkoutSet.user_id == user.id,
            or_(false(), *(followed(user, exercise_id, target) for exercise_id, target in targets.items())),
            col(WorkoutSet.warmup).is_(False),
            col(Workout.ended_at).is_not(None),
            or_(col(Workout.readiness).is_(None), col(Workout.readiness).not_in(["tired", "sick"])),
        )
        .subquery()
    )
    by_exercise: dict[int, dict[int, list]] = {exercise_id: {} for exercise_id in targets}
    for row in session.exec(select(*numbered.c).where(numbered.c.place <= SETS_LOOKED_AT).order_by(numbered.c.id)):
        by_exercise[row.exercise_id].setdefault(row.workout_id, []).append(row)
    return {
        exercise_id: [past_workout(sets) for sets in by_workout.values()]
        for exercise_id, by_workout in by_exercise.items()
    }


def past_workout(sets: list) -> PastWorkout:
    top = max(one.weight_kg for one in sets)
    left = sets[0].exercise_id in (sets[0].strength_left or [])
    return PastWorkout(top, [one.reps for one in sets if one.weight_kg == top], left)


def pushable(session: Session, user: User, exercise_ids: list[int]) -> list[int]:
    """Without stretches, bike rides and holds, which have no "one more rep" to work towards, and without what loads an injury."""
    kept = session.exec(
        select(Exercise.id).where(
            col(Exercise.id).in_(exercise_ids),
            col(Exercise.category).not_in(NOT_PUSHED),
            col(Exercise.name).not_in(HOLDS),
        )
    ).all()
    blocked = blocking_areas(session, user.id, set(kept))
    return [exercise_id for exercise_id in kept if exercise_id not in blocked]


def histories_of(
    session: Session, user: User, exercise_ids: list[int], day_id: int | None
) -> dict[int, tuple[list[PastWorkout], Target | None]]:
    """The past workouts of each exercise and what the plan day asks of it. An exercise that is never pushed is missing.

    The same number of queries for one exercise or for ten."""
    planned = plan_targets(session, day_id, exercise_ids)
    targets = {}
    for exercise_id in pushable(session, user, exercise_ids):
        asked = planned.get(exercise_id, [])
        # Twice in one day, with different targets: the past sets can't be told apart
        if len(asked) <= 1:
            targets[exercise_id] = asked[0] if asked else None
    past = past_sessions(session, user, targets)
    return {exercise_id: (past[exercise_id], target) for exercise_id, target in targets.items()}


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
    past = histories_of(session, user, [exercise_id], workout.program_day_id).get(exercise_id)
    if past is None:
        return None
    history, target = past
    found = suggest(history, target)
    # The plan already asks for more than was done, so there is nothing to add to it
    if found is None or (target is not None and target.weight_kg is not None and found.weight_kg < target.weight_kg):
        return None
    return found
