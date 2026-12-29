from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi.testclient import TestClient
from pwdlib import PasswordHash
from sqlmodel import select

from auth import COOKIE_NAME
from config import SECRET_KEY
from database import get_session
import main
from routers import users
from routers import workouts
from helpers import VALID_SET, VALID_USER, count_queries, log_in
from login_limiter import MAX_FAILURES
from main import app
from models import User, Workout, WorkoutSet
from security import ALGORITHM, DUMMY_HASH, create_access_token, needs_upgrade


def test_read_root(client):
    response = client.get("/")
    assert response.status_code == 200
    assert response.json() == {"message": "SmartLift API is running"}


def test_get_sets_empty(client):
    log_in(client)
    response = client.get("/sets")
    assert response.status_code == 200
    assert response.json() == []


def test_create_set(client):
    log_in(client)
    response = client.post("/sets", json=VALID_SET)
    assert response.status_code == 201
    assert response.json()["exercise_id"] == 1
    assert response.json()["id"] == 1


def test_created_set_appears_in_list(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    response = client.get("/sets")
    assert len(response.json()) == 1


def test_weight_rounds_to_quarter(client):
    log_in(client)
    response = client.post("/sets", json={**VALID_SET, "weight_kg": 62.4})
    assert response.json()["weight_kg"] == 62.5


def test_small_weight_rounds_up(client):
    log_in(client)
    response = client.post("/sets", json={**VALID_SET, "weight_kg": 0.1})
    assert response.json()["weight_kg"] == 0.25


def test_reject_string_number(client):
    log_in(client)
    response = client.post("/sets", json={**VALID_SET, "reps": "5"})
    assert response.status_code == 422


def test_reject_unknown_field(client):
    log_in(client)
    # Includes trying to choose the owner: user_id must come from the token
    response = client.post("/sets", json={**VALID_SET, "user_id": 2})
    assert response.status_code == 422


def test_reject_unknown_exercise(client):
    log_in(client)
    response = client.post("/sets", json={**VALID_SET, "exercise_id": 999})
    assert response.status_code == 422


def test_reject_nan_weight(client):
    log_in(client)
    # Sent as raw text, because NaN is not standard JSON
    body = '{"exercise_id": 1, "weight_kg": NaN, "reps": 5}'
    response = client.post(
        "/sets", content=body, headers={"Content-Type": "application/json"}
    )
    assert response.status_code == 422


def test_delete_set(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    response = client.delete("/sets/1")
    assert response.status_code == 204
    assert client.get("/sets").json() == []


def test_delete_missing_set(client):
    log_in(client)
    response = client.delete("/sets/999")
    assert response.status_code == 404


def test_delete_huge_id(client):
    log_in(client)
    response = client.delete("/sets/99999999999999999999")
    assert response.status_code == 422


def test_id_limit_is_postgres_integer_limit(client):
    """PostgreSQL's INTEGER stops at 2147483647. One more must be refused before it reaches the
    database, where it would be a 500. The largest allowed id is simply not found."""
    log_in(client)
    assert client.delete("/sets/2147483648").status_code == 422
    assert client.delete("/sets/2147483647").status_code == 404


def test_exercise_id_in_body_has_the_same_limit(client):
    """A huge exercise_id in a new set is refused with a 422 too, not sent to the database."""
    log_in(client)
    response = client.post("/sets", json={**VALID_SET, "exercise_id": 2147483648})
    assert response.status_code == 422
    response = client.post("/sets", json={**VALID_SET, "exercise_id": 2147483647})
    assert response.status_code == 422
    assert response.json()["detail"] == "Unknown exercise"


def test_client_id_with_a_nul_character_is_refused(client):
    """PostgreSQL text can't hold the NUL character (code 0): a 422, not a database error."""
    log_in(client)
    response = client.post("/sets", json={**VALID_SET, "client_id": "abcd\u0000efgh"})
    assert response.status_code == 422


# Each user only reaches their own sets


def test_sets_require_login(client):
    response = client.get("/sets")
    assert response.status_code == 401


def test_users_only_see_their_own_sets(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    # Logging in as Dana replaces Matan's cookie
    log_in(client, "dana@example.com")
    response = client.get("/sets")
    assert response.json() == []


def test_cannot_delete_someone_elses_set(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    log_in(client, "dana@example.com")
    # The same 404 as a missing set, so Dana can't even tell it exists
    response = client.delete("/sets/1")
    assert response.status_code == 404
    log_in(client)
    assert len(client.get("/sets").json()) == 1


def test_create_user(client):
    response = client.post("/users", json=VALID_USER)
    assert response.status_code == 201
    assert response.json()["email"] == "matan@example.com"
    # Exactly these fields: no password and no hash in the reply
    assert set(response.json()) == {"id", "email", "role", "coach_code"}


def test_reject_duplicate_email(client):
    client.post("/users", json=VALID_USER)
    # Different letter case, same person
    response = client.post("/users", json={**VALID_USER, "email": "MATAN@example.com"})
    assert response.status_code == 409


def test_reject_short_password(client):
    response = client.post("/users", json={**VALID_USER, "password": "short"})
    assert response.status_code == 422


def test_reject_invalid_email(client):
    response = client.post("/users", json={**VALID_USER, "email": "not-an-email"})
    assert response.status_code == 422


def test_reject_unknown_role(client):
    # Nobody may sign themselves up with powers that don't exist
    response = client.post("/users", json={**VALID_USER, "role": "admin"})
    assert response.status_code == 422


def test_login_sets_httponly_cookie(client):
    client.post("/users", json=VALID_USER)
    response = client.post(
        "/login", json={"email": "matan@example.com", "password": "mypassword1"}
    )
    assert response.status_code == 200
    assert response.json()["email"] == "matan@example.com"
    # The token is only in the cookie, never in the body where page scripts could read it
    assert "access_token" not in response.json()
    cookie = response.headers["set-cookie"]
    assert "HttpOnly" in cookie
    assert "samesite=lax" in cookie.lower()


def test_login_email_ignores_case(client):
    client.post("/users", json=VALID_USER)
    response = client.post(
        "/login", json={"email": "MATAN@example.com", "password": "mypassword1"}
    )
    assert response.status_code == 200


def test_login_wrong_password(client):
    client.post("/users", json=VALID_USER)
    response = client.post(
        "/login", json={"email": "matan@example.com", "password": "wrongpass1"}
    )
    assert response.status_code == 401


def test_login_unknown_email(client):
    client.post("/users", json=VALID_USER)
    wrong_password = client.post(
        "/login", json={"email": "matan@example.com", "password": "wrongpass1"}
    )
    unknown_email = client.post(
        "/login", json={"email": "nobody@example.com", "password": "mypassword1"}
    )
    assert unknown_email.status_code == 401
    # Identical answers, so the endpoint can't reveal which emails have accounts
    assert unknown_email.json() == wrong_password.json()


def test_logout_ends_the_session(client):
    log_in(client)
    response = client.post("/logout")
    assert response.status_code == 204
    assert client.get("/me").status_code == 401


def test_logout_kills_a_copied_token(client):
    log_in(client)
    # Someone copied the cookie before the owner logged out
    copied = client.cookies.get(COOKIE_NAME)
    client.post("/logout")
    client.cookies.set(COOKIE_NAME, copied)
    assert client.get("/me").status_code == 401


def test_logout_ends_every_session(client):
    # Logged in on two devices with the same account
    log_in(client)
    phone = TestClient(app)
    phone.post("/login", json={"email": "matan@example.com", "password": "mypassword1"})
    assert phone.get("/me").status_code == 200
    client.post("/logout")
    assert phone.get("/me").status_code == 401


def test_login_after_logout_works(client):
    log_in(client)
    client.post("/logout")
    client.post("/login", json={"email": "matan@example.com", "password": "mypassword1"})
    assert client.get("/me").status_code == 200


def test_logout_without_cookie(client):
    response = client.post("/logout")
    assert response.status_code == 204


def test_logout_with_broken_cookie(client):
    client.cookies.set(COOKIE_NAME, "not-a-token")
    response = client.post("/logout")
    assert response.status_code == 204


def test_dead_token_cannot_log_the_owner_out(client):
    """An old token, already dead, must not end the owner's current session."""
    log_in(client)
    old = client.cookies.get(COOKIE_NAME)
    client.post("/logout")
    client.post("/login", json={"email": "matan@example.com", "password": "mypassword1"})
    current = client.cookies.get(COOKIE_NAME)
    attacker = TestClient(app)
    attacker.cookies.set(COOKIE_NAME, old)
    attacker.post("/logout")
    client.cookies.set(COOKIE_NAME, current)
    assert client.get("/me").status_code == 200


def test_token_with_wrong_version(client):
    client.post("/users", json=VALID_USER)
    client.cookies.set(COOKIE_NAME, create_access_token(1, 5))
    assert client.get("/me").status_code == 401


def test_token_without_version(client):
    # Made like tokens were before versions existed: valid signature, no tv
    client.post("/users", json=VALID_USER)
    expires_at = datetime.now(timezone.utc) + timedelta(days=1)
    old_style = jwt.encode({"sub": "1", "exp": expires_at}, SECRET_KEY, algorithm=ALGORITHM)
    client.cookies.set(COOKIE_NAME, old_style)
    assert client.get("/me").status_code == 401


def test_unknown_email_still_checks_a_password(client, monkeypatch):
    """The slow password check runs even without an account, so the timing is the same."""
    checked = []
    real_verify = users.verify_password

    def spy(password, hashed):
        checked.append(hashed)
        return real_verify(password, hashed)

    monkeypatch.setattr(users, "verify_password", spy)
    response = client.post("/login", json={"email": "nobody@example.com", "password": "mypassword1"})
    assert response.status_code == 401
    assert checked == [DUMMY_HASH]


def test_dummy_hash_never_logs_anyone_in(client):
    # Even if someone guessed the dummy password, there is no account to log into
    client.post("/users", json=VALID_USER)
    response = client.post("/login", json={"email": "nobody@example.com", "password": "not-a-real-password"})
    assert response.status_code == 401


def fail_login(client, email="matan@example.com"):
    return client.post("/login", json={"email": email, "password": "wrongpass1"})


def test_too_many_failed_logins_are_blocked(client):
    client.post("/users", json=VALID_USER)
    for _ in range(MAX_FAILURES):
        assert fail_login(client).status_code == 401
    response = fail_login(client)
    assert response.status_code == 429
    assert int(response.headers["Retry-After"]) > 0


def test_blocked_even_with_the_right_password(client):
    # Otherwise the attacker could keep guessing, and a 200 among the 429s would give the password away
    client.post("/users", json=VALID_USER)
    for _ in range(MAX_FAILURES):
        fail_login(client)
    response = client.post("/login", json={"email": "matan@example.com", "password": "mypassword1"})
    assert response.status_code == 429


def test_blocked_unknown_email_looks_the_same(client):
    """Unknown emails are blocked the same way, so a 429 doesn't reveal who has an account."""
    client.post("/users", json=VALID_USER)
    for _ in range(MAX_FAILURES):
        fail_login(client)
        fail_login(client, "nobody@example.com")
    known = fail_login(client)
    unknown = fail_login(client, "nobody@example.com")
    assert known.status_code == unknown.status_code == 429
    assert known.json() == unknown.json()


def test_blocked_login_skips_the_password_check(client, monkeypatch):
    # A blocked guess must cost the server almost nothing
    client.post("/users", json=VALID_USER)
    for _ in range(MAX_FAILURES):
        fail_login(client)
    monkeypatch.setattr(users, "verify_password", lambda password, hashed: pytest.fail("password was checked"))
    assert fail_login(client).status_code == 429


def test_successful_login_resets_the_failures(client):
    client.post("/users", json=VALID_USER)
    for _ in range(MAX_FAILURES - 1):
        fail_login(client)
    client.post("/login", json={"email": "matan@example.com", "password": "mypassword1"})
    for _ in range(MAX_FAILURES - 1):
        assert fail_login(client).status_code == 401


def test_me_returns_logged_in_user(client):
    log_in(client)
    response = client.get("/me")
    assert response.status_code == 200
    assert response.json()["email"] == "matan@example.com"


def test_me_without_cookie(client):
    response = client.get("/me")
    assert response.status_code == 401


def test_me_with_token_signed_by_another_key(client):
    # The account exists but nobody is logged in, so only the forged cookie is sent
    client.post("/users", json=VALID_USER)
    expires_at = datetime.now(timezone.utc) + timedelta(days=1)
    # A well-formed token for user 1, signed by someone who doesn't know our key
    forged = jwt.encode(
        {"sub": "1", "exp": expires_at, "tv": 0}, "not-our-key" * 4, algorithm=ALGORITHM
    )
    client.cookies.set(COOKIE_NAME, forged)
    response = client.get("/me")
    assert response.status_code == 401


def test_me_with_expired_token(client):
    # The account exists but nobody is logged in, so only the forged cookie is sent
    client.post("/users", json=VALID_USER)
    expired_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    expired = jwt.encode(
        {"sub": "1", "exp": expired_at, "tv": 0}, SECRET_KEY, algorithm=ALGORITHM
    )
    client.cookies.set(COOKIE_NAME, expired)
    response = client.get("/me")
    assert response.status_code == 401


def log_in_ending_in(client, left: timedelta) -> None:
    ends_at = datetime.now(timezone.utc) + left
    client.cookies.set(COOKIE_NAME, jwt.encode({"sub": "1", "exp": ends_at, "tv": 0}, SECRET_KEY, algorithm=ALGORITHM))


def test_login_lasts_30_days(client):
    client.post("/users", json=VALID_USER)
    response = client.post("/login", json={"email": "matan@example.com", "password": "mypassword1"})
    # The cookie and the token inside it end together
    assert "Max-Age=2592000" in response.headers["set-cookie"]
    ends_at = jwt.decode(client.cookies.get(COOKIE_NAME), SECRET_KEY, algorithms=[ALGORITHM])["exp"]
    assert abs(ends_at - datetime.now(timezone.utc).timestamp() - 30 * 24 * 60 * 60) < 60


def test_login_about_to_end_is_asked_for_when_the_site_opens(client):
    client.post("/users", json=VALID_USER)
    log_in_ending_in(client, timedelta(hours=11))
    assert client.get("/me").status_code == 401
    # A workout that is already running goes on
    assert client.post("/workouts").status_code == 201
    log_in_ending_in(client, timedelta(hours=13))
    assert client.get("/me").status_code == 200


def test_logout_works_when_login_is_about_to_end(client):
    client.post("/users", json=VALID_USER)
    log_in_ending_in(client, timedelta(hours=1))
    token = client.cookies.get(COOKIE_NAME)
    client.post("/logout")
    client.cookies.set(COOKIE_NAME, token)
    assert client.get("/workouts/current").status_code == 401


def test_me_for_user_that_does_not_exist(client):
    # A real, signed token, but for an account that isn't there
    client.cookies.set(COOKIE_NAME, create_access_token(999, 0))
    response = client.get("/me")
    assert response.status_code == 401


def test_exercises_require_login(client):
    response = client.get("/exercises")
    assert response.status_code == 401


def find_exercise(client, name):
    """The test database is seeded from the library, so ids are looked up by name."""
    exercises = client.get("/exercises").json()
    return next(exercise for exercise in exercises if exercise["name"] == name)


def test_exercise_list_leaves_out_details(client):
    log_in(client)
    squat = find_exercise(client, "Barbell Squat")
    assert squat["primary_muscle"] == "quadriceps"
    assert "instructions" not in squat
    assert "secondary_muscles" not in squat


def test_exercise_details(client):
    log_in(client)
    squat = find_exercise(client, "Barbell Squat")
    response = client.get(f"/exercises/{squat['id']}")
    assert response.status_code == 200
    details = response.json()
    assert details["name"] == "Barbell Squat"
    assert details["secondary_muscles"] == [
        "calves",
        "glutes",
        "hamstrings",
        "lower back",
    ]
    assert details["level"] == "beginner"
    assert len(details["instructions"]) == 6


def test_unknown_exercise_details(client):
    log_in(client)
    response = client.get("/exercises/99999")
    assert response.status_code == 404


def test_exercise_details_require_login(client):
    response = client.get("/exercises/1")
    assert response.status_code == 401


def test_workouts_require_login(client):
    assert client.post("/workouts").status_code == 401
    assert client.get("/workouts/current").status_code == 401


def test_no_current_workout_at_first(client):
    log_in(client)
    response = client.get("/workouts/current")
    assert response.status_code == 200
    assert response.json() is None


def test_start_workout(client):
    log_in(client)
    response = client.post("/workouts")
    assert response.status_code == 201
    assert response.json()["ended_at"] is None
    # Marked as UTC, so the browser converts it to local time correctly
    assert response.json()["started_at"].endswith(("Z", "+00:00"))
    assert client.get("/workouts/current").json()["id"] == response.json()["id"]


def test_cannot_start_two_workouts(client):
    log_in(client)
    client.post("/workouts")
    assert client.post("/workouts").status_code == 409


def test_end_workout(client):
    log_in(client)
    workout_id = client.post("/workouts").json()["id"]
    response = client.post(f"/workouts/{workout_id}/end")
    assert response.status_code == 200
    assert response.json()["ended_at"] is not None
    assert client.get("/workouts/current").json() is None


def test_cannot_end_workout_twice(client):
    log_in(client)
    workout_id = client.post("/workouts").json()["id"]
    client.post(f"/workouts/{workout_id}/end")
    assert client.post(f"/workouts/{workout_id}/end").status_code == 409


def test_cannot_end_someone_elses_workout(client):
    log_in(client, "first@example.com")
    workout_id = client.post("/workouts").json()["id"]
    log_in(client, "second@example.com")
    assert client.post(f"/workouts/{workout_id}/end").status_code == 404


def test_first_set_starts_a_workout(client):
    log_in(client)
    created = client.post("/sets", json=VALID_SET).json()
    current = client.get("/workouts/current").json()
    assert current is not None
    assert created["workout_id"] == current["id"]


def test_sets_join_the_running_workout(client):
    log_in(client)
    workout_id = client.post("/workouts").json()["id"]
    first = client.post("/sets", json=VALID_SET).json()
    second = client.post("/sets", json=VALID_SET).json()
    assert first["workout_id"] == workout_id
    assert second["workout_id"] == workout_id


def test_set_after_ending_starts_a_new_workout(client):
    log_in(client)
    old_id = client.post("/workouts").json()["id"]
    client.post(f"/workouts/{old_id}/end")
    created = client.post("/sets", json=VALID_SET).json()
    assert created["workout_id"] != old_id


def test_new_workout_is_a_normal_day(client):
    log_in(client)
    assert client.post("/workouts").json()["readiness"] is None


def test_mark_how_the_day_feels(client):
    log_in(client)
    workout_id = client.post("/workouts").json()["id"]
    response = client.patch(f"/workouts/{workout_id}", json={"readiness": "tired"})
    assert response.status_code == 200
    assert response.json()["readiness"] == "tired"
    assert client.get("/workouts/current").json()["readiness"] == "tired"


def test_clear_the_mark(client):
    log_in(client)
    workout_id = client.post("/workouts").json()["id"]
    client.patch(f"/workouts/{workout_id}", json={"readiness": "sick"})
    response = client.patch(f"/workouts/{workout_id}", json={"readiness": None})
    assert response.json()["readiness"] is None


def test_an_injury_is_not_a_readiness_mark(client):
    # Where it hurts is marked in /injuries, and the day's mark is only tired or sick
    log_in(client)
    workout_id = client.post("/workouts").json()["id"]
    response = client.patch(f"/workouts/{workout_id}", json={"readiness": "injured"})
    assert response.status_code == 422


def test_reject_unknown_readiness(client):
    log_in(client)
    workout_id = client.post("/workouts").json()["id"]
    response = client.patch(f"/workouts/{workout_id}", json={"readiness": "happy"})
    assert response.status_code == 422


def test_cannot_mark_someone_elses_workout(client):
    log_in(client, "first@example.com")
    workout_id = client.post("/workouts").json()["id"]
    log_in(client, "second@example.com")
    response = client.patch(f"/workouts/{workout_id}", json={"readiness": "tired"})
    assert response.status_code == 404


# --- Forgotten workouts ---


def go_back_in_time(minutes):
    """Moves every workout and set back by this many minutes, as if they happened earlier.

    Reaches the test database through the same override the app uses.
    """
    session = next(app.dependency_overrides[get_session]())
    for workout in session.exec(select(Workout)).all():
        workout.started_at -= timedelta(minutes=minutes)
        if workout.last_seen_at is not None:
            workout.last_seen_at -= timedelta(minutes=minutes)
        session.add(workout)
    for workout_set in session.exec(select(WorkoutSet)).all():
        workout_set.created_at -= timedelta(minutes=minutes)
        session.add(workout_set)
    session.commit()


def as_time(text):
    """A time from a JSON reply, in UTC, so two replies can be compared."""
    moment = datetime.fromisoformat(text)
    return moment if moment.tzinfo is not None else moment.replace(tzinfo=timezone.utc)


def test_set_has_a_time(client):
    log_in(client)
    before = datetime.now(timezone.utc)
    response = client.post("/sets", json=VALID_SET)
    assert before <= as_time(response.json()["created_at"]) <= datetime.now(timezone.utc)


def test_workout_stays_open_until_90_minutes_after_last_set(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    # Just before the limit it is still running (an hour of cardio isn't logged as sets)
    go_back_in_time(89)
    assert client.get("/workouts/current").json() is not None


def test_forgotten_workout_ends_at_its_last_set(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    go_back_in_time(91)
    assert client.get("/workouts/current").json() is None
    last_set_at = as_time(client.get("/sets").json()[0]["created_at"])
    session = next(app.dependency_overrides[get_session]())
    workout = session.get(Workout, 1)
    assert as_time(workout.ended_at.isoformat()) == last_set_at


def test_forgotten_workout_without_sets_counts_from_start(client):
    log_in(client)
    client.post("/workouts")
    go_back_in_time(91)
    assert client.get("/workouts/current").json() is None


def test_set_after_forgotten_workout_starts_a_new_one(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    go_back_in_time(91)
    response = client.post("/sets", json=VALID_SET)
    assert response.json()["workout_id"] == 2


def test_end_at_last_set(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    go_back_in_time(25)
    last_set_at = as_time(client.get("/sets").json()[0]["created_at"])
    response = client.post("/workouts/1/end?at_last_set=true")
    assert response.status_code == 200
    assert as_time(response.json()["ended_at"]) == last_set_at


def test_plain_end_is_now(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    go_back_in_time(25)
    before = datetime.now(timezone.utc)
    response = client.post("/workouts/1/end")
    assert as_time(response.json()["ended_at"]) >= before


def test_a_year_that_overflows_is_refused(client):
    log_in(client)
    for since in ("0001-01-01T00:00:00+14:00", "9999-12-31T23:59:59-12:00"):
        assert client.get("/workouts", params={"since": since}).status_code == 422, since


def test_two_sign_ups_with_one_email_at_once(client, monkeypatch):
    real_hash = users.hash_password

    def hash_while_the_other_signs_up(password):
        """Hashing is the slow part, so this is where a second tap gets in."""
        monkeypatch.setattr(users, "hash_password", real_hash)
        assert client.post("/users", json=VALID_USER).status_code == 201
        return real_hash(password)

    monkeypatch.setattr(users, "hash_password", hash_while_the_other_signs_up)
    assert client.post("/users", json=VALID_USER).status_code == 409


def test_list_workouts_since(client):
    log_in(client)
    client.post("/workouts")
    client.post("/workouts/1/end")
    client.post("/workouts")
    go_back_in_time(60 * 24 * 10)
    client.post("/workouts/2/end")
    client.post("/workouts")
    client.post("/sets", json=VALID_SET)
    since = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()
    response = client.get("/workouts", params={"since": since})
    assert response.status_code == 200
    assert [workout["id"] for workout in response.json()] == [3]


def test_list_workouts_leaves_out_a_workout_with_nothing_in_it(client):
    log_in(client)
    client.post("/workouts")
    since = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()
    assert client.get("/workouts", params={"since": since}).json() == []


def test_list_workouts_only_mine(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    client.cookies.clear()
    log_in(client, email="other@example.com")
    since = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()
    assert client.get("/workouts", params={"since": since}).json() == []


# --- Personal records ---


def add_set(client, weight, reps, exercise_id=1):
    return client.post("/sets", json={"exercise_id": exercise_id, "weight_kg": weight, "reps": reps}).json()


def test_first_set_is_not_a_record(client):
    log_in(client)
    assert add_set(client, 100, 5)["is_record"] is False


def test_heavier_weight_is_a_record(client):
    log_in(client)
    add_set(client, 95, 5)
    assert add_set(client, 100, 1)["is_record"] is True


def test_same_top_weight_more_reps_is_a_record(client):
    log_in(client)
    add_set(client, 100, 3)
    assert add_set(client, 100, 5)["is_record"] is True


def test_not_better_is_not_a_record(client):
    log_in(client)
    add_set(client, 100, 5)
    assert add_set(client, 100, 5)["is_record"] is False
    assert add_set(client, 90, 12)["is_record"] is False


def test_more_reps_below_the_top_weight_is_not_a_record(client):
    log_in(client)
    add_set(client, 100, 3)
    add_set(client, 80, 6)
    assert add_set(client, 80, 7)["is_record"] is False


def test_new_lighter_weight_is_not_a_record(client):
    log_in(client)
    add_set(client, 100, 3)
    assert add_set(client, 70, 10)["is_record"] is False


def test_bodyweight_more_reps_is_a_record(client):
    log_in(client)
    add_set(client, 0, 10)
    assert add_set(client, 0, 12)["is_record"] is True


def test_records_are_per_exercise(client):
    log_in(client)
    add_set(client, 100, 5, exercise_id=1)
    assert add_set(client, 120, 5, exercise_id=2)["is_record"] is False


def test_sets_come_back_in_the_order_they_were_saved(client):
    log_in(client)
    for reps in (5, 4, 3):
        client.post("/sets", json={**VALID_SET, "reps": reps})
    assert [item["reps"] for item in client.get("/sets").json()] == [5, 4, 3]


def test_two_requests_at_once_share_one_running_workout(client, monkeypatch):
    """Simulates a race: the check says "nothing is running" although another request just started one."""
    log_in(client)
    first = client.post("/workouts").json()
    real_find = workouts.find_active_workout
    answers = iter([None])
    # The first call (the check) misses the running workout, like a request that checked a moment too early
    monkeypatch.setattr(workouts, "find_active_workout", lambda session, user: next(answers, None) or real_find(session, user))
    response = client.post("/sets", json=VALID_SET)
    assert response.status_code == 201
    assert response.json()["workout_id"] == first["id"]
    assert len(client.get("/workouts", params={"since": "2000-01-01T00:00:00Z"}).json()) == 1


def test_api_docs_are_closed_on_a_deployed_server():
    assert main.docs_settings(secure=True) == {"docs_url": None, "redoc_url": None, "openapi_url": None}
    assert main.docs_settings(secure=False) == {}


def test_same_client_id_saves_the_set_once(client):
    log_in(client)
    body = {**VALID_SET, "client_id": "tap-0001-abcdef"}
    first = client.post("/sets", json=body)
    second = client.post("/sets", json=body)
    assert first.status_code == 201
    # The retry gets the set that was saved the first time, not a second one
    assert second.status_code == 200
    assert second.json()["id"] == first.json()["id"]
    assert len(client.get("/sets").json()) == 1


def test_different_client_ids_are_different_sets(client):
    log_in(client)
    client.post("/sets", json={**VALID_SET, "client_id": "tap-0001-abcdef"})
    client.post("/sets", json={**VALID_SET, "client_id": "tap-0002-abcdef"})
    assert len(client.get("/sets").json()) == 2


def test_sets_without_client_id_still_work_twice(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    client.post("/sets", json=VALID_SET)
    assert len(client.get("/sets").json()) == 2


def test_another_user_cannot_reuse_my_client_id(client):
    log_in(client, "a@example.com")
    mine = client.post("/sets", json={**VALID_SET, "client_id": "tap-0001-abcdef"}).json()
    client.post("/logout")
    log_in(client, "b@example.com")
    theirs = client.post("/sets", json={**VALID_SET, "client_id": "tap-0001-abcdef"}).json()
    # Same id from someone else is a new set for them, and never shows them mine
    assert theirs["id"] != mine["id"]
    assert len(client.get("/sets").json()) == 1


def test_still_training_keeps_the_workout_open(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    go_back_in_time(80)
    assert client.post("/workouts/current/ping").status_code == 204
    # 80 minutes quiet would be 10 minutes from the limit, and the ping restarts the count from now
    go_back_in_time(60)
    assert client.get("/workouts/current").json() is not None


def test_workout_ends_after_five_hours_even_with_pings(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    last_set_at = as_time(client.get("/sets").json()[0]["created_at"])
    # Pressed "Still training" a moment ago, but the workout started more than 5 hours ago
    client.post("/workouts/current/ping")
    go_back_in_time(301)
    assert client.get("/workouts/current").json() is None
    session = next(app.dependency_overrides[get_session]())
    workout = session.get(Workout, 1)
    # Ends at the last set (moved back with everything else), not now
    assert as_time(workout.ended_at.isoformat()) == last_set_at - timedelta(minutes=301)


def test_workout_still_running_just_under_five_hours(client):
    log_in(client)
    client.post("/workouts")
    # A set every 80 minutes, so it is never forgotten: 240 minutes in, then 59 quiet ones
    for _ in range(3):
        go_back_in_time(80)
        client.post("/sets", json=VALID_SET)
    go_back_in_time(59)
    current = client.get("/workouts/current").json()
    assert current is not None and current["id"] == 1


def test_without_a_ping_the_same_workout_is_forgotten(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    go_back_in_time(140)
    assert client.get("/workouts/current").json() is None


def test_ping_without_a_running_workout(client):
    log_in(client)
    assert client.post("/workouts/current/ping").status_code == 404


def test_ping_requires_login(client):
    assert client.post("/workouts/current/ping").status_code == 401


def test_big_replies_are_compressed(client):
    log_in(client)
    assert client.get("/exercises").headers["content-encoding"] == "gzip"
    # A tiny reply is not worth compressing
    assert "content-encoding" not in client.get("/").headers
def test_exercise_library_may_be_cached_by_the_browser(client):
    log_in(client)
    for path in ("/exercises", "/exercises/1"):
        assert client.get(path).headers["cache-control"] == "private, max-age=3600"
    # Personal data must never be cached
    assert "cache-control" not in client.get("/sets").headers
def test_listing_sets_sends_the_same_queries_for_one_set_or_many(client):
    # An N+1 bug does one extra query per row, so the count would grow with the rows
    log_in(client)
    client.post("/workouts")
    client.post("/sets", json=VALID_SET)
    with_one = count_queries(client, "/sets")
    for _ in range(11):
        client.post("/sets", json=VALID_SET)
    assert count_queries(client, "/sets") == with_one


def test_listing_workouts_sends_the_same_queries_for_one_workout_or_many(client):
    log_in(client)
    since = "2000-01-01T00:00:00Z"
    client.post("/workouts")
    with_one = count_queries(client, "/workouts", since=since)
    for _ in range(6):
        running = client.get("/workouts/current").json()
        client.post(f"/workouts/{running['id']}/end")
        client.post("/workouts")
    assert count_queries(client, "/workouts", since=since) == with_one


def test_api_replies_carry_security_headers(client):
    response = client.get("/exercises")
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["X-Frame-Options"] == "DENY"
    assert response.headers["Referrer-Policy"] == "no-referrer"


def old_hash(password="mypassword1"):
    """A hash as it was made before the settings got lighter."""
    return PasswordHash.recommended().hash(password)


def test_login_replaces_an_old_hash_and_the_password_still_works(client):
    client.post("/users", json=VALID_USER)
    with next(app.dependency_overrides[get_session]()) as session:
        user = session.exec(select(User)).one()
        user.hashed_password = old_hash()
        session.add(user)
        session.commit()
    login = {"email": VALID_USER["email"], "password": "mypassword1"}
    assert client.post("/login", json=login).status_code == 200
    with next(app.dependency_overrides[get_session]()) as session:
        upgraded = session.exec(select(User)).one().hashed_password
    assert "m=19456,t=2,p=1" in upgraded and not needs_upgrade(upgraded)
    assert client.post("/login", json=login).status_code == 200


def test_a_wrong_password_never_replaces_the_hash(client):
    client.post("/users", json=VALID_USER)
    before = old_hash()
    with next(app.dependency_overrides[get_session]()) as session:
        user = session.exec(select(User)).one()
        user.hashed_password = before
        session.add(user)
        session.commit()
    client.post("/login", json={"email": VALID_USER["email"], "password": "wrong-password-1"})
    with next(app.dependency_overrides[get_session]()) as session:
        assert session.exec(select(User)).one().hashed_password == before
