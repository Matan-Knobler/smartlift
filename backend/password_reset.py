"""Choosing a new password by email, for someone who forgot theirs."""

import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from sqlmodel import Session, col, delete, select, update

import mailer
from database import get_session
from limits import check_reset_emails, reset_emails_left
from models import PasswordReset, User
from schemas import PasswordResetConfirm, PasswordResetRequest
from security import hash_password

router = APIRouter()

# Long enough to find the email, short enough that an old one in the mailbox is worth nothing
LINK_LIFETIME = timedelta(minutes=30)
# The limits count the last day, so older rows have no use
KEEP_FOR = timedelta(days=1)


def hash_token(token: str) -> str:
    """The database keeps only this, so someone who reads it can't open anyone's link. A fast hash is enough here:
    unlike a password, the token is 32 random bytes and can't be guessed."""
    return hashlib.sha256(token.encode()).hexdigest()


def close_reset_links(session: Session, user_id: int) -> None:
    """From now on none of the user's links works. The caller commits. The rows stay, because the limits count them."""
    session.exec(
        update(PasswordReset)
        .where(col(PasswordReset.user_id) == user_id, col(PasswordReset.used_at).is_(None))
        .values(used_at=datetime.now(timezone.utc))
    )


def send_link(session: Session, email: str, language: str) -> None:
    """Runs after the answer was sent, so how long it takes can't tell a stranger whether the email has an account."""
    now = datetime.now(timezone.utc)
    user = session.exec(select(User).where(User.email == email)).first()
    if user is None or not reset_emails_left(session, user.id):
        return
    # Read before the commit, which empties the object
    address = user.email
    token = secrets.token_urlsafe(32)
    session.exec(delete(PasswordReset).where(col(PasswordReset.created_at) < now - KEEP_FOR))
    session.add(PasswordReset(user_id=user.id, token_hash=hash_token(token), created_at=now))
    session.commit()
    # Gives the database connection back, so it isn't held while waiting for Google
    session.close()
    mailer.send_reset_link(address, token, language)


@router.post(
    "/password-reset",
    status_code=202,
    responses={429: {"description": "Too many reset emails today"}, 501: {"description": "Email isn't set up"}},
)
def ask_for_link(
    body: PasswordResetRequest,
    background: BackgroundTasks,
    session: Session = Depends(get_session),
):
    """The same answer whether the email has an account or not."""
    # Said openly, so nobody waits for an email that will never come
    if not mailer.is_on():
        raise HTTPException(status_code=501, detail="Email isn't set up")
    check_reset_emails(session)
    background.add_task(send_link, session, body.email, body.language)
    return {"detail": "If the email has an account, a link is on its way"}


@router.post(
    "/password-reset/confirm",
    status_code=204,
    responses={400: {"description": "The link is wrong, old or already used"}},
)
def choose_new_password(body: PasswordResetConfirm, session: Session = Depends(get_session)):
    now = datetime.now(timezone.utc)
    still_open = (
        col(PasswordReset.token_hash) == hash_token(body.token),
        col(PasswordReset.used_at).is_(None),
        col(PasswordReset.created_at) >= now - LINK_LIFETIME,
    )
    link = session.exec(select(PasswordReset).where(*still_open)).first()
    if link is None:
        raise HTTPException(status_code=400, detail="This link no longer works")
    user_id = link.user_id
    hashed = hash_password(body.new_password)
    # Asked again while marking it, so of two requests with the same link only one gets through
    if session.exec(update(PasswordReset).where(*still_open).values(used_at=now)).rowcount == 0:
        raise HTTPException(status_code=400, detail="This link no longer works")
    # Every device is logged out: whoever got in with the old password must not stay inside
    session.exec(
        update(User)
        .where(col(User.id) == user_id)
        .values(hashed_password=hashed, token_version=User.token_version + 1)
    )
    close_reset_links(session, user_id)
    session.commit()
