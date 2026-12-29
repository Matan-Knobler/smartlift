"""The weight a user is aiming for: their body weight, and what they want to lift in an exercise."""

from fastapi import APIRouter, Depends, HTTPException, Path
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, func, select

from auth import get_current_user
from database import MAX_ID, get_session
from routers.coaching import get_coached_trainee
from models import CoachLink, Exercise, StrengthGoal, User, WeightGoal, WorkoutSet, Workout
from routers.profiles import latest_weighing
from schemas import GoalsPublic, StrengthGoalIn, StrengthGoalPublic, WeightGoalIn, WeightGoalPublic

router = APIRouter()


def best_lift(session: Session, user_id: int, exercise_id: int) -> float | None:
    """The heaviest set the user ever logged in this exercise, without warm-ups. None if never trained."""
    return session.exec(
        select(func.max(WorkoutSet.weight_kg))
        .join(Workout, col(WorkoutSet.workout_id) == col(Workout.id))
        .where(Workout.user_id == user_id, WorkoutSet.exercise_id == exercise_id, col(WorkoutSet.warmup).is_(False))
    ).one()


def save(session: Session) -> None:
    try:
        session.commit()
    except IntegrityError:
        # Two first saves at the same moment: the second one is refused and can be sent again
        session.rollback()
        raise HTTPException(status_code=409, detail="Could not save the goal, try again")


def goals_of(session: Session, user_id: int) -> GoalsPublic:
    weight = session.get(WeightGoal, user_id)
    strength = session.exec(
        select(StrengthGoal).where(StrengthGoal.user_id == user_id).order_by(col(StrengthGoal.id))
    ).all()
    return GoalsPublic(
        weight=None if weight is None else WeightGoalPublic(**weight.model_dump()),
        strength=[StrengthGoalPublic(**goal.model_dump()) for goal in strength],
    )


@router.get("/goals", response_model=GoalsPublic)
def read_goals(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    return goals_of(session, user.id)


@router.get("/trainees/{trainee_id}/goals", response_model=GoalsPublic)
def read_trainee_goals(
    trainee: User = Depends(get_coached_trainee),
    coach: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """The coach's view of a trainee's goals. Only while the trainee shares them, and only for this coach."""
    shared = session.exec(
        select(CoachLink.goals_shared_at).where(
            CoachLink.coach_id == coach.id, CoachLink.trainee_id == trainee.id, col(CoachLink.ended_at).is_(None)
        )
    ).first()
    if shared is None:
        raise HTTPException(status_code=403, detail="The trainee does not share their goals")
    return goals_of(session, trainee.id)


@router.put("/goals/weight", response_model=WeightGoalPublic)
def save_weight_goal(
    data: WeightGoalIn,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    goal = session.get(WeightGoal, user.id)
    latest = latest_weighing(session, user.id)
    now_kg = None if latest is None else latest.weight_kg
    if goal is None:
        goal = WeightGoal(user_id=user.id, target_kg=data.target_kg, start_kg=now_kg)
    elif goal.target_kg != data.target_kg:
        goal.target_kg = data.target_kg
        # A new target is a new goal, so an old achievement does not carry over
        goal.achieved_at = None
        # The start stays while the user keeps going the same way. When the new target is on the other side of
        # today's weight, or is today's weight, the old start would say losing for a goal of gaining
        if now_kg is not None and (goal.start_kg is None or (goal.start_kg - data.target_kg) * (now_kg - data.target_kg) <= 0):
            goal.start_kg = now_kg
    session.add(goal)
    save(session)
    return goal


@router.delete("/goals/weight", status_code=204)
def delete_weight_goal(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    goal = session.get(WeightGoal, user.id)
    if goal is not None:
        session.delete(goal)
        session.commit()


def find_strength_goal(session: Session, user_id: int, exercise_id: int) -> StrengthGoal | None:
    return session.exec(
        select(StrengthGoal).where(StrengthGoal.user_id == user_id, StrengthGoal.exercise_id == exercise_id)
    ).first()


@router.put("/goals/strength/{exercise_id}", response_model=StrengthGoalPublic)
def save_strength_goal(
    data: StrengthGoalIn,
    exercise_id: int = Path(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    if session.get(Exercise, exercise_id) is None:
        raise HTTPException(status_code=404, detail="Exercise not found")
    best = best_lift(session, user.id, exercise_id)
    if best is not None and data.target_kg <= best:
        raise HTTPException(status_code=422, detail="You already lifted this weight")
    goal = find_strength_goal(session, user.id, exercise_id)
    if goal is None:
        goal = StrengthGoal(user_id=user.id, exercise_id=exercise_id, target_kg=data.target_kg, start_kg=best)
    goal.target_kg = data.target_kg
    # A new target is a new goal, so an old achievement does not carry over
    goal.achieved_at = None
    session.add(goal)
    save(session)
    return goal


@router.delete("/goals/strength/{exercise_id}", status_code=204)
def delete_strength_goal(
    exercise_id: int = Path(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    goal = find_strength_goal(session, user.id, exercise_id)
    if goal is not None:
        session.delete(goal)
        session.commit()
