"""Remembers that an account was logged in to from this browser, so a stranger can't use up its owner's reset emails.

Anyone may ask for a reset email to any address, so those are limited, and without this a stranger who asks first
leaves nothing for the owner. For a browser that logged in before, the limit is higher (limits.py).
The idea is from OWASP: "Slow down online guessing attacks with device cookies".

The cookie doesn't log anyone in. All it is good for is asking for a few more emails to its own account."""

import hashlib
import hmac

from fastapi import Response

from auth import COOKIE_OPTIONS
from config import SECRET_KEY
from demo_accounts import is_demo

COOKIE_NAME = "known_device"
DEVICE_COOKIE = {**COOKIE_OPTIONS, "key": COOKIE_NAME}
ONE_YEAR_SECONDS = 365 * 24 * 60 * 60


def signature(email: str) -> str:
    """Only the server can write this, and it fits one address. The first word keeps it apart from
    everything else the key signs."""
    return hmac.new(SECRET_KEY.encode(), f"known-device:{email}".encode(), hashlib.sha256).hexdigest()


def is_known(cookie: str | None, email: str) -> bool:
    """Whether this browser logged in to the account before.
    Works without the database, so how long it takes says nothing about the address."""
    # compare_digest takes the same time wherever the first difference is, so it can't be guessed letter by letter
    return hmac.compare_digest((cookie or "").encode(), signature(email).encode())


def remember_device(response: Response, cookie: str | None, email: str) -> None:
    """Call only when the browser is logged in to this account."""
    # Trying the demo must not make the browser forget the real account
    if not is_demo(email) and not is_known(cookie, email):
        response.set_cookie(**DEVICE_COOKIE, value=signature(email), max_age=ONE_YEAR_SECONDS)
