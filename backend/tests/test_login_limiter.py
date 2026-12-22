import threading

from login_limiter import (
    CLEANUP_EVERY_SECONDS,
    FIRST_WAIT_SECONDS,
    FORGET_AFTER_SECONDS,
    LONGEST_WAIT_SECONDS,
    MAX_FAILURES,
    LoginLimiter,
    wait_after,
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


def test_the_wait_doubles_up_to_a_minute():
    clock = FakeClock()
    limiter = LoginLimiter(clock)
    fail(limiter, MAX_FAILURES)
    waits = []
    for _ in range(6):
        wait = limiter.start_attempt("matan@example.com", "1.2.3.4")
        waits.append(wait)
        clock.now += wait
        # Waited it out, so the next guess goes through and fails too
        assert limiter.start_attempt("matan@example.com", "1.2.3.4") == 0
    assert waits == [5, 10, 20, 40, 60, 60]


def test_the_wait_shrinks_as_time_passes():
    clock = FakeClock()
    limiter = LoginLimiter(clock)
    fail(limiter, MAX_FAILURES)
    clock.now += 2
    assert limiter.start_attempt("matan@example.com", "1.2.3.4") == FIRST_WAIT_SECONDS - 2


def test_blocked_attempts_are_not_counted():
    clock = FakeClock()
    limiter = LoginLimiter(clock)
    fail(limiter, MAX_FAILURES)
    # Hammering while blocked must not make the wait longer
    fail(limiter, 20)
    clock.now += FIRST_WAIT_SECONDS
    assert limiter.start_attempt("matan@example.com", "1.2.3.4") == 0


def test_a_stranger_can_delay_the_owner_by_a_minute_at_most():
    assert wait_after(100_000) == LONGEST_WAIT_SECONDS == 60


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


def test_many_emails_from_one_ip_do_not_lock_the_site():
    """Behind Render's proxy everyone shares one IP. Failures on many emails must not block a new user."""
    limiter = LoginLimiter(FakeClock())
    for number in range(100):
        fail(limiter, MAX_FAILURES, email=f"user{number}@example.com", ip="10.0.0.1")
    assert limiter.start_attempt("new@example.com", "10.0.0.1") == 0


def test_old_counts_are_forgotten():
    clock = FakeClock()
    limiter = LoginLimiter(clock)
    fail(limiter, 1)
    clock.now += max(FORGET_AFTER_SECONDS, CLEANUP_EVERY_SECONDS)
    # Any later attempt triggers the cleanup. Only the new attempt's counts are left
    limiter.start_attempt("other@example.com", "5.5.5.5")
    assert len(limiter._counts) == 1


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


def test_an_old_count_starts_over_even_before_the_cleanup():
    clock = FakeClock()
    limiter = LoginLimiter(clock)
    fail(limiter, MAX_FAILURES - 1)
    # The cleanup runs here for someone else, a second too early, so it keeps the count
    clock.now += FORGET_AFTER_SECONDS - 1
    limiter.start_attempt("other@example.com", "5.5.5.5")
    clock.now += 1
    # A whole new set of tries, not just the one that was left
    assert fail(limiter, MAX_FAILURES) == [0] * MAX_FAILURES
    assert limiter.start_attempt("matan@example.com", "1.2.3.4") > 0
