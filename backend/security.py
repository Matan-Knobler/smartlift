import secrets
from datetime import datetime, timedelta, timezone
from threading import BoundedSemaphore

import jwt
from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher

from config import SECRET_KEY

# Argon2id with OWASP's minimum settings: 19 MiB of memory, 2 passes, 1 thread. The library's default
# (64 MiB) is stronger, but on the free server (a tenth of a CPU) a few logins at once took minutes
password_hash = PasswordHash((Argon2Hasher(memory_cost=19456, time_cost=2, parallelism=1),))

ALGORITHM = "HS256"
# The longest that NIST SP 800-63B recommends before asking for the password again. No refresh tokens:
# every request reads the user from the database anyway, so an old token can already be refused at once
TOKEN_LIFETIME = timedelta(days=30)

# Each check fills memory on purpose, which is what makes guessing expensive. The free server has little
# of it, so at most two run together and the rest wait their turn
password_slots = BoundedSemaphore(2)

def hash_password(password: str) -> str:
    """Turn a password into a one-way hash with a random salt, safe to store."""
    with password_slots:
        return password_hash.hash(password)

def verify_password(password: str, hashed_password: str) -> bool:
    """Hash the typed password with the stored salt and compare. The hash is never reversed."""
    with password_slots:
        return password_hash.verify(password, hashed_password)

def needs_upgrade(hashed_password: str) -> bool:
    """True for a hash made with other settings than today's. Only login can replace it,
    because only then is the password itself known."""
    return password_hash.current_hasher.check_needs_rehash(hashed_password)

# A real hash of a password nobody uses, made once when the server starts, with the same settings
# as every user's hash. Login checks against it when the email has no account, so an unknown email
# takes as long as a wrong password. Otherwise the fast answer would reveal who has an account
DUMMY_HASH = password_hash.hash("not-a-real-password")

# For demo accounts: a real hash of a random password that is thrown away at once, so no password opens them.
# Not DUMMY_HASH, whose password is written here in the public repository
UNUSABLE_HASH = password_hash.hash(secrets.token_urlsafe(32))

def create_access_token(user_id: int, token_version: int) -> str:
    """A signed token that says who the user is. Anyone can read it, but nobody can change it."""
    expires_at = datetime.now(timezone.utc) + TOKEN_LIFETIME
    # sub (who) and exp (until when) are standard JWT fields, and the library checks exp on its own.
    # tv is ours: the user's token version when the token was made. Logging out raises the
    # version, and from then on every older token is refused
    payload = {"sub": str(user_id), "exp": expires_at, "tv": token_version}
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)

def read_token(token: str, valid_for: timedelta = timedelta(0)) -> tuple[int, int] | None:
    """The user id and token version inside a token, or None if the token is forged, changed,
    expired, broken or from before token versions existed.
    valid_for: how much longer the token must stay valid. One that ends sooner counts as expired."""
    try:
        # Only our own algorithm is accepted, so a token claiming "no signature" is refused
        payload = jwt.decode(
            token,
            SECRET_KEY,
            algorithms=[ALGORITHM],
            options={"require": ["sub", "exp", "tv"]},
            # Leeway is extra time after the end. Below zero, it asks for time that is still left
            leeway=-valid_for,
        )
        return int(payload["sub"]), int(payload["tv"])
    # ValueError/TypeError: signed by us, so it can't really happen, but a bad sub or tv
    # must be a refused token, not a server error
    except (jwt.InvalidTokenError, ValueError, TypeError):
        return None