from datetime import datetime, timedelta, timezone

import jwt
from pwdlib import PasswordHash

from config import SECRET_KEY

# Argon2id with the settings the library currently recommends
password_hash = PasswordHash.recommended()

ALGORITHM = "HS256"
# A week, so users rarely log in again. Refresh tokens should replace this before real use
TOKEN_LIFETIME = timedelta(days=7)

def hash_password(password: str) -> str:
    """Turn a password into a one-way hash with a random salt, safe to store."""
    return password_hash.hash(password)

def verify_password(password: str, hashed_password: str) -> bool:
    """Hash the typed password with the stored salt and compare. The hash is never reversed."""
    return password_hash.verify(password, hashed_password)

def create_access_token(user_id: int) -> str:
    """A signed token that says who the user is. Anyone can read it, but nobody can change it."""
    expires_at = datetime.now(timezone.utc) + TOKEN_LIFETIME
    # sub (who) and exp (until when) are standard JWT fields, and the library checks exp on its own
    payload = {"sub": str(user_id), "exp": expires_at}
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)

def read_user_id(token: str) -> int | None:
    """The user id inside a token, or None if the token is forged, changed, expired or broken."""
    try:
        # Only our own algorithm is accepted, so a token claiming "no signature" is refused
        payload = jwt.decode(
            token,
            SECRET_KEY,
            algorithms=[ALGORITHM],
            options={"require": ["sub", "exp"]},
        )
    except jwt.InvalidTokenError:
        return None
    return int(payload["sub"])