"""Signing up, logging in and out, and the login cookie."""

from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi.testclient import TestClient
from pwdlib import PasswordHash
from sqlmodel import select

from auth import COOKIE_NAME
from config import SECRET_KEY
from database import get_session
from routers import users
from helpers import VALID_USER, log_in
from login_limiter import MAX_FAILURES
from main import app
from models import User
from security import ALGORITHM, DUMMY_HASH, create_access_token, needs_upgrade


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


def test_two_sign_ups_with_one_email_at_once(client, monkeypatch):
    real_hash = users.hash_password

    def hash_while_the_other_signs_up(password):
        """Hashing is the slow part, so this is where a second tap gets in."""
        monkeypatch.setattr(users, "hash_password", real_hash)
        assert client.post("/users", json=VALID_USER).status_code == 201
        return real_hash(password)

    monkeypatch.setattr(users, "hash_password", hash_while_the_other_signs_up)
    assert client.post("/users", json=VALID_USER).status_code == 409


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
