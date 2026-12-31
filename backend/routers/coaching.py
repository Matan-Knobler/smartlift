"""Coaches and trainees: linking the two, and what a coach may see of a linked trainee."""

import secrets
from collections import defaultdict
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Path
from sqlalchemy import case, func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import aliased
from sqlmodel import Session, col, select

from auth import get_current_user, refuse_demo
from database import MAX_ID, get_session
from limits import LINK_REQUESTS_PER_DAY, check_daily_limit
from models import CoachLink, Injury, ProgramExercise, User, Workout, WorkoutSet, WorkoutSwap
from schemas import (
    QueryTime,
    NO_NUL,
    CoachLinkCreate,
    CoachLinkPublic,
    CoachPublic,
    SharingIn,
    WorkoutDetail,
    UserPublic,
    WorkoutSummary,
)

router = APIRouter()


def counts_as_training():
    """Whether a workout tells the coach anything: it has a set, or the trainee marked how they feel.

    A workout that was only started has neither, so it is not a day of training and not news.
    One place decides, so the list, the week bar and "days since the last workout" always agree."""
    # Its own copy of the sets table, because the list query joins the real one for counting
    sets = aliased(WorkoutSet)
    has_a_set = select(sets.id).where(col(sets.workout_id) == Workout.id).correlate(Workout).exists()
    return or_(col(Workout.readiness).is_not(None), has_a_set)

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


def get_coached_trainee(
    trainee_id: int = Path(ge=1, le=MAX_ID),
    coach: User = Depends(get_current_user),
    session: Session = Depends(get_session),
) -> User:
    """The trainee in the address, if this coach has an accepted link with them that is still open.

    Every /trainees/{trainee_id} endpoint depends on this. It asks the database on every request,
    so access stops the moment either side disconnects."""
    trainee = session.exec(
        select(User)
        .join(CoachLink, col(CoachLink.trainee_id) == User.id)
        .where(
            CoachLink.coach_id == coach.id,
            CoachLink.trainee_id == trainee_id,
            col(CoachLink.accepted_at).is_not(None),
            col(CoachLink.ended_at).is_(None),
        )
    ).first()
    if trainee is None:
        raise HTTPException(status_code=404, detail="Trainee not found")
    return trainee


# Makes the first code, and replaces it if it got into the wrong hands.
# Existing trainees stay: their links point to the coach, not to the code
@router.post("/coach-code", response_model=UserPublic)
def replace_coach_code(
    coach: User = Depends(require_role("coach")),
    session: Session = Depends(get_session),
):
    refuse_demo(coach)
    # secrets, not random: the next code can't be predicted from earlier ones
    coach.coach_code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))
    session.add(coach)
    session.commit()
    session.refresh(coach)
    return coach


@router.get("/coaches/{code}", response_model=CoachPublic)
def read_coach(
    code: str = Path(max_length=20, pattern=NO_NUL),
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
    refuse_demo(trainee)
    coach = find_coach(session, request.code)
    check_daily_limit(session, CoachLink, CoachLink.trainee_id == trainee.id, limit=LINK_REQUESTS_PER_DAY)
    now = datetime.now(timezone.utc)
    # The coach still sees nothing before accepting: get_coached_trainee checks that on every request
    link = CoachLink(
        coach_id=coach.id, trainee_id=trainee.id, created_at=now, goals_shared_at=now if request.share_goals else None
    )
    session.add(link)
    try:
        session.commit()
    except IntegrityError:
        # The index on open links refused it, so this is right even for two requests at the same moment
        session.rollback()
        raise HTTPException(status_code=409, detail="You already have a coach or a waiting request")
    return CoachLinkPublic(
        id=link.id, trainee_id=trainee.id, email=coach.email, created_at=link.created_at, accepted_at=None
    )


@router.get("/coach-links", response_model=list[CoachLinkPublic])
def list_links(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    if user.role == "coach":
        my_side, other_side = CoachLink.coach_id, CoachLink.trainee_id
    else:
        my_side, other_side = CoachLink.trainee_id, CoachLink.coach_id

    def of_last_workout(column):
        """One column of the trainee's newest workout, or null while the request is waiting."""
        return (
            select(column)
            .where(Workout.user_id == CoachLink.trainee_id, col(CoachLink.accepted_at).is_not(None), counts_as_training())
            .order_by(col(Workout.started_at).desc())
            .limit(1)
            .correlate(CoachLink)
            .scalar_subquery()
        )

    # Three queries in all, however many trainees there are: the links, everyone's recent workouts, their open injuries
    links = session.exec(
        select(
            CoachLink.id,
            CoachLink.trainee_id,
            User.email,
            CoachLink.created_at,
            CoachLink.accepted_at,
            CoachLink.goals_shared_at,
            of_last_workout(Workout.started_at).label("last_workout_at"),
        )
        .join(User, col(User.id) == other_side)
        .where(my_side == user.id, col(CoachLink.ended_at).is_(None))
        .order_by(col(CoachLink.id))
    ).all()
    accepted = [link.trainee_id for link in links if link.accepted_at is not None]
    week_ago = datetime.now(timezone.utc) - timedelta(days=7)
    recent = defaultdict(list)
    for trainee_id, started_at in session.exec(
        select(Workout.user_id, Workout.started_at)
        .where(col(Workout.user_id).in_(accepted), Workout.started_at >= week_ago, counts_as_training())
        .order_by(col(Workout.started_at))
    ):
        recent[trainee_id].append(started_at)
    hurting = defaultdict(list)
    for trainee_id, area in session.exec(
        select(Injury.user_id, Injury.area)
        .where(col(Injury.user_id).in_(accepted), col(Injury.resolved_at).is_(None))
        .order_by(col(Injury.started_at), col(Injury.id))
    ):
        hurting[trainee_id].append(area)
    return [
        CoachLinkPublic(**link._mapping, recent_workouts=recent[link.trainee_id], injuries=hurting[link.trainee_id])
        for link in links
    ]


@router.post("/coach-links/{link_id}/accept", status_code=204)
def accept_link(
    link_id: int = Path(ge=1, le=MAX_ID),
    coach: User = Depends(require_role("coach")),
    session: Session = Depends(get_session),
):
    link = get_open_link(session, coach, link_id)
    # Accepting twice keeps the first time
    if link.accepted_at is None:
        link.accepted_at = datetime.now(timezone.utc)
        session.add(link)
        session.commit()


@router.put("/coach-links/{link_id}/sharing", status_code=204)
def set_sharing(
    data: SharingIn,
    link_id: int = Path(ge=1, le=MAX_ID),
    trainee: User = Depends(require_role("trainee")),
    session: Session = Depends(get_session),
):
    """Only the trainee decides, and only for a coach who already accepted."""
    link = get_open_link(session, trainee, link_id)
    if link.accepted_at is None:
        raise HTTPException(status_code=404, detail="Link not found")
    if not data.share_goals:
        link.goals_shared_at = None
    elif link.goals_shared_at is None:
        link.goals_shared_at = datetime.now(timezone.utc)
    session.add(link)
    session.commit()


# Declining, canceling a request and disconnecting are the same thing: the link is over.
# The row stays as history
@router.delete("/coach-links/{link_id}", status_code=204)
def end_link(
    link_id: int = Path(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    # The demo keeps its coach, or the other side would be empty
    refuse_demo(user)
    link = get_open_link(session, user, link_id)
    link.ended_at = datetime.now(timezone.utc)
    session.add(link)
    session.commit()


def workout_detail(session: Session, user_id: int, workout_id: int):
    """One workout's sets, in the order they were done, and what was swapped. Only for the user the workout belongs to.

    Someone else's workout answers like one that doesn't exist, so ids can't be probed."""
    workout = session.get(Workout, workout_id)
    if workout is None or workout.user_id != user_id:
        raise HTTPException(status_code=404, detail="Workout not found")
    sets = session.exec(
        select(WorkoutSet).where(WorkoutSet.workout_id == workout.id).order_by(col(WorkoutSet.id))
    ).all()
    swaps = session.exec(
        select(WorkoutSwap.exercise_id, ProgramExercise.exercise_id.label("instead_of"))
        .join(ProgramExercise, col(ProgramExercise.position) == WorkoutSwap.position)
        .where(WorkoutSwap.workout_id == workout.id, ProgramExercise.day_id == workout.program_day_id)
        .order_by(col(WorkoutSwap.position))
    ).all()
    return {"sets": sets, "swaps": swaps}


def workout_summaries(session: Session, user_id: int, since: datetime, until: datetime | None = None):
    """A user's workouts from `since`, newest first, each with its number of sets and total volume.

    The coach's screen and the trainee's history both use it, so the two always show the same numbers."""
    # A warm-up isn't part of what was lifted, so it is in neither number
    warmup = col(WorkoutSet.warmup).is_(True)
    workouts = (
        select(
            Workout.id,
            Workout.started_at,
            Workout.ended_at,
            Workout.readiness,
            # count skips the empty value that a warm-up gives
            func.count(case((warmup, None), else_=WorkoutSet.id)).label("set_count"),
            func.coalesce(func.sum(case((warmup, 0), else_=WorkoutSet.weight_kg * WorkoutSet.reps)), 0).label("volume_kg"),
        )
        # outer: a workout with only a readiness mark shows too, with zeros
        .join(WorkoutSet, col(WorkoutSet.workout_id) == Workout.id, isouter=True)
        .where(Workout.user_id == user_id, Workout.started_at >= since.astimezone(timezone.utc), counts_as_training())
        .group_by(Workout.id)
        .order_by(col(Workout.started_at).desc())
    )
    if until is not None:
        workouts = workouts.where(Workout.started_at < until.astimezone(timezone.utc))
    return session.exec(workouts).all()


# Only reads. The trainee's own list also ends a forgotten workout, and a coach looking must not change anything
@router.get("/trainees/{trainee_id}/workouts", response_model=list[WorkoutSummary])
def list_trainee_workouts(
    since: QueryTime,
    # Where the list stops: the coach's day screen asks for one day, not for everything after it
    until: QueryTime | None = None,
    trainee: User = Depends(get_coached_trainee),
    session: Session = Depends(get_session),
):
    return workout_summaries(session, trainee.id, since, until)


@router.get("/trainees/{trainee_id}/workouts/{workout_id}", response_model=WorkoutDetail)
def read_trainee_workout(
    workout_id: int = Path(ge=1, le=MAX_ID),
    trainee: User = Depends(get_coached_trainee),
    session: Session = Depends(get_session),
):
    return workout_detail(session, trainee.id, workout_id)
