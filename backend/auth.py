"""Who is asking: turns the login cookie into a user. Every router imports this, and it imports none of them."""

from fastapi import Cookie, Depends, HTTPException
from sqlmodel import Session

from config import COOKIE_SECURE
from database import get_session
from models import User
from security import read_token

# The login token travels in this cookie, which the browser sends by itself on every request
COOKIE_NAME = "access_token"

# Setting and deleting the cookie must use the same options, or the browser keeps the old cookie.
# httponly: page scripts can't read it, so injected code can't steal the token.
# samesite=lax: other sites can't make the browser send it along with their requests
COOKIE_OPTIONS = {"key": COOKIE_NAME, "httponly": True, "secure": COOKIE_SECURE, "samesite": "lax"}


def user_from_token(session: Session, token: str | None) -> User | None:
    """The user a login cookie belongs to, or None if there is no cookie or it is no longer valid."""
    if token is None:
        return None
    contents = read_token(token)
    if contents is None:
        return None
    user_id, token_version = contents
    # The token can outlive the account, so the user must still exist
    user = session.get(User, user_id)
    if user is None:
        return None
    # The user logged out after this token was made, so it is dead even though it hasn't expired
    if token_version != user.token_version:
        return None
    return user


def get_current_user(
    access_token: str | None = Cookie(default=None),
    session: Session = Depends(get_session),
) -> User:
    """The logged-in user. Any endpoint that depends on this refuses requests without a valid cookie."""
    user = user_from_token(session, access_token)
    if user is None:
        raise HTTPException(status_code=401, detail="Not logged in")
    return user
