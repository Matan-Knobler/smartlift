import jwt

from config import SECRET_KEY
from security import ALGORITHM, create_access_token, hash_password, verify_password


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
    token = create_access_token(42)
    payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    assert payload["sub"] == "42"