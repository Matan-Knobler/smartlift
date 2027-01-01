"""Limits against filling the database or the server's memory: daily counts and the size of a request."""

from datetime import datetime, timedelta, timezone

import pytest
from sqlmodel import update

import limits
from routers import notes
from routers import programs
from routers import workouts
from database import get_session
from models import CoachNote, Program
from helpers import VALID_PROGRAM, VALID_SET, VALID_USER, log_in
from test_programs import browser, dana, link_up, my_id, ron, send, yossi  # noqa: F401


@pytest.fixture
def few(monkeypatch):
    """Small limits, so a test doesn't have to save 50 plans to reach one."""
    monkeypatch.setattr(programs, "PROGRAM_SAVES_PER_DAY", 2)
    monkeypatch.setattr(notes, "NOTES_PER_DAY", 2)


def make_old(client, model):
    """Moves every row of this table two days back, as if it was saved then."""
    session = next(client.app.dependency_overrides[get_session]())
    session.exec(update(model).values(created_at=datetime.now(timezone.utc) - timedelta(days=2)))
    session.commit()


def test_workouts_stop_at_the_daily_limit(client, monkeypatch):
    monkeypatch.setattr(workouts, "WORKOUTS_PER_DAY", 2)
    log_in(client)
    for _ in range(2):
        started = client.post("/workouts")
        assert started.status_code == 201
        # A running workout still answers 409, and it still takes sets
        assert client.post("/workouts").status_code == 409
        assert client.post("/sets", json=VALID_SET).status_code == 201
        client.post(f"/workouts/{started.json()['id']}/end")
    assert client.post("/workouts").status_code == 429
    # A set starts a workout by itself, so it stops there too
    assert client.post("/sets", json=VALID_SET).status_code == 429
    log_in(client, email="other@example.com")
    assert client.post("/workouts").status_code == 201


def test_own_plan_saves_stop_at_the_daily_limit(few, yossi):
    assert [yossi.post("/programs", json=VALID_PROGRAM).status_code for _ in range(3)] == [201, 201, 429]


def test_the_coach_and_the_trainee_have_separate_counts(few, dana, yossi):
    link_up(yossi, dana)
    assert [send(dana, yossi).status_code for _ in range(3)] == [201, 201, 429]
    assert yossi.post("/programs", json=VALID_PROGRAM).status_code == 201


def test_plans_saved_more_than_a_day_ago_dont_count(few, client, yossi):
    for _ in range(2):
        yossi.post("/programs", json=VALID_PROGRAM)
    make_old(client, Program)
    assert yossi.post("/programs", json=VALID_PROGRAM).status_code == 201


def test_a_coachs_notes_stop_at_the_daily_limit_across_trainees(few, client, dana, yossi):
    other = browser(client, "other@example.com")
    link_up(yossi, dana)
    link_up(other, dana)
    write = lambda trainee: dana.post(f"/trainees/{my_id(trainee)}/notes", json={"text": "Good"}).status_code
    assert [write(yossi), write(other), write(yossi)] == [201, 201, 429]
    make_old(client, CoachNote)
    assert write(other) == 201


def test_a_resent_note_still_gets_its_first_answer_after_the_limit(few, dana, yossi):
    link_up(yossi, dana)
    body = {"text": "Good", "client_id": "a" * 20}
    assert dana.post(f"/trainees/{my_id(yossi)}/notes", json=body).status_code == 201
    dana.post(f"/trainees/{my_id(yossi)}/notes", json={"text": "Two"})
    assert dana.post(f"/trainees/{my_id(yossi)}/notes", json=body).status_code == 200


def test_a_request_bigger_than_the_limit_is_refused(yossi):
    big = {**VALID_PROGRAM, "name": "a" * 70_000}
    answer = yossi.post("/programs", json=big)
    assert answer.status_code == 413
    assert answer.json() == {"detail": "Request too large"}


def test_a_big_request_without_a_declared_size_is_refused_too(yossi):
    def chunks():
        for _ in range(10):
            yield b"a" * 10_000
    assert yossi.post("/programs", content=chunks(), headers={"Content-Type": "application/json"}).status_code == 413


def test_a_full_size_real_plan_fits(yossi):
    day = {"name": "a" * 25, "exercises": [{"exercise_id": 1, "sets": 3, "reps": 8, "note": "a" * 200}] * 10}
    assert yossi.post("/programs", json={"name": "a" * 30, "days": [day] * 7}).status_code == 201


def sign_up(client, email):
    return client.post("/users", json={**VALID_USER, "email": email})


def test_after_the_limit_a_taken_email_cannot_be_told_from_a_free_one(client, monkeypatch, caplog):
    sign_up(client, "taken@example.com")
    monkeypatch.setattr(limits, "sign_up_tries", limits.Quota(0, 3600))
    taken, free = sign_up(client, "taken@example.com"), sign_up(client, "free@example.com")
    assert taken.status_code == free.status_code == 429
    assert taken.content == free.content
    assert "sign-ups stopped" in caplog.text and "example.com" not in caplog.text


def test_checking_taken_emails_uses_up_the_tries(client, monkeypatch):
    monkeypatch.setattr(limits, "sign_up_tries", limits.Quota(3, 3600))
    answers = [sign_up(client, "taken@example.com").status_code for _ in range(5)]
    assert answers == [201, 409, 409, 429, 429]


def test_the_limit_of_new_accounts_hides_taken_emails_too(client, monkeypatch):
    # After a restart the tries start over, and the accounts in the database still count
    sign_up(client, "taken@example.com")
    monkeypatch.setattr(limits, "SIGN_UPS_PER_HOUR", 1)
    assert sign_up(client, "taken@example.com").status_code == 429
