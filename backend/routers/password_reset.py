"""Choosing a new password with an emailed code, for someone who forgot theirs.

A code and not a link: Gmail disables links in spam, and a code can be read there and typed.
Asking gives the browser a long random request_id, and the email gives a short code. Only both together work,
so a stranger can neither guess a code from another browser nor use up its attempts."""

import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from threading import Lock

from fastapi import APIRouter, BackgroundTasks, Cookie, Depends, HTTPException
from sqlmodel import Session, col, delete, select, update

import mailer
from database import get_session
from known_device import is_known
from limits import check_reset_emails, reset_emails_left
from models import PasswordReset, User
from schemas import PasswordResetAsked, PasswordResetConfirm, PasswordResetRequest
from security import hash_password

router = APIRouter()

# Long enough to find the email, even in spam, short enough that an old one in the mailbox is worth nothing
CODE_LIFETIME = timedelta(minutes=30)
# With 8 digits and at most 50 emails a day that strangers can ask for on the whole site, guessing for a year
# has a chance of about 1 in 1,000
ATTEMPTS = 5
# The limits count the last day, so older rows have no use
KEEP_FOR = timedelta(days=1)
# One request at a time counts the emails and writes down its own. Without it, many at the same moment would
# all count before the first was written, and all be sent
counting = Lock()


def hash_secret(*parts: str) -> str:
    """The database keeps only this. A fast hash is enough, because every hashed text holds the request_id:
    32 random bytes, so someone who reads the database can't try all the codes either."""
    return hashlib.sha256(":".join(parts).encode()).hexdigest()


def close_reset_codes(session: Session, user_id: int) -> None:
    """From now on none of the user's codes works. The caller commits. The rows stay, because the limits count them."""
    session.exec(
        update(PasswordReset)
        .where(col(PasswordReset.user_id) == user_id, col(PasswordReset.used_at).is_(None))
        .values(used_at=datetime.now(timezone.utc))
    )


def send_code(session: Session, email: str, language: str, request_id: str, known: bool) -> None:
    """Runs after the answer was sent, so how long it takes can't tell a stranger whether the email has an account."""
    now = datetime.now(timezone.utc)
    user = session.exec(select(User).where(User.email == email)).first()
    if user is None:
        return
    # Read before the commit, which empties the object
    user_id, address = user.id, user.email
    # randbelow and not random: its numbers can't be predicted. 08 keeps the zeros at the start
    code = f"{secrets.randbelow(10**8):08}"
    with counting:
        if not reset_emails_left(session, user_id, known):
            return
        session.exec(delete(PasswordReset).where(col(PasswordReset.created_at) < now - KEEP_FOR))
        session.add(PasswordReset(
            user_id=user_id, request_hash=hash_secret(request_id), code_hash=hash_secret(request_id, code), created_at=now,
        ))
        session.commit()
    # Gives the database connection back, so it isn't held while waiting for Google
    session.close()
    mailer.send_reset_code(address, code, language)


@router.post(
    "/password-reset",
    status_code=202,
    response_model=PasswordResetAsked,
    responses={429: {"description": "Too many reset emails today"}, 501: {"description": "Email isn't set up"}},
)
def ask_for_code(
    body: PasswordResetRequest,
    background: BackgroundTasks,
    known_device: str | None = Cookie(default=None),
    session: Session = Depends(get_session),
):
    """The same answer whether the email has an account or not."""
    # Said openly, so nobody waits for an email that will never come
    if not mailer.is_on():
        raise HTTPException(status_code=501, detail="Email isn't set up")
    known = is_known(known_device, body.email)
    check_reset_emails(session, known)
    request_id = secrets.token_urlsafe(32)
    background.add_task(send_code, session, body.email, body.language, request_id, known)
    return {"request_id": request_id}


@router.post(
    "/password-reset/confirm",
    status_code=204,
    responses={400: {"description": "The code is wrong, old, already used or was tried too many times"}},
)
def choose_new_password(body: PasswordResetConfirm, session: Session = Depends(get_session)):
    now = datetime.now(timezone.utc)
    # One answer for everything that can be wrong. "Wrong code" alone would tell that the email has an account
    refused = HTTPException(status_code=400, detail="This code is wrong or no longer works")
    still_open = (
        col(PasswordReset.request_hash) == hash_secret(body.request_id),
        col(PasswordReset.used_at).is_(None),
        col(PasswordReset.created_at) >= now - CODE_LIFETIME,
    )
    # Counted before the code is checked, and in one step, so many guesses at once can't get past the limit
    counted = session.exec(
        update(PasswordReset)
        .where(*still_open, col(PasswordReset.attempts) < ATTEMPTS)
        .values(attempts=PasswordReset.attempts + 1)
    ).rowcount
    session.commit()
    if counted == 0:
        raise refused
    right = (*still_open, col(PasswordReset.code_hash) == hash_secret(body.request_id, body.code))
    user_id = session.exec(select(PasswordReset.user_id).where(*right)).first()
    if user_id is None:
        raise refused
    hashed = hash_password(body.new_password)
    # Asked again while marking it, so of two requests with the same code only one gets through
    if session.exec(update(PasswordReset).where(*right).values(used_at=now)).rowcount == 0:
        raise refused
    # Every device is logged out: whoever got in with the old password must not stay inside
    session.exec(
        update(User)
        .where(col(User.id) == user_id)
        .values(hashed_password=hashed, token_version=User.token_version + 1)
    )
    close_reset_codes(session, user_id)
    session.commit()
