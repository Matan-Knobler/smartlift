"""What a user tells about themselves, and how their weight changes. Used to work out nutrition targets."""

from datetime import datetime, timedelta, timezone
from statistics import mean

from fastapi import APIRouter, Depends
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, select

from auth import get_current_user
from database import get_session
from models import BodyWeight, Profile, User, WeightGoal
from schemas import ProfileIn, ProfilePublic, ProfileSaved, QueryTime, WeighingIn, WeighingSaved
from routers.workouts import as_utc

router = APIRouter()

# The longest day, when the clock goes back, and an hour to spare. A day that started earlier isn't today
LONGEST_DAY = timedelta(hours=26)
# A phone's clock can be a little ahead of the server's, and just after midnight that matters
CLOCK_AHEAD = timedelta(minutes=5)


def latest_weighing(session: Session, user_id: int) -> BodyWeight | None:
    return session.exec(
        select(BodyWeight)
        .where(BodyWeight.user_id == user_id)
        .order_by(col(BodyWeight.measured_at).desc(), col(BodyWeight.id).desc())
        .limit(1)
    ).first()


def start_of_today(day_started: datetime | None, now: datetime) -> datetime:
    """When the user's day started. Without it, or when the phone's clock is wrong, the day in UTC is used."""
    if day_started is not None and now - LONGEST_DAY <= day_started <= now + CLOCK_AHEAD:
        return day_started
    return now.replace(hour=0, minute=0, second=0, microsecond=0)


def record_weight(
    session: Session, user_id: int, weight_kg: float, day_started: datetime | None = None, stepped_on_scale: bool = False
) -> None:
    """Add a weighing. A second one on the same day replaces the first, so fixing a typo leaves no false history
    and the table can't be flooded. The same weight as last time is kept only when the user stepped on the scale:
    the profile form sends the weight along with every save."""
    now = datetime.now(timezone.utc)
    latest = latest_weighing(session, user_id)
    if latest is not None and latest.weight_kg == weight_kg and not stepped_on_scale:
        return
    if latest is None or as_utc(latest.measured_at) < start_of_today(day_started, now):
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
    fields = {} if profile is None else profile.model_dump(exclude={"user_id", "plan_since"})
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
    # Midnight on the user's phone: until 3 at night, the day in UTC is still yesterday. In the address and not in
    # the body, where a server from before it would refuse the whole form
    day_started: QueryTime | None = None,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """Replaces the whole profile. An empty weight keeps the history as it is."""
    fields = data.model_dump(exclude={"weight_kg"})
    user_id = user.id

    def save() -> bool:
        """Whether this weight reached the weight goal."""
        profile = session.get(Profile, user_id)
        if profile is None:
            profile = Profile(user_id=user_id)
        elif (profile.goal, profile.activity) != (data.goal, data.activity):
            profile.plan_since = datetime.now(timezone.utc).date()
        for field, value in fields.items():
            setattr(profile, field, value)
        session.add(profile)
        reached = False
        if data.weight_kg is not None:
            record_weight(session, user_id, data.weight_kg, day_started)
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


@router.post("/weighings", response_model=WeighingSaved)
def weigh_in(
    data: WeighingIn,
    day_started: QueryTime | None = None,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """Only today's weight. The rest of the profile stays as it is."""
    record_weight(session, user.id, data.weight_kg, day_started, stepped_on_scale=True)
    reached = check_weight_goal(session, user.id)
    session.commit()
    return WeighingSaved(weight_kg=data.weight_kg, weight_goal_reached=reached)
