"""Slows down password guessing on POST /login.

Without a limit, anyone can try passwords forever, and every try also costs the server about
0.1 s of work (the password hash is slow on purpose). So failed logins are counted:

- per (email, IP): after MAX_FAILURES failed logins in a row, that email is locked for that IP
  until its window ends. Where the real IP is known (locally, or behind a proxy that passes it
  on), a stranger who types someone else's email can't lock the owner out of their own phone.

There is no limit per IP alone. On Render every request reaches us through Render's proxy, so
request.client.host is the proxy's address and all users share it. A limit per IP would let 30
wrong passwords from anyone lock the login for everyone. The real address could be read from
X-Forwarded-For, but a client can write any address there and get a fresh count every time, so
that would turn the guessing limit off. An attacker who tries one password on many emails isn't
stopped by this file; the slow password hash is what slows that down.

Known limits, accepted for now:
- The counts live in this process's memory. A restart forgets them, and a server running
  several processes keeps a separate count in each. The upgrade path is a table in the
  database or Redis, which every process shares.
- Behind Render's proxy the IP part of (email, IP) is the same for everyone, so in production
  the lock is per email: someone who knows your email can lock you out for 15 minutes. That is
  annoying, not a break-in, and is the price of not letting anyone lock out the whole site.
"""

import math
import time
from threading import Lock

# Five wrong passwords in a row is more than a person who forgot theirs usually needs
MAX_FAILURES = 5
# How long a count is kept, starting at the first failure. After it ends, the count starts over
WINDOW_SECONDS = 15 * 60
# Forgetting old counts walks the whole table, so it runs at most once a minute, not on every login
CLEANUP_EVERY_SECONDS = 60


class LoginLimiter:
    """Counts login attempts per (email, IP). Safe to use from many threads at once."""

    def __init__(self, clock=time.monotonic):
        # The clock is a parameter so tests can move time forward instead of sleeping.
        # monotonic, not the wall clock: it never jumps back when the computer's time is changed
        self._clock = clock
        # key -> (how many attempts, when the first one happened)
        self._counts: dict[tuple, tuple[int, float]] = {}
        # FastAPI runs each request in its own thread. Without a lock, two threads could read
        # the same count, both add one, and one of the attempts would be lost
        self._lock = Lock()
        self._last_cleanup = clock()

    def start_attempt(self, email: str, ip: str) -> int:
        """Call before checking the password. Returns 0 if the attempt may go ahead, or how many
        seconds to wait if it's blocked.

        An allowed attempt is counted right away, as if it will fail. Counting only after the
        password check would let 50 requests sent at the same moment all pass the check before
        the first failure is written down. A correct password takes its attempt back (login_succeeded).
        """
        account_key = ("account", email, ip)
        with self._lock:
            now = self._clock()
            self._forget_old_counts(now)
            wait = self._seconds_blocked(account_key, MAX_FAILURES, now)
            # A blocked attempt isn't counted, so waiting out the window always works
            if wait > 0:
                return wait
            self._add_one(account_key, now)
            return 0

    def login_succeeded(self, email: str, ip: str) -> None:
        """The password was right: the email's failures start over."""
        with self._lock:
            self._counts.pop(("account", email, ip), None)

    def _seconds_blocked(self, key: tuple, limit: int, now: float) -> int:
        """0 if the key may try again, otherwise the seconds left until its window ends."""
        count, started_at = self._current(key, now)
        if count < limit:
            return 0
        # Rounded up, so "try again in 0 seconds" is never sent while still blocked
        return math.ceil(started_at + WINDOW_SECONDS - now)

    def _add_one(self, key: tuple, now: float) -> None:
        count, started_at = self._current(key, now)
        self._counts[key] = (count + 1, started_at)

    def _current(self, key: tuple, now: float) -> tuple[int, float]:
        """The key's count and when its window started. A window that has ended counts as empty,
        even if the cleanup hasn't removed it yet, so an old count never blocks or adds up."""
        if key not in self._counts:
            return (0, now)
        count, started_at = self._counts[key]
        if now - started_at >= WINDOW_SECONDS:
            return (0, now)
        return (count, started_at)

    def _forget_old_counts(self, now: float) -> None:
        """Drop counts whose window has ended, so the table doesn't grow forever."""
        if now - self._last_cleanup < CLEANUP_EVERY_SECONDS:
            return
        self._last_cleanup = now
        # A copy of the items, because a dict can't change size while it's being looped over
        for key, (count, started_at) in list(self._counts.items()):
            if now - started_at >= WINDOW_SECONDS:
                del self._counts[key]
