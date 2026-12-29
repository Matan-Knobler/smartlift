"""The exercise library: the short list for the picker, and one exercise in full."""

import gzip
from hashlib import sha256
from threading import Lock
from typing import NamedTuple

from fastapi import APIRouter, Depends, Header, HTTPException, Path, Response
from pydantic import TypeAdapter
from sqlmodel import Session, col, func, select

from auth import get_current_user
from database import MAX_ID, get_session
from models import Exercise, User, Workout, WorkoutSet
from seed import load_hebrew_aliases
from schemas import (
    ExerciseDetail,
    ExerciseSummary,
)

router = APIRouter()


# The exercise library changes only when the server is redeployed with a new library file, so the browser
# may keep it for an hour. "private": only the user's own browser keeps it, never a shared proxy
LIBRARY_CACHE = "private, max-age=3600"
# About two workouts, so someone who alternates between two days sees both
RECENT_EXERCISES = 8


class ExerciseList(NamedTuple):
    """The list, ready to send: as JSON, the same compressed, and a short fingerprint of its content."""

    body: bytes
    compressed: bytes
    etag: str


SUMMARIES = TypeAdapter(list[ExerciseSummary])

# Built on the first request and kept until the server restarts. The library changes only at startup
# (seed.py), and building it for every request took most of a second on the free server
_exercise_list: ExerciseList | None = None
_building = Lock()


def exercise_list(session: Session) -> ExerciseList:
    global _exercise_list
    # The lock: requests that arrive together right after a restart build it once, not each its own
    with _building:
        if _exercise_list is None:
            aliases = load_hebrew_aliases()
            # Sorted, so the list reads the same every time
            rows = session.exec(select(Exercise).order_by(Exercise.name)).all()
            body = SUMMARIES.dump_json(
                [
                    ExerciseSummary.model_validate(row, from_attributes=True).model_copy(
                        update={"aliases_he": aliases.get(row.name, [])}
                    )
                    for row in rows
                ]
            )
            _exercise_list = ExerciseList(body, gzip.compress(body), f'"{sha256(body).hexdigest()[:16]}"')
        return _exercise_list


def forget_exercise_list() -> None:
    """For tests, where each one has its own database."""
    global _exercise_list
    _exercise_list = None


# The list leaves out the long fields, so opening the picker stays fast on a phone
@router.get("/exercises", response_model=list[ExerciseSummary])
def get_exercises(
    accept_encoding: str = Header(default=""),
    if_none_match: str | None = Header(default=None),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    ready = exercise_list(session)
    headers = {"Cache-Control": LIBRARY_CACHE, "ETag": ready.etag, "Vary": "Accept-Encoding"}
    # The browser already has this exact list, so only say it is still good
    if if_none_match is not None and ready.etag.strip('"') in if_none_match:
        return Response(status_code=304, headers=headers)
    body = ready.body
    # Compressed once in advance. GZipMiddleware leaves a reply that is already compressed alone
    if "gzip" in accept_encoding:
        body = ready.compressed
        headers["Content-Encoding"] = "gzip"
    return Response(body, media_type="application/json", headers=headers)


# Above /exercises/{exercise_id}: the first address that fits is used, and "recent" would be read as an id
@router.get("/exercises/recent", response_model=list[int])
def get_recent_exercises(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """The ids of the exercises the user did last, newest first. The running workout's are already on its screen."""
    return session.exec(
        select(WorkoutSet.exercise_id)
        .join(Workout)
        .where(WorkoutSet.user_id == user.id, col(Workout.ended_at).is_not(None))
        # One row for each exercise, sorted by its newest set
        .group_by(col(WorkoutSet.exercise_id))
        .order_by(func.max(WorkoutSet.id).desc())
        .limit(RECENT_EXERCISES)
    ).all()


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
