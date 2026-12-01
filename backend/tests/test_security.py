from security import hash_password


def test_hash_is_not_the_password():
    hashed = hash_password("mypassword1")
    assert hashed != "mypassword1"
    assert hashed.startswith("$argon2id$")


def test_same_password_gets_different_hashes():
    # A random salt each time, so equal passwords can't be spotted in the database
    assert hash_password("mypassword1") != hash_password("mypassword1")