import threading

from login_limiter import (
    CLEANUP_EVERY_SECONDS,
    MAX_FAILURES,
    MAX_FAILURES_PER_IP,
    WINDOW_SECONDS,
    LoginLimiter,
)


class FakeClock:
    """A clock the test moves by hand, so no test has to sleep for 15 minutes."""

    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


def fail(limiter, times, email="matan@example.com", ip="1.2.3.4"):
    """Make `times` attempts that all fail. Returns what start_attempt answered each time."""
    return [limiter.start_attempt(email, ip) for _ in range(times)]


def test_first_attempts_are_allowed():
    limiter = LoginLimiter(FakeClock())
    assert fail(limiter, MAX_FAILURES) == [0] * MAX_FAILURES


def test_blocked_after_max_failures():
    limiter = LoginLimiter(FakeClock())
    fail(limiter, MAX_FAILURES)
    assert limiter.start_attempt("matan@example.com", "1.2.3.4") == WINDOW_SECONDS


def test_wait_shrinks_as_time_passes():
    clock = FakeClock()
    limiter = LoginLimiter(clock)
    fail(limiter, MAX_FAILURES)
    clock.now += 60
    assert limiter.start_attempt("matan@example.com", "1.2.3.4") == WINDOW_SECONDS - 60


def test_allowed_again_after_the_window():
    clock = FakeClock()
    limiter = LoginLimiter(clock)
    fail(limiter, MAX_FAILURES)
    clock.now += WINDOW_SECONDS
    # A whole new set of tries, not just one
    assert fail(limiter, MAX_FAILURES) == [0] * MAX_FAILURES


def test_blocked_attempts_are_not_counted():
    clock = FakeClock()
    limiter = LoginLimiter(clock)
    fail(limiter, MAX_FAILURES)
    # Hammering while blocked must not push the end of the block further away
    fail(limiter, 20)
    clock.now += WINDOW_SECONDS
    assert limiter.start_attempt("matan@example.com", "1.2.3.4") == 0


def test_success_resets_the_email():
    limiter = LoginLimiter(FakeClock())
    fail(limiter, MAX_FAILURES - 1)
    limiter.start_attempt("matan@example.com", "1.2.3.4")
    limiter.login_succeeded("matan@example.com", "1.2.3.4")
    assert fail(limiter, MAX_FAILURES) == [0] * MAX_FAILURES


def test_other_ip_is_not_blocked():
    """A stranger failing on someone's email doesn't lock the owner out from their own phone."""
    limiter = LoginLimiter(FakeClock())
    fail(limiter, MAX_FAILURES, ip="6.6.6.6")
    assert limiter.start_attempt("matan@example.com", "1.2.3.4") == 0


def test_one_ip_cannot_spray_many_emails():
    limiter = LoginLimiter(FakeClock())
    for number in range(MAX_FAILURES_PER_IP):
        assert limiter.start_attempt(f"user{number}@example.com", "6.6.6.6") == 0
    assert limiter.start_attempt("fresh@example.com", "6.6.6.6") > 0
    # Other addresses are not affected
    assert limiter.start_attempt("fresh@example.com", "1.2.3.4") == 0


def test_success_does_not_clear_the_ip_failures():
    """An attacker can't wipe their IP's failures by logging into their own account."""
    limiter = LoginLimiter(FakeClock())
    for number in range(MAX_FAILURES_PER_IP - 1):
        limiter.start_attempt(f"user{number}@example.com", "6.6.6.6")
    limiter.start_attempt("attacker@example.com", "6.6.6.6")
    limiter.login_succeeded("attacker@example.com", "6.6.6.6")
    # The successful attempt was given back, the failures were not: one more try, then blocked
    assert limiter.start_attempt("victim@example.com", "6.6.6.6") == 0
    assert limiter.start_attempt("victim@example.com", "6.6.6.6") > 0


def test_old_counts_are_forgotten():
    clock = FakeClock()
    limiter = LoginLimiter(clock)
    fail(limiter, 1)
    clock.now += max(WINDOW_SECONDS, CLEANUP_EVERY_SECONDS)
    # Any later attempt triggers the cleanup. Only the new attempt's counts are left
    limiter.start_attempt("other@example.com", "5.5.5.5")
    assert len(limiter._counts) == 2


def test_parallel_attempts_cannot_slip_past_the_limit():
    """Many requests at the same moment: each one is counted before its password is checked,
    so no more than MAX_FAILURES get through."""
    limiter = LoginLimiter(FakeClock())
    answers = []
    start_together = threading.Barrier(50)

    def attempt():
        start_together.wait()
        answers.append(limiter.start_attempt("matan@example.com", "1.2.3.4"))

    threads = [threading.Thread(target=attempt) for _ in range(50)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert answers.count(0) == MAX_FAILURES


def test_ended_window_starts_fresh_before_cleanup():
    """A count whose window ended is treated as empty right away, even if the once-a-minute
    cleanup hasn't removed it yet. Otherwise new failures would join the old, ended window
    and never block."""
    clock = FakeClock()
    limiter = LoginLimiter(clock)
    fail(limiter, 1)
    # The cleanup runs here, a second before the window ends, so it keeps the count
    clock.now += WINDOW_SECONDS - 1
    fail(limiter, 1)
    # Now the window has ended, but the next cleanup isn't due for another minute
    clock.now += 1
    assert fail(limiter, MAX_FAILURES) == [0] * MAX_FAILURES
    assert limiter.start_attempt("matan@example.com", "1.2.3.4") > 0
