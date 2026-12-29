"""Coach notes: a coach writes to a linked trainee, about a workout or an exercise or in general."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Path, Response
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, func, select

from routers.coaching import get_coached_trainee, require_role
from database import MAX_ID, get_session
from limits import NOTES_PER_DAY, check_daily_limit
from models import CoachLink, CoachNote, Exercise, User, Workout
from schemas import NoteIn, NotePublic

router = APIRouter()

# The most the lists send. Old rows stay in the database, they just stop loading
COACH_LIST_LIMIT = 50
UNREAD_LIMIT = 50
READ_LIMIT = 3


def current_coach_id(session: Session, trainee_id: int) -> int | None:
    link = session.exec(
        select(CoachLink).where(
            CoachLink.trainee_id == trainee_id,
            col(CoachLink.accepted_at).is_not(None),
            col(CoachLink.ended_at).is_(None),
        )
    ).first()
    return None if link is None else link.coach_id


def public_notes(session: Session, *conditions, limit: int | None = None) -> list[NotePublic]:
    """Notes matching the conditions, newest first, each with the day of its workout."""
    rows = session.exec(
        select(CoachNote, Workout.started_at)
        .join(Workout, col(CoachNote.workout_id) == col(Workout.id), isouter=True)
        .where(*conditions)
        .order_by(col(CoachNote.created_at).desc(), col(CoachNote.id).desc())
        .limit(limit)
    ).all()
    return [NotePublic(**note.model_dump(exclude={"trainee_id", "coach_id"}), workout_started_at=started_at)
            for note, started_at in rows]


def find_note_by_client_id(session: Session, coach_id: int, trainee_id: int, client_id: str | None) -> NotePublic | None:
    """The note this coach already saved for this trainee with this client_id, if there is one."""
    if client_id is None:
        return None
    notes = public_notes(session, CoachNote.coach_id == coach_id, CoachNote.trainee_id == trainee_id,
                         CoachNote.client_id == client_id)
    return notes[0] if notes else None


@router.post("/trainees/{trainee_id}/notes", status_code=201, response_model=NotePublic)
def add_note(
    body: NoteIn,
    response: Response,
    trainee: User = Depends(get_coached_trainee),
    coach: User = Depends(require_role("coach")),
    session: Session = Depends(get_session),
):
    # Read now: after a rollback these objects would have to be loaded again
    coach_id, trainee_id = coach.id, trainee.id
    # Sent again because the answer got lost: return the note from the first time, with 200
    already_saved = find_note_by_client_id(session, coach_id, trainee_id, body.client_id)
    if already_saved is not None:
        response.status_code = 200
        return already_saved
    # Counted for the coach across all their trainees, so more trainees doesn't mean more notes
    check_daily_limit(session, CoachNote, CoachNote.coach_id == coach_id, limit=NOTES_PER_DAY)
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
        client_id=body.client_id,
    )
    session.add(note)
    try:
        session.commit()
    except IntegrityError:
        # Two requests with the same client_id at the same moment: the other one won
        session.rollback()
        winner = find_note_by_client_id(session, coach_id, trainee_id, body.client_id)
        if winner is None:
            raise
        response.status_code = 200
        return winner
    return public_notes(session, CoachNote.id == note.id)[0]


@router.get("/trainees/{trainee_id}/notes", response_model=list[NotePublic])
def list_notes_for_coach(
    trainee: User = Depends(get_coached_trainee),
    coach: User = Depends(require_role("coach")),
    session: Session = Depends(get_session),
):
    """The latest notes this coach wrote to this trainee, newest first."""
    return public_notes(session, CoachNote.trainee_id == trainee.id, CoachNote.coach_id == coach.id,
                        limit=COACH_LIST_LIMIT)


@router.delete("/trainees/{trainee_id}/notes/{note_id}", status_code=204)
def delete_note(
    note_id: int = Path(ge=1, le=MAX_ID),
    trainee: User = Depends(get_coached_trainee),
    coach: User = Depends(require_role("coach")),
    session: Session = Depends(get_session),
):
    note = session.get(CoachNote, note_id)
    # The same answer for a missing note and somebody else's, so ids tell nothing
    if note is None or note.trainee_id != trainee.id or note.coach_id != coach.id:
        raise HTTPException(status_code=404, detail="Note not found")
    session.delete(note)
    session.commit()


@router.get("/notes", response_model=list[NotePublic])
def list_my_notes(
    trainee: User = Depends(require_role("trainee")),
    session: Session = Depends(get_session),
):
    """Every unread note and the few latest read ones, from the coach linked now. Empty without a link."""
    coach_id = current_coach_id(session, trainee.id)
    if coach_id is None:
        return []
    mine = (CoachNote.trainee_id == trainee.id, CoachNote.coach_id == coach_id)
    unread = public_notes(session, *mine, col(CoachNote.read_at).is_(None), limit=UNREAD_LIMIT)
    read = public_notes(session, *mine, col(CoachNote.read_at).is_not(None), limit=READ_LIMIT)
    return sorted(unread + read, key=lambda note: (note.created_at, note.id), reverse=True)


@router.get("/notes/exercises", response_model=list[NotePublic])
def list_latest_exercise_notes(
    trainee: User = Depends(require_role("trainee")),
    session: Session = Depends(get_session),
):
    """The latest note about each exercise, read or not. Shown while that exercise is being done."""
    coach_id = current_coach_id(session, trainee.id)
    if coach_id is None:
        return []
    # Ids grow with time, so the largest id of an exercise is its latest note
    latest = (
        select(func.max(CoachNote.id))
        .where(CoachNote.trainee_id == trainee.id, CoachNote.coach_id == coach_id,
               col(CoachNote.exercise_id).is_not(None))
        .group_by(col(CoachNote.exercise_id))
    )
    return public_notes(session, col(CoachNote.id).in_(latest))


@router.post("/notes/{note_id}/read", status_code=204)
def mark_note_read(
    note_id: int = Path(ge=1, le=MAX_ID),
    trainee: User = Depends(require_role("trainee")),
    session: Session = Depends(get_session),
):
    note = session.get(CoachNote, note_id)
    if note is None or note.trainee_id != trainee.id or note.coach_id != current_coach_id(session, trainee.id):
        raise HTTPException(status_code=404, detail="Note not found")
    # The first time is the one that counts
    if note.read_at is None:
        note.read_at = datetime.now(timezone.utc)
        session.add(note)
        session.commit()
