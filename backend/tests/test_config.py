import pytest

from config import check_secret_key


def test_short_key_is_refused():
    with pytest.raises(RuntimeError):
        check_secret_key("change-me")


def test_example_placeholder_is_refused():
    with pytest.raises(RuntimeError):
        check_secret_key("paste-the-generated-key-here")


def test_long_key_is_accepted():
    key = "a" * 32
    assert check_secret_key(key) == key
