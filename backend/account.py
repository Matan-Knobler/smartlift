"""Deleting an account, with everything that belongs to it."""

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, delete, or_, select

from auth import COOKIE_OPTIONS, get_current_user
from database import get_session
from login_limiter import LoginLimiter
from models import (
    BodyWeight,
    CoachLink,
    CoachNote,
    ExerciseFeel,
    Injury,
    Profile,
    Program,
    ProgramDay,
    ProgramExercise,
    StrengthGoal,
    User,
    WeightGoal,
    Workout,
    WorkoutSet,
)
from schemas import AccountDelete
from security import verify_password

router = APIRouter()

# Wrong passwords here are counted like on login, so an open session can't be used to guess forever
delete_limiter = LoginLimiter()


def delete_user_data(session: Session, user_id: int) -> None:
    """Delete every row that belongs to the user, and then the user. The caller commits.

    Rows that point at other rows go first, or the database refuses the delete.
    A coach's notes and plans are deleted from their trainees too."""
    programs = select(Program.id).where(or_(Program.trainee_id == user_id, Program.coach_id == user_id))
    days = select(ProgramDay.id).where(col(ProgramDay.program_id).in_(programs))
    workouts = select(Workout.id).where(Workout.user_id == user_id)
    statements = [
        delete(CoachNote).where(or_(CoachNote.trainee_id == user_id, CoachNote.coach_id == user_id)),
        delete(ProgramExercise).where(col(ProgramExercise.day_id).in_(days)),
        delete(ProgramDay).where(col(ProgramDay.program_id).in_(programs)),
        delete(Program).where(or_(Program.trainee_id == user_id, Program.coach_id == user_id)),
        delete(ExerciseFeel).where(col(ExerciseFeel.workout_id).in_(workouts)),
        delete(WorkoutSet).where(WorkoutSet.user_id == user_id),
        delete(Workout).where(Workout.user_id == user_id),
        delete(Injury).where(Injury.user_id == user_id),
        delete(Profile).where(Profile.user_id == user_id),
        delete(BodyWeight).where(BodyWeight.user_id == user_id),
        delete(WeightGoal).where(WeightGoal.user_id == user_id),
        delete(StrengthGoal).where(StrengthGoal.user_id == user_id),
        delete(CoachLink).where(or_(CoachLink.trainee_id == user_id, CoachLink.coach_id == user_id)),
        delete(User).where(User.id == user_id),
    ]
    for statement in statements:
        session.exec(statement)


@router.post(
    "/me/delete",
    status_code=204,
    responses={403: {"description": "Wrong password"}, 429: {"description": "Too many wrong passwords"}},
)
def delete_account(
    body: AccountDelete,
    request: Request,
    response: Response,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    ip = request.client.host if request.client is not None else "unknown"
    wait_seconds = delete_limiter.start_attempt(user.email, ip)
    if wait_seconds > 0:
        raise HTTPException(
            status_code=429,
            detail="Too many wrong passwords, try again later",
            headers={"Retry-After": str(wait_seconds)},
        )
    # 403 and not 401: the user is logged in, only the password is wrong
    if not verify_password(body.password, user.hashed_password):
        raise HTTPException(status_code=403, detail="Wrong password")
    delete_limiter.login_succeeded(user.email, ip)
    try:
        delete_user_data(session, user.id)
        session.commit()
    except IntegrityError:
        # Something was saved for this user while deleting. Nothing was deleted, so they can try again
        session.rollback()
        raise HTTPException(status_code=409, detail="Could not delete the account, try again")
    response.delete_cookie(**COOKIE_OPTIONS)
