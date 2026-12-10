"""Slows down password guessing on POST /login.

Without a limit, anyone can try passwords forever, and every try also costs the server about
0.1 s of work (the password hash is slow on purpose). So failed logins are counted:

- per (email, IP): after MAX_FAILURES failed logins in a row, that email is locked for that IP
  until its window ends. Only this pair is locked, not the email everywhere, so a stranger who
  types someone else's email can't lock the real owner out of their own account.
- per IP: one address may fail at most MAX_FAILURES_PER_IP times per window, over all emails
  together, so it can't get around the first limit by trying one password on many accounts.

Known limits, accepted for now:
- The counts live in this process's memory. A restart forgets them, and a server running
  several processes keeps a separate count in each. The upgrade path is a table in the
  database or Redis, which every process shares.
- The IP is the address that connected to us. Behind a reverse proxy (nginx, a hosting
  platform) that is the proxy's address, so every user would share one count. The fix is to let
  the server read the real address from the proxy's headers (uvicorn --proxy-headers with
  --forwarded-allow-ips set to the proxy). Never trust X-Forwarded-For from anyone else: a
  client can write any address there and get a fresh count on every request.
"""

import math
import time
from threading import Lock

# Five wrong passwords in a row is more than a person who forgot theirs usually needs
MAX_FAILURES = 5
# Generous, because people behind the same Wi-Fi (a gym, the college) share one IP
MAX_FAILURES_PER_IP = 30
# How long a count is kept, starting at the first failure. After it ends, the count starts over
WINDOW_SECONDS = 15 * 60
# Forgetting old counts walks the whole table, so it runs at most once a minute, not on every login
CLEANUP_EVERY_SECONDS = 60


class LoginLimiter:
    """Counts login attempts per (email, IP) and per IP. Safe to use from many threads at once."""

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
        ip_key = ("ip", ip)
        with self._lock:
            now = self._clock()
            self._forget_old_counts(now)
            wait = max(
                self._seconds_blocked(account_key, MAX_FAILURES, now),
                self._seconds_blocked(ip_key, MAX_FAILURES_PER_IP, now),
            )
            # A blocked attempt isn't counted, so waiting out the window always works
            if wait > 0:
                return wait
            self._add_one(account_key, now)
            self._add_one(ip_key, now)
            return 0

    def login_succeeded(self, email: str, ip: str) -> None:
        """The password was right: the email's failures start over, and the IP gets this attempt back.
        The IP's other failures stay, or an attacker could clear them by logging into their own account."""
        with self._lock:
            self._counts.pop(("account", email, ip), None)
            ip_key = ("ip", ip)
            if ip_key in self._counts:
                count, started_at = self._counts[ip_key]
                self._counts[ip_key] = (max(count - 1, 0), started_at)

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
