"""What to do instead of an exercise that loads an injured area."""

import json
from functools import cache
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Path as PathParam
from sqlmodel import Session, col, func, select

from auth import get_current_user
from routers.coaching import get_coached_trainee, require_role
from database import MAX_ID, get_session
from models import Exercise, ExerciseFeel, Injury, User, Workout
from schemas import Alternative, PainReport

router = APIRouter()

HOW_MANY = 3
# Ways of lifting weights: a press from one can stand in for a press from another.
# Stretching and cardio are not here, so they are only replaced by their own kind
LIFTING = {"strength", "powerlifting", "olympic weightlifting", "strongman"}
# Per injured area: exercises that still load it, but are usually easier on it.
# A rule of thumb from training guides, not medical advice, so they are offered with a warning
GENTLE_PATH = Path(__file__).parent.parent / "data" / "gentle_exercises.json"


# The exercises most gyms have and most people know, by main muscle, the first choice first.
# Without it the closest match was often an exercise nobody has heard of
FAMILIAR_PATH = Path(__file__).parent.parent / "data" / "familiar_exercises.json"
# Where to look when nothing for the same muscle is safe, the nearest first
RELATED: dict[str, list[str]] = {
    "quadriceps": ["glutes", "hamstrings", "abductors"],
    "hamstrings": ["glutes", "quadriceps"],
    "glutes": ["hamstrings", "quadriceps"],
    "lower back": ["glutes", "hamstrings", "abdominals"],
    "adductors": ["quadriceps", "hamstrings"],
    "abductors": ["quadriceps", "hamstrings"],
    "chest": ["triceps", "shoulders"],
    "shoulders": ["traps", "chest"],
    "lats": ["middle back", "biceps"],
    "middle back": ["lats", "biceps"],
    "traps": ["middle back", "shoulders"],
    "triceps": ["chest"],
    "biceps": ["lats"],
}


@cache
def load_json(path: Path) -> dict[str, list[str]]:
    with open(path, encoding="utf-8") as file:
        return json.load(file)


def is_gentle(exercise: Exercise, injured: set[str]) -> bool:
    """Every injured area this exercise loads has it on its gentle list."""
    gentle = load_json(GENTLE_PATH)
    return all(exercise.name in gentle.get(area, []) for area in injured.intersection(exercise.loads_areas))


def pick(original: Exercise, candidates: list[Exercise], injured: set[str]) -> list[Alternative]:
    """Up to three, from the best kind that has any:

    1. Familiar exercises for the same muscle that load nothing injured
    2. The same muscle with something that is easier on the injury, with a warning
    3. Familiar exercises for a related muscle
    4. Less familiar ones for the same muscle, only simple strength exercises"""
    familiar = {name: (muscle, rank) for muscle, names in load_json(FAMILIAR_PATH).items() for rank, name in enumerate(names)}
    lifting = original.category in LIFTING

    def order(exercise: Exercise):
        return (
            familiar.get(exercise.name, ("", 99))[1],
            exercise.equipment != original.equipment,
            exercise.level != "beginner",
            exercise.name,
        )

    ordered = sorted(candidates, key=order)
    safe = [e for e in ordered if not injured.intersection(e.loads_areas)]
    same_muscle = [e for e in safe if e.primary_muscle == original.primary_muscle]
    known = [e for e in same_muscle if e.name in familiar]
    careful = [
        e for e in ordered
        if e.primary_muscle == original.primary_muscle and injured.intersection(e.loads_areas) and is_gentle(e, injured)
    ]
    # A stretch or a jump has no familiar list, so any of its own kind will do
    simple = [e for e in same_muscle if not lifting or (e.category == "strength" and e.level != "expert")]

    chosen = [(e, False) for e in known] + [(e, True) for e in careful]
    if not chosen and lifting:
        related = RELATED.get(original.primary_muscle, [])
        nearby = [e for e in safe if e.name in familiar and e.primary_muscle in related]
        # The best of each related muscle comes before the second best of any
        nearby.sort(key=lambda e: (familiar[e.name][1], related.index(e.primary_muscle)))
        chosen = [(e, False) for e in nearby]
    if not chosen:
        chosen = [(e, False) for e in simple]
    return [
        Alternative(exercise_id=e.id, caution=caution, other_muscle=e.primary_muscle != original.primary_muscle)
        for e, caution in chosen[:HOW_MANY]
    ]


@router.get("/exercises/{exercise_id}/alternatives", response_model=list[Alternative])
def list_alternatives(
    exercise_id: int = PathParam(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    return alternatives_for(session, user.id, exercise_id)


@router.get("/trainees/{trainee_id}/exercises/{exercise_id}/alternatives", response_model=list[Alternative])
def list_trainee_alternatives(
    exercise_id: int = PathParam(ge=1, le=MAX_ID),
    trainee: User = Depends(get_coached_trainee),
    coach: User = Depends(require_role("coach")),
    session: Session = Depends(get_session),
):
    """For a coach building a plan: by the trainee's injuries, not the coach's."""
    return alternatives_for(session, trainee.id, exercise_id)


def pain_reports(session: Session, user_id: int) -> list[PainReport]:
    """What the trainee said hurt an area, while that injury is still open. The newest first."""
    last_at = func.max(Workout.ended_at)
    rows = session.exec(
        select(ExerciseFeel.exercise_id, ExerciseFeel.area, func.count(), last_at)
        .join(Workout, col(Workout.id) == ExerciseFeel.workout_id)
        .join(Injury, col(Injury.area) == ExerciseFeel.area)
        .where(
            Workout.user_id == user_id,
            Injury.user_id == user_id,
            col(Injury.resolved_at).is_(None),
            col(ExerciseFeel.hurt).is_(True),
            # An answer about an earlier injury of the same area, which healed, doesn't count
            col(Workout.ended_at) >= Injury.started_at,
        )
        .group_by(col(ExerciseFeel.exercise_id), col(ExerciseFeel.area))
        .order_by(last_at.desc())
    ).all()
    return [PainReport(exercise_id=e, area=area, times=times, last_at=at) for e, area, times, at in rows]


def alternatives_for(session: Session, user_id: int, exercise_id: int) -> list[Alternative]:
    """Empty when the exercise loads nothing that hurts this user, so there is nothing to replace."""
    original = session.get(Exercise, exercise_id)
    if original is None:
        raise HTTPException(status_code=404, detail="Exercise not found")
    injured = set(session.exec(
        select(Injury.area).where(Injury.user_id == user_id, col(Injury.resolved_at).is_(None))
    ))
    if not injured.intersection(original.loads_areas):
        return []
    # A strength exercise is never replaced by a stretch
    categories = LIFTING if original.category in LIFTING else {original.category}
    # What already hurt is not offered again
    leave_out = {report.exercise_id for report in pain_reports(session, user_id)} | {original.id}
    candidates = session.exec(
        select(Exercise).where(col(Exercise.category).in_(categories), col(Exercise.id).not_in(leave_out))
    ).all()
    return pick(original, list(candidates), injured)
