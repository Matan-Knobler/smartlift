"""Hands an email to whoever sends it. The only file that knows who that is, so changing it touches nothing else.

Today it is a small Google script in the project's own Gmail (mailer/Code.gs), because the free server may not
send email by itself. The script writes the letter. It gets only an address, a language and the secret part of
the link, so even someone who stole MAIL_SECRET couldn't use it to send a text or a link of their own."""

import json
import logging
from urllib.request import Request, urlopen

from config import MAIL_SECRET, MAIL_URL

logger = logging.getLogger("smartlift.mail")

# Google's script usually answers within a few seconds
TIMEOUT_SECONDS = 20


def is_on() -> bool:
    return bool(MAIL_URL and MAIL_SECRET)


def send_reset_link(email: str, token: str, language: str) -> bool:
    """True when the letter was accepted for sending. It never raises: nobody is waiting for the answer."""
    body = json.dumps({"secret": MAIL_SECRET, "email": email, "token": token, "language": language}).encode()
    try:
        with urlopen(Request(MAIL_URL, body, {"Content-Type": "application/json"}), timeout=TIMEOUT_SECONDS) as answer:
            # A script that failed also answers 200, with an error page, so only its own word counts
            sent = answer.read(100).strip() == b"sent"
    # ValueError: MAIL_URL isn't an address. OSError: no connection, a timeout or an error status
    except (OSError, ValueError) as error:
        # Only the kind of error: its text could hold the address of the script
        logger.error("reset email failed: %s", type(error).__name__)
        return False
    if not sent:
        logger.error("reset email refused by the script")
    return sent
