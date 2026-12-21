"""What to do instead of an exercise that loads an injured area."""

import json
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Path as PathParam
from sqlmodel import Session, col, select

from auth import get_current_user
from database import MAX_ID, get_session
from models import Exercise, Injury, User
from schemas import Alternative

router = APIRouter()

HOW_MANY = 3
# Per injured area: exercises that still load it, but are usually easier on it.
# A rule of thumb from training guides, not medical advice, so they are offered with a warning
GENTLE_PATH = Path(__file__).parent / "data" / "gentle_exercises.json"


def load_gentle() -> dict[str, list[str]]:
    with open(GENTLE_PATH, encoding="utf-8") as file:
        return json.load(file)


def is_gentle(exercise: Exercise, injured: set[str], gentle: dict[str, list[str]]) -> bool:
    """Every injured area this exercise loads has it on its gentle list."""
    return all(exercise.name in gentle.get(area, []) for area in injured.intersection(exercise.loads_areas))


def pick(original: Exercise, candidates: list[Exercise], injured: set[str]) -> list[Alternative]:
    """Up to three: the same muscle with no injured area first, then gentle ones with a warning.
    Another muscle only when the same one has nothing to offer."""

    def closest_first(exercise: Exercise):
        return (
            exercise.equipment != original.equipment,
            exercise.primary_muscle not in original.secondary_muscles,
            exercise.level != "beginner",
            exercise.name,
        )

    ordered = sorted(candidates, key=closest_first)
    safe = [e for e in ordered if not injured.intersection(e.loads_areas)]
    same_muscle = [e for e in safe if e.primary_muscle == original.primary_muscle]
    gentle = load_gentle()
    careful = [
        e for e in ordered
        if e.primary_muscle == original.primary_muscle and e not in safe and is_gentle(e, injured, gentle)
    ]
    chosen = [(e, False) for e in same_muscle] + [(e, True) for e in careful]
    if not chosen:
        chosen = [(e, False) for e in safe]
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
    """Empty when the exercise loads nothing that hurts, so there is nothing to replace."""
    original = session.get(Exercise, exercise_id)
    if original is None:
        raise HTTPException(status_code=404, detail="Exercise not found")
    injured = set(session.exec(
        select(Injury.area).where(Injury.user_id == user.id, col(Injury.resolved_at).is_(None))
    ))
    if not injured.intersection(original.loads_areas):
        return []
    # Same category, so a strength exercise is never replaced by a stretch
    candidates = session.exec(
        select(Exercise).where(Exercise.category == original.category, Exercise.id != original.id)
    ).all()
    return pick(original, list(candidates), injured)
