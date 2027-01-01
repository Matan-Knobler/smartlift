"""Limits that keep one user from filling the free database or the server's memory.

The checks on each field (lengths, ranges) stop one bad request. These stop many good-looking ones."""

import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from threading import Lock

from fastapi import HTTPException
from sqlmodel import Session, col, func, select

from audit_log import log_sign_ups_stopped
from config import SIGN_UPS_PER_HOUR
from demo_accounts import DEMO_DOMAIN
from models import PasswordReset, User

# The biggest real request, a plan of 7 days with 10 exercises each, is about 15 KB
MAX_BODY_BYTES = 64 * 1024

# Far more than a person ever needs in one day, far less than a script would send
PROGRAM_SAVES_PER_DAY = 50
NOTES_PER_DAY = 200
SETS_PER_DAY = 500
INJURIES_PER_DAY = 50
WORKOUTS_PER_DAY = 50
LINK_REQUESTS_PER_DAY = 20
FOOD_ENTRIES_PER_DAY = 200
USER_FOODS_PER_DAY = 50
# So nobody can flood someone else's mailbox
RESET_EMAILS_PER_USER = 3
# Gmail lets a script send 100 emails a day. Half of that leaves room, and keeps the account from looking like spam
RESET_EMAILS_PER_DAY = 50
# The same two limits for a browser that logged in to the account before (known_device.py). They are higher,
# so after strangers used up theirs, the owner can still ask
RESET_EMAILS_PER_USER_KNOWN = 6
RESET_EMAILS_PER_DAY_KNOWN = 80
# Sign-up codes have their own share of Gmail's 100 a day, so a flood of sign-ups doesn't stop password resets
SIGNUP_CODES_PER_EMAIL = 3
SIGNUP_CODES_PER_DAY = 20
# Barcode lookups go out to another site, which blocks whoever asks too much. All our users reach it from one address
BARCODE_SCANS_PER_USER_PER_DAY = 60
BARCODE_REQUESTS_PER_MINUTE = 15


class Quota:
    """At most `most` times in `seconds` for each key. For things that leave no row in the database to count.

    Kept in memory, so a restart of the server starts over. That is enough here."""

    def __init__(self, most: int, seconds: int, clock=time.monotonic):
        self.most = most
        self.seconds = seconds
        self.clock = clock
        # key -> when it was used, the oldest first
        self.used: dict[object, deque[float]] = defaultdict(deque)
        # Requests run in several threads at once
        self.lock = Lock()

    def take(self, key: object = None) -> bool:
        """Counts one more and says True, or says False when there is nothing left."""
        with self.lock:
            now = self.clock()
            times = self.used[key]
            while times and now - times[0] >= self.seconds:
                times.popleft()
            if len(times) >= self.most:
                return False
            times.append(now)
            return True


# Every try to sign up, also with an email that is taken
sign_up_tries = Quota(SIGN_UPS_PER_HOUR, 60 * 60)


def count_since(session: Session, model, saved_at, ago: timedelta, *conditions) -> int:
    since = datetime.now(timezone.utc) - ago
    return session.exec(select(func.count()).select_from(model).where(saved_at >= since, *conditions)).one()


def check_daily_limit(session: Session, model, *conditions, limit: int, saved_at=None) -> None:
    """Refuses with 429 when the rows matching the conditions, saved in the last 24 hours, reached the limit.
    saved_at: the column that says when, if it isn't created_at.

    It counts rows that are already in the database, so there is nothing to keep in memory,
    and a restart of the server doesn't reset it."""
    saved = count_since(session, model, model.created_at if saved_at is None else saved_at, timedelta(days=1), *conditions)
    if saved >= limit:
        raise HTTPException(status_code=429, detail="Daily limit reached, try again tomorrow")


def check_sign_ups(session: Session) -> None:
    """Refuses with 429 when the whole site had too many sign-ups in the last hour.

    Call it before looking for the email. Sign-up has to say that an email is taken, so each try tells something
    about one address. Tries are counted too, and when they run out every email gets the same answer.
    The accounts in the database are counted as well, because the tries are forgotten in a restart."""
    # Demos have a limit of their own (routers/demo.py) and must not close the door on real sign-ups
    real = col(User.email).not_like(f"%{DEMO_DOMAIN}")
    if count_since(session, User, User.created_at, timedelta(hours=1), real) >= SIGN_UPS_PER_HOUR or not sign_up_tries.take():
        log_sign_ups_stopped()
        raise HTTPException(status_code=429, detail="Too many new accounts right now, try again later")


def check_reset_emails(session: Session, known: bool) -> None:
    """Refuses with 429 when the whole site sent too many reset emails in the last day."""
    check_daily_limit(session, PasswordReset, limit=RESET_EMAILS_PER_DAY_KNOWN if known else RESET_EMAILS_PER_DAY)


def reset_emails_left(session: Session, user_id: int, known: bool) -> bool:
    """False when this user or the whole site already sent today's reset emails.
    Not an error: it would tell a stranger the account exists."""
    # Asked again here, because many requests at once can all pass check_reset_emails before the first is written down
    on_site = count_since(session, PasswordReset, PasswordReset.created_at, timedelta(days=1))
    if on_site >= (RESET_EMAILS_PER_DAY_KNOWN if known else RESET_EMAILS_PER_DAY):
        return False
    sent = count_since(session, PasswordReset, PasswordReset.created_at, timedelta(days=1), PasswordReset.user_id == user_id)
    return sent < (RESET_EMAILS_PER_USER_KNOWN if known else RESET_EMAILS_PER_USER)


class BodySizeLimit:
    """Refuses a request whose body is bigger than MAX_BODY_BYTES with 413, before it is all read.

    It checks the declared size first. A request that doesn't declare one (sent in chunks)
    is counted while it arrives and stopped as soon as it goes over."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        declared = dict(scope["headers"]).get(b"content-length")
        if declared is not None and (not declared.isdigit() or int(declared) > MAX_BODY_BYTES):
            return await too_large(send)

        received = 0

        async def counted_receive():
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > MAX_BODY_BYTES:
                    raise BodyTooLarge()
            return message

        try:
            await self.app(scope, counted_receive, send)
        except BodyTooLarge:
            await too_large(send)


class BodyTooLarge(HTTPException):
    """An HTTPException, so FastAPI passes it on as 413 instead of calling it a broken body (400)."""

    def __init__(self):
        super().__init__(status_code=413, detail="Request too large")


async def too_large(send):
    await send({"type": "http.response.start", "status": 413,
                "headers": [(b"content-type", b"application/json")]})
    await send({"type": "http.response.body", "body": b'{"detail":"Request too large"}'})
