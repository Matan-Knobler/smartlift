"""Slows down password guessing on POST /login.

Without a limit, anyone can try passwords forever, and every try also costs the server about
0.1 s of work (the password hash is slow on purpose). So failed logins are counted per (email, IP):
the first MAX_FAILURES cost nothing, and after that every failure means a longer wait before the
next try: 5 seconds, 10, 20, 40, and never more than LONGEST_WAIT_SECONDS.

A wait that grows and not a long lock, because of who else it hits. On Render every request reaches
us through Render's proxy, so request.client.host is the same for everyone, and in production the
count is really per email. With a lock of 15 minutes, a stranger who knows your email could keep you
out with five guesses. Now the longest they can make you wait is a minute, and they still get
about one guess a minute, on passwords that are at least 8 characters and not common ones.

There is no limit per IP alone, for the same reason: 30 wrong passwords from anyone would lock the
login for everyone. The real address could be read from X-Forwarded-For, but a client can write any
address there and get a fresh count every time, so that would turn the guessing limit off. An attacker
who tries one password on many emails isn't stopped by this file; the slow password hash is what
slows that down.

Known limit, accepted for now: the counts live in this process's memory. A restart forgets them, and
a server running several processes keeps a separate count in each. The upgrade path is a table in the
database or Redis, which every process shares.
"""

import math
import time
from threading import Lock

# Five wrong passwords in a row is more than a person who forgot theirs usually needs
MAX_FAILURES = 5
FIRST_WAIT_SECONDS = 5
LONGEST_WAIT_SECONDS = 60
# How long after the last failure a count is kept. After it, the count starts over
FORGET_AFTER_SECONDS = 15 * 60
# Forgetting old counts walks the whole table, so it runs at most once a minute, not on every login
CLEANUP_EVERY_SECONDS = 60


def wait_after(failures: int) -> int:
    """Seconds to wait after this many failures in a row. It doubles each time, up to the longest wait."""
    if failures < MAX_FAILURES:
        return 0
    # min on the power too: 2 ** 10000 would be a number with thousands of digits
    return min(FIRST_WAIT_SECONDS * 2 ** min(failures - MAX_FAILURES, 10), LONGEST_WAIT_SECONDS)


class LoginLimiter:
    """Counts login attempts per (email, IP). Safe to use from many threads at once."""

    def __init__(self, clock=time.monotonic):
        # The clock is a parameter so tests can move time forward instead of sleeping.
        # monotonic, not the wall clock: it never jumps back when the computer's time is changed
        self._clock = clock
        # (email, ip) -> (how many failures in a row, when the last one happened)
        self._counts: dict[tuple[str, str], tuple[int, float]] = {}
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
        with self._lock:
            now = self._clock()
            self._forget_old_counts(now)
            failures, last = self._counts.get((email, ip), (0, now))
            # The cleanup runs once a minute, so an old count can still be here
            if now - last >= FORGET_AFTER_SECONDS:
                failures = 0
            left = last + wait_after(failures) - now
            # A blocked attempt isn't counted, so hammering doesn't make the wait longer
            if failures > 0 and left > 0:
                # Rounded up, so "try again in 0 seconds" is never sent while still blocked
                return math.ceil(left)
            self._counts[(email, ip)] = (failures + 1, now)
            return 0

    def login_succeeded(self, email: str, ip: str) -> None:
        """The password was right: the email's failures start over."""
        with self._lock:
            self._counts.pop((email, ip), None)

    def _forget_old_counts(self, now: float) -> None:
        """Drop old counts, so the table doesn't grow forever."""
        if now - self._last_cleanup < CLEANUP_EVERY_SECONDS:
            return
        self._last_cleanup = now
        # A copy of the items, because a dict can't change size while it's being looped over
        for key, (_, last) in list(self._counts.items()):
            if now - last >= FORGET_AFTER_SECONDS:
                del self._counts[key]
