"""Accounts and sessions: signing up, logging in and out, and who is logged in now."""

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, select, update

from audit_log import log_blocked_login, log_failed_login
from auth import COOKIE_OPTIONS, set_login_cookie, user_from_token
from database import get_session
from routers.sign_up_code import code_needed, use_code
from known_device import remember_device
from limits import check_sign_ups
from login_limiter import LoginLimiter
from models import User
from schemas import (
    LoginRequest,
    UserCreate,
    UserPublic,
)
from security import (
    DUMMY_HASH,
    hash_password,
    verify_password,
    needs_upgrade,
)

router = APIRouter()


# response_model filters the reply to UserPublic's fields, so the hash can never leak
@router.post(
    "/users",
    status_code=201,
    response_model=UserPublic,
    responses={
        400: {"description": "The emailed code is wrong or no longer works"},
        409: {"description": "Email already registered"},
        429: {"description": "Too many new accounts right now"},
    },
)
def create_user(new_user: UserCreate, session: Session = Depends(get_session)):
    if code_needed():
        # Before the email is looked up: "taken" is said only to someone who can read that mailbox.
        # The sign-up limit was already counted when the code was asked for
        use_code(session, new_user.email, new_user.request_id, new_user.code)
    else:
        # First, so after the limit a taken email gets the same answer as a free one
        check_sign_ups(session)
    # Checked here for a clear 409. The unique column still guards against two sign-ups at once
    existing = session.exec(select(User).where(User.email == new_user.email)).first()
    if existing is not None:
        raise HTTPException(status_code=409, detail="Email already registered")
    user = User(
        email=new_user.email,
        created_at=datetime.now(timezone.utc),
        hashed_password=hash_password(new_user.password),
        role=new_user.role,
    )
    session.add(user)
    try:
        session.commit()
    except IntegrityError:
        # Two sign-ups with this email at the same moment: the other one was saved first
        session.rollback()
        raise HTTPException(status_code=409, detail="Email already registered")
    session.refresh(user)
    return user


# Counts failed logins in this process's memory. Its limits are explained in login_limiter.py
login_limiter = LoginLimiter()

# Used when the connection has no address, e.g. in some test clients
UNKNOWN_IP = "unknown"


@router.post(
    "/login",
    response_model=UserPublic,
    responses={
        401: {"description": "Wrong email or password"},
        429: {"description": "Too many failed logins, try again later"},
    },
)
def login(
    credentials: LoginRequest,
    request: Request,
    response: Response,
    known_device: str | None = Cookie(default=None),
    session: Session = Depends(get_session),
):
    # The address that connected to us. On Render it is the proxy's, the same for everyone;
    # see login_limiter.py. X-Forwarded-For isn't read here: any client can fake it
    ip = request.client.host if request.client is not None else UNKNOWN_IP
    # Checked before the database and before the slow password check: a blocked guess costs
    # almost nothing, and the answer is the same whether the email has an account or not
    wait_seconds = login_limiter.start_attempt(credentials.email, ip)
    if wait_seconds > 0:
        log_blocked_login(credentials.email, ip, wait_seconds)
        raise HTTPException(
            status_code=429,
            detail="Too many failed logins, try again later",
            headers={"Retry-After": str(wait_seconds)},
        )
    user = session.exec(select(User).where(User.email == credentials.email)).first()
    # The password is always checked, against a dummy hash when the email has no account,
    # so both cases take the same time and the timing can't tell who has an account
    hashed = user.hashed_password if user is not None else DUMMY_HASH
    password_ok = verify_password(credentials.password, hashed)
    # The same answer for an unknown email and a wrong password,
    # so nobody can use this endpoint to find out who has an account
    if user is None or not password_ok:
        log_failed_login(credentials.email, ip)
        raise HTTPException(status_code=401, detail="Wrong email or password")
    login_limiter.login_succeeded(credentials.email, ip)
    if needs_upgrade(user.hashed_password):
        # Only if the hash is still the one just checked: a password changed meanwhile must not be undone
        session.exec(
            update(User)
            .where(col(User.id) == user.id, col(User.hashed_password) == hashed)
            .values(hashed_password=hash_password(credentials.password))
        )
        session.commit()
    set_login_cookie(response, user)
    remember_device(response, known_device, user.email)
    return user


# Logging out ends the session on every device, not only this one: a token doesn't know which
# device it is on, so the only way to kill this one is to kill all of them. Works without a
# valid cookie too, so the button never fails: there is just nothing to end
@router.post("/logout", status_code=204)
def logout(
    response: Response,
    access_token: str | None = Cookie(default=None),
    session: Session = Depends(get_session),
):
    user = user_from_token(session, access_token)
    # Only a still-valid token can end the sessions. An old, already dead token can't,
    # so someone holding one can't keep logging the owner out
    if user is not None:
        user.token_version += 1
        session.add(user)
        session.commit()
    response.delete_cookie(**COOKIE_OPTIONS)


# Longer than any workout
LOGIN_LEFT_ON_OPEN = timedelta(hours=12)


# The site asks this once, when it opens. A login that is about to end counts as ended here, so the password
# is asked for now and not in the middle of a workout, where the set being saved would be lost
@router.get(
    "/me",
    response_model=UserPublic,
    responses={401: {"description": "Not logged in"}},
)
def read_me(
    response: Response,
    access_token: str | None = Cookie(default=None),
    known_device: str | None = Cookie(default=None),
    session: Session = Depends(get_session),
):
    user = user_from_token(session, access_token, valid_for=LOGIN_LEFT_ON_OPEN)
    if user is None:
        raise HTTPException(status_code=401, detail="Not logged in")
    # For those who logged in before this cookie existed
    remember_device(response, known_device, user.email)
    return user
