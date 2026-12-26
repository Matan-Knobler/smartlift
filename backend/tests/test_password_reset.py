"""Choosing a new password by email: who gets a link, how long it works, and what it changes."""

import io
from datetime import timedelta

import pytest
from sqlmodel import Session, select, update

import limits
import mailer
import password_reset
from database import get_session
from helpers import log_in
from main import app
from models import PasswordReset

EMAIL = "matan@example.com"
NEW = "a-brand-new-one-7"


@pytest.fixture
def mailbox(monkeypatch):
    """What would have been emailed, as (email, token, language)."""
    letters = []
    monkeypatch.setattr(mailer, "is_on", lambda: True)
    monkeypatch.setattr(mailer, "send_reset_link", lambda *letter: letters.append(letter))
    return letters


def ask(client, email=EMAIL, **more):
    return client.post("/password-reset", json={"email": email, **more})


def confirm(client, token, password=NEW):
    return client.post("/password-reset/confirm", json={"token": token, "new_password": password})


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
    assert ask(client, "Matan@Example.com", language="en").status_code == 202
    [(email, token, language)] = mailbox
    assert (email, language) == (EMAIL, "en")
    assert confirm(client, token).status_code == 204
    # The device that was logged in is out, the old password is dead and the new one works
    assert client.get("/me").status_code == 401
    assert login(client, "mypassword1") == 401
    assert login(client, NEW) == 200


def test_an_unknown_email_gets_the_same_answer_and_no_letter(client, mailbox):
    log_in(client)
    known, unknown = ask(client), ask(client, "nobody@example.com")
    assert (known.status_code, known.content) == (unknown.status_code, unknown.content)
    assert len(mailbox) == 1


def test_a_link_works_once(client, mailbox):
    log_in(client)
    ask(client)
    token = mailbox[0][1]
    assert confirm(client, token).status_code == 204
    assert confirm(client, token, "another-one-88").status_code == 400
    assert login(client, NEW) == 200


def test_using_one_link_closes_the_others(client, mailbox):
    log_in(client)
    ask(client)
    ask(client)
    assert confirm(client, mailbox[1][1]).status_code == 204
    assert confirm(client, mailbox[0][1]).status_code == 400


def test_changing_the_password_closes_an_open_link(client, mailbox):
    log_in(client)
    ask(client)
    client.post("/me/password", json={"current_password": "mypassword1", "new_password": "changed-inside-5"})
    assert confirm(client, mailbox[0][1]).status_code == 400


def test_an_old_link_is_refused(client, mailbox):
    log_in(client)
    ask(client)
    made = in_database(lambda session: session.exec(select(PasswordReset.created_at)).one())
    earlier = made - password_reset.LINK_LIFETIME - timedelta(seconds=1)
    in_database(lambda session: session.exec(update(PasswordReset).values(created_at=earlier)))
    assert confirm(client, mailbox[0][1]).status_code == 400
    assert login(client, "mypassword1") == 200


@pytest.mark.parametrize("token", ["", "x", "x" * 43, "א" * 20])
def test_a_made_up_token_is_refused(client, mailbox, token):
    log_in(client)
    ask(client)
    assert confirm(client, token).status_code == 400


@pytest.mark.parametrize("password", ["short", "password123"])
def test_a_bad_password_does_not_use_the_link_up(client, mailbox, password):
    log_in(client)
    ask(client)
    assert confirm(client, mailbox[0][1], password).status_code == 422
    assert confirm(client, mailbox[0][1]).status_code == 204


def test_the_database_does_not_hold_the_token(client, mailbox):
    log_in(client)
    ask(client)
    saved = in_database(lambda session: session.exec(select(PasswordReset.token_hash)).one())
    assert mailbox[0][1] not in saved


def test_one_mailbox_cannot_be_flooded(client, mailbox):
    log_in(client)
    answers = {ask(client).status_code for _ in range(limits.RESET_EMAILS_PER_USER + 2)}
    # Still the same answer, so the limit doesn't tell that the account exists
    assert answers == {202}
    assert len(mailbox) == limits.RESET_EMAILS_PER_USER


def test_using_a_link_does_not_give_more_emails(client, mailbox):
    log_in(client)
    for _ in range(limits.RESET_EMAILS_PER_USER):
        ask(client)
    confirm(client, mailbox[-1][1])
    ask(client)
    assert len(mailbox) == limits.RESET_EMAILS_PER_USER


def test_the_whole_site_has_a_daily_limit(client, mailbox, monkeypatch):
    monkeypatch.setattr(limits, "RESET_EMAILS_PER_DAY", 1)
    log_in(client)
    ask(client)
    assert ask(client, "nobody@example.com").status_code == 429


def test_links_from_before_today_are_cleaned_up(client, mailbox):
    log_in(client)
    ask(client)
    made = in_database(lambda session: session.exec(select(PasswordReset.created_at)).one())
    in_database(lambda session: session.exec(update(PasswordReset).values(created_at=made - timedelta(days=2))))
    ask(client)
    assert len(in_database(lambda session: session.exec(select(PasswordReset.id)).all())) == 1


def test_an_account_with_a_link_can_be_deleted(client, mailbox):
    log_in(client)
    ask(client)
    assert client.post("/me/delete", json={"password": "mypassword1"}).status_code == 204
    assert confirm(client, mailbox[0][1]).status_code == 400


def test_without_a_mailer_it_says_so(client, monkeypatch):
    monkeypatch.setattr(mailer, "MAIL_URL", "")
    assert ask(client).status_code == 501


@pytest.mark.parametrize(("answer", "sent"), [(b"sent", True), (b"refused", False), (b"<html>error", False)])
def test_only_the_scripts_own_word_counts_as_sent(monkeypatch, answer, sent):
    monkeypatch.setattr(mailer, "MAIL_URL", "http://localhost:1")
    monkeypatch.setattr(mailer, "urlopen", lambda *args, **more: io.BytesIO(answer))
    assert mailer.send_reset_link(EMAIL, "token", "he") is sent


@pytest.mark.parametrize("address", ["http://localhost:1", "not an address"])
def test_a_mailer_that_is_down_does_not_crash_or_log_secrets(monkeypatch, caplog, address):
    monkeypatch.setattr(mailer, "MAIL_URL", address)
    monkeypatch.setattr(mailer, "MAIL_SECRET", "the-secret")
    assert mailer.send_reset_link(EMAIL, "the-token", "he") is False
    assert "reset email failed" in caplog.text
    assert not any(word in caplog.text for word in ("the-secret", "the-token", EMAIL, address))
