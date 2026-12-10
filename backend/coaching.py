"""Linking a trainee to a coach: the coach's code, the request, accepting it and ending it."""

import secrets
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Path
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, select

from auth import get_current_user
from database import MAX_SQLITE_ID, get_session
from models import CoachLink, User
from schemas import CoachLinkCreate, CoachLinkPublic, CoachPublic, UserPublic

router = APIRouter()

# Without 0/O and 1/I/L, which are easy to mix up when reading a code aloud
CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
# 31 options for each of 8 letters is about 850 billion codes, too many to guess
CODE_LENGTH = 8


def require_role(role: str):
    """Builds a dependency that lets in only users with this role."""

    def check(user: User = Depends(get_current_user)) -> User:
        if user.role != role:
            raise HTTPException(status_code=403, detail=f"Only a {role} can do this")
        return user

    return check


def find_coach(session: Session, code: str) -> User:
    """The coach a code belongs to. Small letters and dashes are fine, since people type it by hand."""
    clean_code = code.replace("-", "").strip().upper()
    coach = session.exec(select(User).where(User.coach_code == clean_code)).first()
    if coach is None:
        raise HTTPException(status_code=404, detail="No coach has this code")
    return coach


def get_open_link(session: Session, user: User, link_id: int) -> CoachLink:
    """An open link this user is part of. Someone else's or an ended one gets the same 404 as a missing one."""
    link = session.get(CoachLink, link_id)
    if link is None or link.ended_at is not None or user.id not in (link.coach_id, link.trainee_id):
        raise HTTPException(status_code=404, detail="Link not found")
    return link


# Makes the first code, and replaces it if it got into the wrong hands.
# Existing trainees stay: their links point to the coach, not to the code
@router.post("/coach-code", response_model=UserPublic)
def replace_coach_code(
    coach: User = Depends(require_role("coach")),
    session: Session = Depends(get_session),
):
    # secrets, not random: the next code can't be predicted from earlier ones
    coach.coach_code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))
    session.add(coach)
    session.commit()
    session.refresh(coach)
    return coach


@router.get("/coaches/{code}", response_model=CoachPublic)
def read_coach(
    code: str = Path(max_length=20),
    trainee: User = Depends(require_role("trainee")),
    session: Session = Depends(get_session),
):
    return find_coach(session, code)


@router.post("/coach-links", status_code=201, response_model=CoachLinkPublic)
def request_coach(
    request: CoachLinkCreate,
    trainee: User = Depends(require_role("trainee")),
    session: Session = Depends(get_session),
):
    coach = find_coach(session, request.code)
    link = CoachLink(coach_id=coach.id, trainee_id=trainee.id, created_at=datetime.now(timezone.utc))
    session.add(link)
    try:
        session.commit()
    except IntegrityError:
        # The index on open links refused it, so this is right even for two requests at the same moment
        session.rollback()
        raise HTTPException(status_code=409, detail="You already have a coach or a waiting request")
    return CoachLinkPublic(id=link.id, email=coach.email, created_at=link.created_at, accepted_at=None)


@router.get("/coach-links", response_model=list[CoachLinkPublic])
def list_links(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    if user.role == "coach":
        my_side, other_side = CoachLink.coach_id, CoachLink.trainee_id
    else:
        my_side, other_side = CoachLink.trainee_id, CoachLink.coach_id
    # One query for the links and the emails together, however many trainees there are
    return session.exec(
        select(CoachLink.id, User.email, CoachLink.created_at, CoachLink.accepted_at)
        .join(User, col(User.id) == other_side)
        .where(my_side == user.id, col(CoachLink.ended_at).is_(None))
        .order_by(col(CoachLink.id))
    ).all()


@router.post("/coach-links/{link_id}/accept", status_code=204)
def accept_link(
    link_id: int = Path(ge=1, le=MAX_SQLITE_ID),
    coach: User = Depends(require_role("coach")),
    session: Session = Depends(get_session),
):
    link = get_open_link(session, coach, link_id)
    # Accepting twice keeps the first time
    if link.accepted_at is None:
        link.accepted_at = datetime.now(timezone.utc)
        session.add(link)
        session.commit()


# Declining, canceling a request and disconnecting are the same thing: the link is over.
# The row stays as history
@router.delete("/coach-links/{link_id}", status_code=204)
def end_link(
    link_id: int = Path(ge=1, le=MAX_SQLITE_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    link = get_open_link(session, user, link_id)
    link.ended_at = datetime.now(timezone.utc)
    session.add(link)
    session.commit()
