"""What makes an account a demo: its address. No column is needed, and nothing else in the app changes.

".invalid" is reserved and never a real address. The email check on sign-up, login and password reset
refuses it, so nobody can make, enter or take over such an account by typing its address."""

from datetime import datetime, timedelta, timezone

DEMO_DOMAIN = "@demo.invalid"
LIFETIME = timedelta(hours=24)


def is_demo(email: str) -> bool:
    return email.endswith(DEMO_DOMAIN)


def has_expired(email: str, created_at: datetime | None) -> bool:
    if not is_demo(email) or created_at is None:
        return False
    # SQLite gives the time back without its zone. It was saved in UTC
    if created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=timezone.utc)
    return datetime.now(timezone.utc) - created_at >= LIFETIME
