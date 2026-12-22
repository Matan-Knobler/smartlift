"""What a user tells about themselves, and how their weight changes. Used to work out nutrition targets."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, select

from auth import get_current_user
from database import get_session
from models import BodyWeight, Profile, User
from schemas import ProfileIn, ProfilePublic

router = APIRouter()


def latest_weighing(session: Session, user_id: int) -> BodyWeight | None:
    return session.exec(
        select(BodyWeight)
        .where(BodyWeight.user_id == user_id)
        .order_by(col(BodyWeight.measured_at).desc(), col(BodyWeight.id).desc())
        .limit(1)
    ).first()


def record_weight(session: Session, user_id: int, weight_kg: float) -> None:
    """Add a weighing if the weight changed. A second change on the same day replaces the first,
    so fixing a typo leaves no false history and the table can't be flooded."""
    now = datetime.now(timezone.utc)
    latest = latest_weighing(session, user_id)
    if latest is not None and latest.weight_kg == weight_kg:
        return
    if latest is None or latest.measured_at.date() != now.date():
        latest = BodyWeight(user_id=user_id, weight_kg=weight_kg, measured_at=now)
    latest.weight_kg = weight_kg
    latest.measured_at = now
    session.add(latest)


def public_profile(session: Session, user_id: int) -> ProfilePublic:
    """The profile with the latest weight. Empty fields for someone who never filled it in."""
    profile = session.get(Profile, user_id)
    latest = latest_weighing(session, user_id)
    fields = {} if profile is None else profile.model_dump(exclude={"user_id"})
    return ProfilePublic(**fields, weight_kg=None if latest is None else latest.weight_kg)


@router.get("/profile", response_model=ProfilePublic)
def read_profile(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    return public_profile(session, user.id)


@router.put("/profile", response_model=ProfilePublic)
def save_profile(
    data: ProfileIn,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """Replaces the whole profile. An empty weight keeps the history as it is."""
    fields = data.model_dump(exclude={"weight_kg"})
    user_id = user.id

    def save() -> None:
        profile = session.get(Profile, user_id) or Profile(user_id=user_id)
        for field, value in fields.items():
            setattr(profile, field, value)
        session.add(profile)
        if data.weight_kg is not None:
            record_weight(session, user_id, data.weight_kg)
        session.commit()

    try:
        save()
    except IntegrityError:
        # Two first saves at the same moment, like a double tap: the other one created the row,
        # so this one updates it
        session.rollback()
        save()
    return public_profile(session, user_id)
