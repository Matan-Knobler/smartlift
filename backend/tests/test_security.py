from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Lock
from time import sleep

import jwt

import security

from config import SECRET_KEY
from security import (
    ALGORITHM,
    DUMMY_HASH,
    create_access_token,
    hash_password,
    read_token,
    verify_password,
)


def test_hash_is_not_the_password():
    hashed = hash_password("mypassword1")
    assert hashed != "mypassword1"
    assert hashed.startswith("$argon2id$")


def test_same_password_gets_different_hashes():
    # A random salt each time, so equal passwords can't be spotted in the database
    assert hash_password("mypassword1") != hash_password("mypassword1")


def test_verify_correct_password():
    hashed = hash_password("mypassword1")
    assert verify_password("mypassword1", hashed)


def test_verify_wrong_password():
    hashed = hash_password("mypassword1")
    assert not verify_password("wrongpass1", hashed)


def test_token_holds_user_id():
    token = create_access_token(42, 3)
    payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    assert payload["sub"] == "42"
    assert payload["tv"] == 3


def test_read_token():
    assert read_token(create_access_token(42, 3)) == (42, 3)


def test_read_token_that_must_stay_valid():
    token = create_access_token(42, 3)
    assert read_token(token, valid_for=timedelta(days=29)) == (42, 3)
    assert read_token(token, valid_for=timedelta(days=31)) is None


def test_read_broken_token():
    assert read_token("not-a-token") is None


def test_dummy_hash_is_a_real_hash():
    # Same kind of hash as a user's, so checking against it takes as long
    assert DUMMY_HASH.startswith("$argon2id$")
    assert not verify_password("mypassword1", DUMMY_HASH)

def test_at_most_two_password_checks_run_at_once(monkeypatch):
    """Each one fills memory on purpose, and the server has little of it."""
    running, most = 0, 0
    counting = Lock()

    class SlowHash:
        def verify(self, password, hashed):
            nonlocal running, most
            with counting:
                running += 1
                most = max(most, running)
            sleep(0.02)
            with counting:
                running -= 1
            return True

    monkeypatch.setattr(security, "password_hash", SlowHash())
    with ThreadPoolExecutor(8) as pool:
        assert all(pool.map(lambda _: security.verify_password("a", "b"), range(8)))
    assert most == 2
