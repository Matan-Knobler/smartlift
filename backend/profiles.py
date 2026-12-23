"""What a user tells about themselves, and how their weight changes. Used to work out nutrition targets."""

from datetime import datetime, timedelta, timezone
from statistics import mean

from fastapi import APIRouter, Depends
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, select

from auth import get_current_user
from database import get_session
from models import BodyWeight, Profile, User, WeightGoal
from schemas import ProfileIn, ProfilePublic, ProfileSaved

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


def week_average(session: Session, user_id: int) -> float | None:
    """The average weight of the last seven days, or the latest weighing when that is older. Weight jumps by a kilo
    or two from day to day, so one good morning is not enough when there are other weighings that week."""
    week_ago = datetime.now(timezone.utc) - timedelta(days=7)
    weights = session.exec(
        select(BodyWeight.weight_kg).where(BodyWeight.user_id == user_id, BodyWeight.measured_at >= week_ago)
    ).all()
    if weights:
        # The same precision as a scale, so three times 75.1 is 75.1
        return round(mean(weights), 1)
    latest = latest_weighing(session, user_id)
    return None if latest is None else latest.weight_kg


def check_weight_goal(session: Session, user_id: int) -> bool:
    """Called after a weighing. True only for the one that reached the goal. The caller commits."""
    goal = session.get(WeightGoal, user_id)
    average = week_average(session, user_id)
    if goal is None or average is None or goal.achieved_at is not None:
        return False
    if goal.start_kg is None:
        # The goal was set before any weighing, so this one is where the user starts
        goal.start_kg = average
        session.add(goal)
        return False
    if goal.start_kg > goal.target_kg:
        reached = average <= goal.target_kg
    else:
        # A goal at the starting weight is about staying there, so there is no moment of reaching it
        reached = goal.start_kg < goal.target_kg <= average
    if reached:
        goal.achieved_at = datetime.now(timezone.utc)
        session.add(goal)
    return reached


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


@router.put("/profile", response_model=ProfileSaved)
def save_profile(
    data: ProfileIn,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """Replaces the whole profile. An empty weight keeps the history as it is."""
    fields = data.model_dump(exclude={"weight_kg"})
    user_id = user.id

    def save() -> bool:
        """Whether this weight reached the weight goal."""
        profile = session.get(Profile, user_id) or Profile(user_id=user_id)
        for field, value in fields.items():
            setattr(profile, field, value)
        session.add(profile)
        reached = False
        if data.weight_kg is not None:
            record_weight(session, user_id, data.weight_kg)
            reached = check_weight_goal(session, user_id)
        session.commit()
        return reached

    try:
        reached = save()
    except IntegrityError:
        # Two first saves at the same moment, like a double tap: the other one created the row,
        # so this one updates it
        session.rollback()
        reached = save()
    return ProfileSaved(**public_profile(session, user_id).model_dump(), weight_goal_reached=reached)
