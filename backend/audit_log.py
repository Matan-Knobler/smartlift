"""Log lines for security events: a failed login, a blocked login, sign-ups that stopped.

Render keeps what the server prints, so these lines are how the owner sees a guessing attack.
Never put a password or a full email in a line: logs are copied around and read by more people than the database."""

import logging

logger = logging.getLogger("smartlift.auth")


def mask_email(email: str) -> str:
    """matan@example.com becomes m***@example.com: enough to tell attacks apart, not enough to identify a person."""
    name, _, domain = email.partition("@")
    return f"{name[:1]}***@{domain}"


def log_failed_login(email: str, ip: str) -> None:
    logger.warning("login failed: email=%s ip=%s", mask_email(email), ip)


def log_sign_ups_stopped() -> None:
    logger.warning("sign-ups stopped: too many in the last hour")


def log_blocked_login(email: str, ip: str, wait_seconds: int) -> None:
    logger.warning("login blocked: email=%s ip=%s retry_after=%ss", mask_email(email), ip, wait_seconds)
