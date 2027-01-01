"""Hands an email to whoever sends it. The only file that knows who that is, so changing it touches nothing else.

Today it is a small Google script in the project's own Gmail (mailer/Code.gs), because the free server may not
send email by itself. The script writes the letter. It gets only an address, a language, which letter and 8 digits,
so even someone who stole MAIL_SECRET couldn't use it to send a text or a link of their own."""

import json
import logging
from urllib.request import Request, urlopen

from config import MAIL_SECRET, MAIL_URL

logger = logging.getLogger("smartlift.mail")

# Google's script usually answers within a few seconds
TIMEOUT_SECONDS = 20


def is_on() -> bool:
    return bool(MAIL_URL and MAIL_SECRET)


def send_reset_code(email: str, code: str, language: str) -> bool:
    return send({"email": email, "code": code, "language": language})


def send_signup_code(email: str, code: str, language: str) -> bool:
    return send({"email": email, "code": code, "language": language, "kind": "signup"})


def send_already_registered(email: str, language: str) -> bool:
    """For a sign-up with an email that has an account: only the mailbox's owner is told."""
    return send({"email": email, "language": language, "kind": "exists"})


def send(letter: dict[str, str]) -> bool:
    """True when the letter was accepted for sending. It never raises: nobody is waiting for the answer."""
    body = json.dumps({"secret": MAIL_SECRET, **letter}).encode()
    try:
        with urlopen(Request(MAIL_URL, body, {"Content-Type": "application/json"}), timeout=TIMEOUT_SECONDS) as answer:
            # A script that failed also answers 200, with an error page, so only its own word counts
            sent = answer.read(100).strip() == b"sent"
    # ValueError: MAIL_URL isn't an address. OSError: no connection, a timeout or an error status
    except (OSError, ValueError) as error:
        # Only the kind of error: its text could hold the address of the script
        logger.error("email failed: %s", type(error).__name__)
        return False
    if not sent:
        logger.error("email refused by the script")
    return sent
