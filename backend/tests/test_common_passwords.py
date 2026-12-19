import logging

import pytest

from common_passwords import COMMON_PASSWORDS, is_common_password
from tests.helpers import VALID_USER


@pytest.mark.parametrize("password", ["password123", "Password123", "12345678", "QWERTYUIOP"])
def test_a_common_password_is_refused_at_sign_up(client, password):
    answer = client.post("/users", json={**VALID_USER, "password": password})
    assert answer.status_code == 422
    assert "too common" in answer.text


def test_an_uncommon_password_is_accepted(client):
    assert client.post("/users", json=VALID_USER).status_code == 201


def test_every_entry_is_lowercase_and_long_enough():
    assert all(word == word.casefold() and len(word) >= 8 for word in COMMON_PASSWORDS)
    assert is_common_password("PaSsWoRd123")


def test_login_with_an_old_weak_password_still_works(client):
    # Only sign-up checks the list, so nobody is locked out of an account made earlier
    from database import get_session
    from models import User
    from security import hash_password

    session = next(client.app.dependency_overrides[get_session]())
    session.add(User(email="old@example.com", hashed_password=hash_password("password123"), role="trainee"))
    session.commit()
    assert client.post("/login", json={"email": "old@example.com", "password": "password123"}).status_code == 200


def test_a_failed_login_is_logged_without_the_password_or_full_email(client, caplog):
    client.post("/users", json=VALID_USER)
    with caplog.at_level(logging.WARNING, logger="smartlift.auth"):
        client.post("/login", json={"email": "matan@example.com", "password": "wrongpass1"})
    assert "login failed" in caplog.text
    assert "m***@example.com" in caplog.text
    assert "wrongpass1" not in caplog.text
    assert "matan@example.com" not in caplog.text


def test_a_blocked_login_is_logged(client, caplog):
    client.post("/users", json=VALID_USER)
    for _ in range(5):
        client.post("/login", json={"email": "matan@example.com", "password": "wrongpass1"})
    with caplog.at_level(logging.WARNING, logger="smartlift.auth"):
        assert client.post("/login", json={"email": "matan@example.com", "password": "wrongpass1"}).status_code == 429
    assert "login blocked" in caplog.text
