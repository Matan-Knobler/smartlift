from datetime import datetime, timedelta, timezone
from threading import BoundedSemaphore

import jwt
from pwdlib import PasswordHash

from config import SECRET_KEY

# Argon2id with the settings the library currently recommends
password_hash = PasswordHash.recommended()

ALGORITHM = "HS256"
# A week, so users rarely log in again. Refresh tokens should replace this before real use
TOKEN_LIFETIME = timedelta(days=7)

# Each check fills 64 MB on purpose, which is what makes guessing expensive. The free server has 512 MB,
# and eight logins at once went over it. So at most two run together and the rest wait their turn
password_slots = BoundedSemaphore(2)

def hash_password(password: str) -> str:
    """Turn a password into a one-way hash with a random salt, safe to store."""
    with password_slots:
        return password_hash.hash(password)

def verify_password(password: str, hashed_password: str) -> bool:
    """Hash the typed password with the stored salt and compare. The hash is never reversed."""
    with password_slots:
        return password_hash.verify(password, hashed_password)

# A real hash of a password nobody uses, made once when the server starts, with the same settings
# as every user's hash. Login checks against it when the email has no account, so an unknown email
# takes as long as a wrong password. Otherwise the fast answer would reveal who has an account
DUMMY_HASH = password_hash.hash("not-a-real-password")

def create_access_token(user_id: int, token_version: int) -> str:
    """A signed token that says who the user is. Anyone can read it, but nobody can change it."""
    expires_at = datetime.now(timezone.utc) + TOKEN_LIFETIME
    # sub (who) and exp (until when) are standard JWT fields, and the library checks exp on its own.
    # tv is ours: the user's token version when the token was made. Logging out raises the
    # version, and from then on every older token is refused
    payload = {"sub": str(user_id), "exp": expires_at, "tv": token_version}
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)

def read_token(token: str) -> tuple[int, int] | None:
    """The user id and token version inside a token, or None if the token is forged, changed,
    expired, broken or from before token versions existed."""
    try:
        # Only our own algorithm is accepted, so a token claiming "no signature" is refused
        payload = jwt.decode(
            token,
            SECRET_KEY,
            algorithms=[ALGORITHM],
            options={"require": ["sub", "exp", "tv"]},
        )
        return int(payload["sub"]), int(payload["tv"])
    # ValueError/TypeError: signed by us, so it can't really happen, but a bad sub or tv
    # must be a refused token, not a server error
    except (jwt.InvalidTokenError, ValueError, TypeError):
        return None