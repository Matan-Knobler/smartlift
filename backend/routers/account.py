"""Changing the password, and deleting an account with everything that belongs to it."""

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, delete, or_, select, update

from auth import COOKIE_OPTIONS, get_current_user, set_login_cookie
from database import get_session
from known_device import DEVICE_COOKIE
from login_limiter import LoginLimiter
from models import (
    BodyWeight,
    CalorieAnswer,
    CoachLink,
    CoachNote,
    ExerciseFeel,
    ExerciseSwap,
    FoodEntry,
    Injury,
    PasswordReset,
    Profile,
    Program,
    ProgramDay,
    ProgramExercise,
    SetAnalysis,
    SignUpCode,
    StrengthGoal,
    User,
    UserFood,
    WeightGoal,
    Workout,
    WorkoutSet,
    WorkoutSwap,
)
from routers.password_reset import close_reset_codes, hash_secret
from schemas import AccountDelete, PasswordChange
from security import hash_password, verify_password

router = APIRouter()

# Wrong passwords here are counted like on login, so an open session can't be used to guess forever
password_limiter = LoginLimiter()

WRONG_PASSWORD = {403: {"description": "Wrong password"}, 429: {"description": "Too many wrong passwords"}}


def confirm_password(user: User, password: str, request: Request) -> None:
    """Refuses unless this is the user's password. For actions that an open phone alone must not be enough for."""
    ip = request.client.host if request.client is not None else "unknown"
    wait_seconds = password_limiter.start_attempt(user.email, ip)
    if wait_seconds > 0:
        raise HTTPException(
            status_code=429,
            detail="Too many wrong passwords, try again later",
            headers={"Retry-After": str(wait_seconds)},
        )
    # 403 and not 401: the user is logged in, only the password is wrong
    if not verify_password(password, user.hashed_password):
        raise HTTPException(status_code=403, detail="Wrong password")
    password_limiter.login_succeeded(user.email, ip)


@router.post("/me/password", status_code=204, responses=WRONG_PASSWORD)
def change_password(
    body: PasswordChange,
    request: Request,
    response: Response,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    confirm_password(user, body.current_password, request)
    user.hashed_password = hash_password(body.new_password)
    # Every other device is logged out: someone who knew the old password must not stay inside
    user.token_version += 1
    close_reset_codes(session, user.id)
    session.add(user)
    session.commit()
    set_login_cookie(response, user)


def delete_user_data(session: Session, user_id: int) -> None:
    """Delete every row that belongs to the user, and then the user. The caller commits.

    Rows that point at other rows go first, or the database refuses the delete.
    A coach's notes and plans are deleted from their trainees too."""
    programs = select(Program.id).where(or_(Program.trainee_id == user_id, Program.coach_id == user_id))
    days = select(ProgramDay.id).where(col(ProgramDay.program_id).in_(programs))
    workouts = select(Workout.id).where(Workout.user_id == user_id)
    # The trainee's own, and those that followed a plan this user wrote: without the plan, a place in it means nothing
    swapped_in = select(Workout.id).where(or_(Workout.user_id == user_id, col(Workout.program_day_id).in_(days)))
    statements = [
        # Before the next line, which empties program_day_id
        delete(WorkoutSwap).where(col(WorkoutSwap.workout_id).in_(swapped_in)),
        # A plan the coach wrote goes away with the coach, but the trainee's workouts stay
        update(Workout).where(col(Workout.program_day_id).in_(days)).values(program_day_id=None),
        delete(CoachNote).where(or_(CoachNote.trainee_id == user_id, CoachNote.coach_id == user_id)),
        delete(ProgramExercise).where(col(ProgramExercise.day_id).in_(days)),
        delete(ProgramDay).where(col(ProgramDay.program_id).in_(programs)),
        delete(Program).where(or_(Program.trainee_id == user_id, Program.coach_id == user_id)),
        delete(ExerciseFeel).where(col(ExerciseFeel.workout_id).in_(workouts)),
        delete(SetAnalysis).where(col(SetAnalysis.set_id).in_(select(WorkoutSet.id).where(WorkoutSet.user_id == user_id))),
        delete(WorkoutSet).where(WorkoutSet.user_id == user_id),
        delete(Workout).where(Workout.user_id == user_id),
        delete(ExerciseSwap).where(ExerciseSwap.user_id == user_id),
        delete(Injury).where(Injury.user_id == user_id),
        # The entries point at the products, so they go first
        delete(FoodEntry).where(FoodEntry.user_id == user_id),
        delete(UserFood).where(UserFood.user_id == user_id),
        delete(Profile).where(Profile.user_id == user_id),
        delete(BodyWeight).where(BodyWeight.user_id == user_id),
        delete(WeightGoal).where(WeightGoal.user_id == user_id),
        delete(CalorieAnswer).where(CalorieAnswer.user_id == user_id),
        delete(StrengthGoal).where(StrengthGoal.user_id == user_id),
        delete(CoachLink).where(or_(CoachLink.trainee_id == user_id, CoachLink.coach_id == user_id)),
        delete(PasswordReset).where(PasswordReset.user_id == user_id),
        delete(User).where(User.id == user_id),
    ]
    for statement in statements:
        session.exec(statement)


@router.post("/me/delete", status_code=204, responses=WRONG_PASSWORD)
def delete_account(
    body: AccountDelete,
    request: Request,
    response: Response,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    confirm_password(user, body.password, request)
    try:
        # Sign-up codes know the address only by its hash
        session.exec(delete(SignUpCode).where(SignUpCode.email_hash == hash_secret(user.email)))
        delete_user_data(session, user.id)
        session.commit()
    except IntegrityError:
        # Something was saved for this user while deleting. Nothing was deleted, so they can try again
        session.rollback()
        raise HTTPException(status_code=409, detail="Could not delete the account, try again")
    response.delete_cookie(**COOKIE_OPTIONS)
    response.delete_cookie(**DEVICE_COOKIE)
