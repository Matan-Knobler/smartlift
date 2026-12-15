"""Coach notes: a coach writes to a linked trainee, about a workout or an exercise or in general."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, col, select

from coaching import get_coached_trainee, require_role
from database import get_session
from models import CoachLink, CoachNote, Exercise, User, Workout
from schemas import NoteIn, NotePublic

router = APIRouter()


@router.post("/trainees/{trainee_id}/notes", status_code=201, response_model=NotePublic)
def add_note(
    body: NoteIn,
    trainee: User = Depends(get_coached_trainee),
    coach: User = Depends(require_role("coach")),
    session: Session = Depends(get_session),
):
    # The workout must be this trainee's, so a coach cannot point a note at somebody else's data
    if body.workout_id is not None:
        workout = session.get(Workout, body.workout_id)
        if workout is None or workout.user_id != trainee.id:
            raise HTTPException(status_code=422, detail="Unknown workout")
    if body.exercise_id is not None and session.get(Exercise, body.exercise_id) is None:
        raise HTTPException(status_code=422, detail="Unknown exercise")
    note = CoachNote(
        trainee_id=trainee.id,
        coach_id=coach.id,
        text=body.text,
        created_at=datetime.now(timezone.utc),
        workout_id=body.workout_id,
        exercise_id=body.exercise_id,
    )
    session.add(note)
    session.commit()
    session.refresh(note)
    return note


@router.get("/trainees/{trainee_id}/notes", response_model=list[NotePublic])
def list_notes_for_coach(
    trainee: User = Depends(get_coached_trainee),
    coach: User = Depends(require_role("coach")),
    session: Session = Depends(get_session),
):
    """The notes this coach wrote to this trainee, newest first."""
    return session.exec(
        select(CoachNote)
        .where(CoachNote.trainee_id == trainee.id, CoachNote.coach_id == coach.id)
        .order_by(col(CoachNote.created_at).desc(), col(CoachNote.id).desc())
    ).all()


@router.get("/notes", response_model=list[NotePublic])
def list_my_notes(
    trainee: User = Depends(require_role("trainee")),
    session: Session = Depends(get_session),
):
    """Notes from the coach this trainee is linked to now, newest first. Empty without a link."""
    link = session.exec(
        select(CoachLink).where(
            CoachLink.trainee_id == trainee.id,
            col(CoachLink.accepted_at).is_not(None),
            col(CoachLink.ended_at).is_(None),
        )
    ).first()
    if link is None:
        return []
    return session.exec(
        select(CoachNote)
        .where(CoachNote.trainee_id == trainee.id, CoachNote.coach_id == link.coach_id)
        .order_by(col(CoachNote.created_at).desc(), col(CoachNote.id).desc())
    ).all()
