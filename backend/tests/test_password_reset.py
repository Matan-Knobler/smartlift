"""Choosing a new password by email: who gets a code, how long it works, and what it changes."""

import io
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select, update

import limits
import mailer
from routers import password_reset
from database import get_session
from helpers import VALID_USER, log_in
from known_device import is_known
from main import app
from models import PasswordReset

EMAIL = "matan@example.com"
NEW = "a-brand-new-one-7"


@pytest.fixture
def mailbox(monkeypatch):
    """What would have been emailed, as (email, code, language)."""
    letters = []
    monkeypatch.setattr(mailer, "is_on", lambda: True)
    monkeypatch.setattr(mailer, "send_reset_code", lambda *letter: letters.append(letter))
    return letters


def ask(client, email=EMAIL, **more):
    return client.post("/password-reset", json={"email": email, **more})


def ask_id(client, email=EMAIL) -> str:
    return ask(client, email).json()["request_id"]


def confirm(client, request_id, code, password=NEW):
    return client.post("/password-reset/confirm", json={"request_id": request_id, "code": code, "new_password": password})


def wrong(code: str) -> str:
    return f"{(int(code) + 1) % 10**8:08}"


def forget_device(client):
    """From here on the client is a stranger's browser."""
    client.cookies.clear()


def login(client, password, email=EMAIL):
    return client.post("/login", json={"email": email, "password": password}).status_code


def in_database(work):
    sessions = app.dependency_overrides[get_session]()
    session: Session = next(sessions)
    result = work(session)
    session.commit()
    sessions.close()
    return result


def test_the_whole_way(client, mailbox):
    log_in(client)
    asked = ask(client, "Matan@Example.com", language="en")
    assert asked.status_code == 202
    [(email, code, language)] = mailbox
    assert (email, language) == (EMAIL, "en")
    assert len(code) == 8 and code.isdigit()
    assert confirm(client, asked.json()["request_id"], code).status_code == 204
    # The device that was logged in is out, the old password is dead and the new one works
    assert client.get("/me").status_code == 401
    assert login(client, "mypassword1") == 401
    assert login(client, NEW) == 200


def test_a_code_keeps_the_zeros_at_its_start(client, mailbox, monkeypatch):
    monkeypatch.setattr(password_reset.secrets, "randbelow", lambda limit: 42)
    log_in(client)
    request_id = ask_id(client)
    assert mailbox[0][1] == "00000042"
    assert confirm(client, request_id, "00000042").status_code == 204


def test_an_unknown_email_cannot_be_told_from_a_known_one(client, mailbox):
    log_in(client)
    known, unknown = ask(client), ask(client, "nobody@example.com")
    assert known.status_code == unknown.status_code
    known, unknown = known.json(), unknown.json()
    assert known.keys() == unknown.keys() and len(known["request_id"]) == len(unknown["request_id"])
    assert len(mailbox) == 1
    # Neither can trying a code
    code = wrong(mailbox[0][1])
    first, second = confirm(client, known["request_id"], code), confirm(client, unknown["request_id"], code)
    assert (first.status_code, first.content) == (second.status_code, second.content)


def test_a_code_works_once(client, mailbox):
    log_in(client)
    request_id = ask_id(client)
    code = mailbox[0][1]
    assert confirm(client, request_id, code).status_code == 204
    assert confirm(client, request_id, code, "another-one-88").status_code == 400
    assert login(client, NEW) == 200


def test_a_code_works_only_where_it_was_asked_for(client, mailbox):
    log_in(client)
    mine, strangers = ask_id(client), ask_id(client)
    assert confirm(client, strangers, mailbox[0][1]).status_code == 400
    assert confirm(client, "x" * 43, mailbox[0][1]).status_code == 400
    assert confirm(client, mine, mailbox[0][1]).status_code == 204


def test_a_typing_mistake_can_be_fixed(client, mailbox):
    log_in(client)
    request_id = ask_id(client)
    code = mailbox[0][1]
    for _ in range(password_reset.ATTEMPTS - 1):
        assert confirm(client, request_id, wrong(code)).status_code == 400
    assert confirm(client, request_id, code).status_code == 204


def test_after_too_many_guesses_even_the_right_code_is_refused(client, mailbox):
    log_in(client)
    request_id = ask_id(client)
    code = mailbox[0][1]
    for _ in range(password_reset.ATTEMPTS):
        assert confirm(client, request_id, wrong(code)).status_code == 400
    assert confirm(client, request_id, code).status_code == 400
    assert login(client, "mypassword1") == 200


def test_using_one_code_closes_the_others(client, mailbox):
    log_in(client)
    first, second = ask_id(client), ask_id(client)
    assert confirm(client, second, mailbox[1][1]).status_code == 204
    assert confirm(client, first, mailbox[0][1]).status_code == 400


def test_changing_the_password_closes_an_open_code(client, mailbox):
    log_in(client)
    request_id = ask_id(client)
    client.post("/me/password", json={"current_password": "mypassword1", "new_password": "changed-inside-5"})
    assert confirm(client, request_id, mailbox[0][1]).status_code == 400


def test_an_old_code_is_refused(client, mailbox):
    log_in(client)
    request_id = ask_id(client)
    made = in_database(lambda session: session.exec(select(PasswordReset.created_at)).one())
    earlier = made - password_reset.CODE_LIFETIME - timedelta(seconds=1)
    in_database(lambda session: session.exec(update(PasswordReset).values(created_at=earlier)))
    assert confirm(client, request_id, mailbox[0][1]).status_code == 400
    assert login(client, "mypassword1") == 200


@pytest.mark.parametrize(("code", "password"), [
    ("", NEW), ("1234567", NEW), ("123456789", NEW), ("1234-5678", NEW), ("12345678\n", NEW), ("١٢٣٤٥٦٧٨", NEW),
    (None, "short"), (None, "password123"),
])
def test_what_is_not_a_code_or_a_good_password_does_not_use_an_attempt(client, mailbox, code, password):
    log_in(client)
    request_id = ask_id(client)
    right = mailbox[0][1]
    for _ in range(password_reset.ATTEMPTS):
        assert confirm(client, request_id, right if code is None else code, password).status_code == 422
    assert confirm(client, request_id, right).status_code == 204


def test_the_database_does_not_hold_the_secrets(client, mailbox):
    log_in(client)
    request_id = ask_id(client)
    row = in_database(lambda session: session.exec(select(PasswordReset)).one().model_dump())
    code = mailbox[0][1]
    assert request_id not in str(row) and code not in str(row)
    # The hash of the code alone would be found by trying all of them
    assert row["code_hash"] != password_reset.hash_secret(code)


def test_one_mailbox_cannot_be_flooded(client, mailbox):
    log_in(client)
    forget_device(client)
    answers = {ask(client).status_code for _ in range(limits.RESET_EMAILS_PER_USER + 2)}
    # Still the same answer, so the limit doesn't tell that the account exists
    assert answers == {202}
    assert len(mailbox) == limits.RESET_EMAILS_PER_USER


def test_using_a_code_does_not_give_more_emails(client, mailbox):
    log_in(client)
    forget_device(client)
    for _ in range(limits.RESET_EMAILS_PER_USER):
        request_id = ask_id(client)
    assert confirm(client, request_id, mailbox[-1][1]).status_code == 204
    ask(client)
    assert len(mailbox) == limits.RESET_EMAILS_PER_USER


def test_the_whole_site_has_a_daily_limit(client, mailbox, monkeypatch):
    monkeypatch.setattr(limits, "RESET_EMAILS_PER_DAY", 1)
    log_in(client)
    ask(client)
    assert ask(client, "nobody@example.com").status_code == 429


def test_codes_from_before_today_are_cleaned_up(client, mailbox):
    log_in(client)
    ask(client)
    made = in_database(lambda session: session.exec(select(PasswordReset.created_at)).one())
    in_database(lambda session: session.exec(update(PasswordReset).values(created_at=made - timedelta(days=2))))
    ask(client)
    assert len(in_database(lambda session: session.exec(select(PasswordReset.id)).all())) == 1


def test_an_account_with_a_code_can_be_deleted(client, mailbox):
    log_in(client)
    request_id = ask_id(client)
    assert client.post("/me/delete", json={"password": "mypassword1"}).status_code == 204
    assert confirm(client, request_id, mailbox[0][1]).status_code == 400


def test_without_a_mailer_it_says_so(client, monkeypatch):
    monkeypatch.setattr(mailer, "MAIL_URL", "")
    assert ask(client).status_code == 501


@pytest.mark.parametrize(("answer", "sent"), [(b"sent", True), (b"refused", False), (b"<html>error", False)])
def test_only_the_scripts_own_word_counts_as_sent(monkeypatch, answer, sent):
    monkeypatch.setattr(mailer, "MAIL_URL", "http://localhost:1")
    monkeypatch.setattr(mailer, "urlopen", lambda *args, **more: io.BytesIO(answer))
    assert mailer.send_reset_code(EMAIL, "12345678", "he") is sent


@pytest.mark.parametrize("address", ["http://localhost:1", "not an address"])
def test_a_mailer_that_is_down_does_not_crash_or_log_secrets(monkeypatch, caplog, address):
    monkeypatch.setattr(mailer, "MAIL_URL", address)
    monkeypatch.setattr(mailer, "MAIL_SECRET", "the-secret")
    assert mailer.send_reset_code(EMAIL, "12345678", "he") is False
    assert "reset email failed" in caplog.text
    assert not any(word in caplog.text for word in ("the-secret", "12345678", EMAIL, address))


def test_a_stranger_cannot_use_up_the_owners_emails(client, mailbox):
    log_in(client)
    stranger = TestClient(app)
    for _ in range(20):
        assert ask(stranger).status_code == 202
    assert len(mailbox) == limits.RESET_EMAILS_PER_USER
    # Forgot the password, so logged out. The browser still remembers
    client.post("/logout")
    request_id = ask_id(client)
    assert len(mailbox) == limits.RESET_EMAILS_PER_USER + 1
    assert confirm(client, request_id, mailbox[-1][1]).status_code == 204
    assert login(client, NEW) == 200


def test_strangers_cannot_use_up_the_whole_sites_emails(client, mailbox, monkeypatch):
    monkeypatch.setattr(limits, "RESET_EMAILS_PER_DAY", 1)
    monkeypatch.setattr(limits, "RESET_EMAILS_PER_DAY_KNOWN", 2)
    log_in(client)
    stranger = TestClient(app)
    assert [ask(stranger).status_code for _ in range(2)] == [202, 429]
    assert [ask(client).status_code for _ in range(2)] == [202, 429]


def test_a_known_browser_has_a_limit_too(client, mailbox):
    log_in(client)
    for _ in range(limits.RESET_EMAILS_PER_USER_KNOWN + 2):
        # Logging in again must not start the count over
        client.cookies.clear()
        login(client, "mypassword1")
        ask(client)
    assert len(mailbox) == limits.RESET_EMAILS_PER_USER_KNOWN


def test_a_known_browser_is_a_stranger_to_other_accounts(client, mailbox):
    log_in(client)
    attacker = TestClient(app)
    log_in(attacker, "attacker@example.com")
    for _ in range(limits.RESET_EMAILS_PER_USER + 2):
        ask(attacker)
    assert len(mailbox) == limits.RESET_EMAILS_PER_USER


@pytest.mark.parametrize("cookie", ["", "x", "0" * 64, "\u05d0".encode().decode("latin-1")])
def test_a_made_up_cookie_is_not_known(cookie):
    assert not is_known(cookie, EMAIL)
    assert not is_known(None, EMAIL)


def test_the_device_cookie_does_not_log_in(client):
    log_in(client)
    device = client.cookies["known_device"]
    assert EMAIL not in device
    stranger = TestClient(app)
    for name in ("known_device", "access_token"):
        stranger.cookies.set(name, device)
    assert stranger.get("/me").status_code == 401


def test_the_device_cookie_is_closed_to_scripts(client):
    client.post("/users", json=VALID_USER)
    answer = client.post("/login", json={"email": EMAIL, "password": "mypassword1"})
    [cookie] = [line for line in answer.headers.get_list("set-cookie") if line.startswith("known_device=")]
    assert "HttpOnly" in cookie and "SameSite=lax" in cookie


def test_someone_already_logged_in_is_remembered_when_the_site_opens(client):
    log_in(client)
    client.cookies.delete("known_device")
    client.get("/me")
    assert is_known(client.cookies["known_device"], EMAIL)
    # And not sent again on every visit
    assert "set-cookie" not in client.get("/me").headers


def test_the_demo_does_not_make_the_browser_forget_the_account(client):
    log_in(client)
    client.post("/logout")
    assert client.post("/demo", json={"language": "he", "today": date.today().isoformat()}).status_code == 201
    client.get("/me")
    assert is_known(client.cookies["known_device"], EMAIL)


def test_deleting_the_account_removes_the_device_cookie(client):
    log_in(client)
    client.post("/me/delete", json={"password": "mypassword1"})
    assert "known_device" not in client.cookies
