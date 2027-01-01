"""Opening an account with an emailed code: nobody can learn from sign-up whether an email has an account."""

from datetime import timedelta

import pytest
from sqlmodel import select, update

import limits
import mailer
from models import SignUpCode
from routers import sign_up_code
from test_password_reset import in_database, wrong

EMAIL = "matan@example.com"
PASSWORD = "lift-test-pass-9"


@pytest.fixture
def mailbox(monkeypatch):
    """Turns the code on. What would have been emailed: (kind, email, code or None)."""
    letters = []
    monkeypatch.setattr(sign_up_code, "SIGNUP_EMAIL_CODE", True)
    monkeypatch.setattr(mailer, "is_on", lambda: True)
    monkeypatch.setattr(mailer, "send_signup_code", lambda email, code, language: letters.append(("signup", email, code)))
    monkeypatch.setattr(mailer, "send_already_registered", lambda email, language: letters.append(("exists", email, None)))
    return letters


def ask(client, email=EMAIL, password=PASSWORD):
    return client.post("/signup-code", json={"email": email, "password": password, "language": "he"})


def sign_up(client, request_id=None, code=None, email=EMAIL):
    extra = {} if code is None else {"request_id": request_id, "code": code}
    return client.post("/users", json={"email": email, "password": PASSWORD, "role": "trainee", **extra})


def create(client, mailbox, email=EMAIL):
    request_id = ask(client, email).json()["request_id"]
    assert sign_up(client, request_id, mailbox[-1][2], email).status_code == 201


def test_the_whole_way(client, mailbox):
    asked = ask(client, "Matan@Example.com")
    assert asked.status_code == 202
    [(kind, email, code)] = mailbox
    assert (kind, email) == ("signup", EMAIL) and len(code) == 8
    assert sign_up(client, asked.json()["request_id"], code).status_code == 201
    assert client.post("/login", json={"email": EMAIL, "password": PASSWORD}).status_code == 200


def test_without_a_code_no_account_is_opened(client, mailbox):
    assert sign_up(client).status_code == 400


def test_a_taken_email_looks_like_a_free_one(client, mailbox):
    create(client, mailbox)
    mailbox.clear()
    taken, free = ask(client), ask(client, "new@example.com")
    assert taken.status_code == free.status_code == 202
    assert taken.json().keys() == free.json().keys()
    assert [(kind, email) for kind, email, _ in mailbox] == [("exists", EMAIL), ("signup", "new@example.com")]
    # Guessing on both is answered alike, and never with "taken"
    for email, request_id in ((EMAIL, taken.json()["request_id"]), ("new@example.com", free.json()["request_id"])):
        answer = sign_up(client, request_id, "00000000", email)
        assert (answer.status_code, answer.json()["detail"]) == (400, "This code is wrong or no longer works")


def test_a_code_opens_only_its_own_email(client, mailbox):
    request_id = ask(client).json()["request_id"]
    assert sign_up(client, request_id, mailbox[-1][2], "someone@example.com").status_code == 400


def test_five_wrong_tries_close_the_code(client, mailbox):
    request_id = ask(client).json()["request_id"]
    code = mailbox[-1][2]
    for _ in range(5):
        assert sign_up(client, request_id, wrong(code)).status_code == 400
    assert sign_up(client, request_id, code).status_code == 400


def test_an_old_code_is_refused(client, mailbox):
    request_id = ask(client).json()["request_id"]

    def age(session):
        row = session.exec(select(SignUpCode)).one()
        session.exec(update(SignUpCode).values(created_at=row.created_at - timedelta(minutes=31)))

    in_database(age)
    assert sign_up(client, request_id, mailbox[-1][2]).status_code == 400


def test_one_address_gets_three_letters_a_day(client, mailbox):
    answers = [ask(client) for _ in range(5)]
    assert [answer.status_code for answer in answers] == [202] * 5
    assert len(mailbox) == limits.SIGNUP_CODES_PER_EMAIL


def test_the_site_stops_at_its_share_of_gmail(client, mailbox, monkeypatch):
    monkeypatch.setattr(sign_up_code, "SIGNUP_CODES_PER_DAY", 2)
    assert [ask(client, f"a{i}@example.com").status_code for i in range(3)] == [202, 202, 429]


def test_a_common_password_is_refused_before_the_email(client, mailbox):
    assert ask(client, password="password123").status_code == 422
    assert mailbox == []


def test_off_by_default(client):
    assert ask(client).status_code == 501
    assert sign_up(client).status_code == 201
