"""Opening an account with an emailed code, so sign-up can't be used to ask who has an account.

Every email gets the same answer here. A free address is sent a code, and a taken one is sent a letter saying
so, which only its owner can read. Like a password reset, the code works only with the request_id of the
browser that asked for it (password_reset.py)."""

import secrets
from datetime import datetime, timedelta, timezone
from threading import Lock

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from sqlmodel import Session, col, delete, select, update

import mailer
from config import SIGNUP_EMAIL_CODE
from database import get_session
from limits import SIGNUP_CODES_PER_DAY, SIGNUP_CODES_PER_EMAIL, check_daily_limit, check_sign_ups, count_since
from models import SignUpCode, User
from routers.password_reset import ATTEMPTS, CODE_LIFETIME, KEEP_FOR, hash_secret
from schemas import SignUpCodeAsked, SignUpCodeRequest

router = APIRouter()

# Counting and writing down in one step, so many requests at once can't all get past the limits
counting = Lock()


def code_needed() -> bool:
    return SIGNUP_EMAIL_CODE and mailer.is_on()


def send_letter(session: Session, email: str, code: str, language: str) -> None:
    """Runs after the answer was sent, so how long it takes can't tell whether the email has an account."""
    taken = session.exec(select(User.id).where(User.email == email)).first() is not None
    # Gives the database connection back, so it isn't held while waiting for Google
    session.close()
    if taken:
        mailer.send_already_registered(email, language)
    else:
        mailer.send_signup_code(email, code, language)


@router.post(
    "/signup-code",
    status_code=202,
    response_model=SignUpCodeAsked,
    responses={429: {"description": "Too many new accounts right now"}, 501: {"description": "No code is needed"}},
)
def ask_for_code(body: SignUpCodeRequest, background: BackgroundTasks, session: Session = Depends(get_session)):
    """The same answer whether the email has an account or not. 501: sign up without a code."""
    if not code_needed():
        raise HTTPException(status_code=501, detail="No code is needed")
    check_sign_ups(session)
    request_id = secrets.token_urlsafe(32)
    code = f"{secrets.randbelow(10**8):08}"
    now = datetime.now(timezone.utc)
    email_hash = hash_secret(body.email)
    with counting:
        check_daily_limit(session, SignUpCode, limit=SIGNUP_CODES_PER_DAY)
        sent = count_since(session, SignUpCode, SignUpCode.created_at, timedelta(days=1), SignUpCode.email_hash == email_hash)
        # Over the limit of one address nothing is sent, and the answer doesn't change
        if sent >= SIGNUP_CODES_PER_EMAIL:
            return {"request_id": request_id}
        session.exec(delete(SignUpCode).where(col(SignUpCode.created_at) < now - KEEP_FOR))
        session.add(SignUpCode(
            email_hash=email_hash, request_hash=hash_secret(request_id),
            code_hash=hash_secret(request_id, body.email, code), created_at=now,
        ))
        session.commit()
    background.add_task(send_letter, session, body.email, code, body.language)
    return {"request_id": request_id}


def use_code(session: Session, email: str, request_id: str | None, code: str | None) -> None:
    """Spends the code that was emailed to this address, or refuses with 400."""
    # One answer for everything that can be wrong
    refused = HTTPException(status_code=400, detail="This code is wrong or no longer works")
    if request_id is None or code is None:
        raise refused
    now = datetime.now(timezone.utc)
    still_open = (
        col(SignUpCode.request_hash) == hash_secret(request_id),
        col(SignUpCode.used_at).is_(None),
        col(SignUpCode.created_at) >= now - CODE_LIFETIME,
    )
    # Counted before the code is checked, and in one step, so many guesses at once can't get past the limit
    counted = session.exec(
        update(SignUpCode)
        .where(*still_open, col(SignUpCode.attempts) < ATTEMPTS)
        .values(attempts=SignUpCode.attempts + 1)
    ).rowcount
    session.commit()
    # The email is part of the hash, so a code for one address can't open another
    right = (*still_open, col(SignUpCode.code_hash) == hash_secret(request_id, email, code))
    if counted == 0 or session.exec(update(SignUpCode).where(*right).values(used_at=now)).rowcount == 0:
        raise refused
    session.commit()
