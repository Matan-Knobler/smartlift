"""The exercise library: the short list for the picker, and one exercise in full."""

from fastapi import APIRouter, Depends, HTTPException, Path, Response
from sqlmodel import Session, select

from auth import get_current_user
from database import MAX_ID, get_session
from models import Exercise, User
from seed import load_hebrew_aliases
from schemas import (
    ExerciseDetail,
    ExerciseSummary,
)

router = APIRouter()


# The exercise library changes only when the server is redeployed with a new library file, so the browser
# may keep it for an hour. "private": only the user's own browser keeps it, never a shared proxy
LIBRARY_CACHE = "private, max-age=3600"


# The list leaves out the long fields, so opening the picker stays fast on a phone
@router.get("/exercises", response_model=list[ExerciseSummary])
def get_exercises(
    response: Response,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    response.headers["Cache-Control"] = LIBRARY_CACHE
    aliases = load_hebrew_aliases()
    # Sorted, so the list reads the same every time
    rows = session.exec(select(Exercise).order_by(Exercise.name)).all()
    return [
        ExerciseSummary.model_validate(row, from_attributes=True).model_copy(
            update={"aliases_he": aliases.get(row.name, [])}
        )
        for row in rows
    ]


@router.get(
    "/exercises/{exercise_id}",
    response_model=ExerciseDetail,
    responses={404: {"description": "Exercise not found"}},
)
def get_exercise(
    response: Response,
    exercise_id: int = Path(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    response.headers["Cache-Control"] = LIBRARY_CACHE
    exercise = session.get(Exercise, exercise_id)
    if exercise is None:
        raise HTTPException(status_code=404, detail="Exercise not found")
    return exercise
