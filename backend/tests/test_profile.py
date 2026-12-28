"""The profile: saving it, keeping the weight history, and that each user reaches only their own."""

from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, col, select

import schemas
from database import get_session
from helpers import log_in
from main import app
from models import BodyWeight, Profile

FULL = {
    "name": "Matan", "birth_year": 2000, "sex": "male",
    "height_cm": 180, "weight_kg": 80.0, "goal": "bulk", "activity": "active",
}
EMPTY = {key: None for key in FULL}
# What saving adds to the profile when there is no weight goal
SAVED = {"weight_goal_reached": False}


def weighings() -> list[float]:
    """Every weight saved in the test database, oldest first."""
    sessions = app.dependency_overrides[get_session]()
    session = next(sessions)
    weights = [row.weight_kg for row in session.exec(select(BodyWeight).order_by(col(BodyWeight.id)))]
    sessions.close()
    return weights


def age_weighings(days: int) -> None:
    """Move every saved weighing back in time, as if it was taken earlier."""
    sessions = app.dependency_overrides[get_session]()
    session = next(sessions)
    for row in session.exec(select(BodyWeight)):
        row.measured_at -= timedelta(days=days)
        session.add(row)
    session.commit()
    sessions.close()


def test_a_new_user_has_an_empty_profile(client):
    log_in(client)
    assert client.get("/profile").json() == EMPTY


def test_saved_fields_come_back(client):
    log_in(client)
    assert client.put("/profile", json=FULL).json() == {**FULL, **SAVED}
    assert client.get("/profile").json() == FULL


def test_every_field_is_optional(client):
    log_in(client)
    assert client.put("/profile", json={"goal": "cut"}).json() == {**EMPTY, "goal": "cut", **SAVED}


def test_saving_replaces_the_fields_but_keeps_the_weight(client):
    log_in(client)
    client.put("/profile", json=FULL)
    assert client.put("/profile", json={}).json() == {**EMPTY, "weight_kg": 80.0, **SAVED}


def test_the_same_weight_is_not_saved_twice(client):
    log_in(client)
    client.put("/profile", json=FULL)
    age_weighings(7)
    client.put("/profile", json=FULL)
    assert weighings() == [80.0]


def test_a_new_weight_on_another_day_adds_to_the_history(client):
    log_in(client)
    client.put("/profile", json=FULL)
    age_weighings(7)
    assert client.put("/profile", json={**FULL, "weight_kg": 79}).json()["weight_kg"] == 79
    assert weighings() == [80.0, 79.0]


def test_a_correction_on_the_same_day_replaces_the_weight(client):
    log_in(client)
    client.put("/profile", json={"weight_kg": 180})
    client.put("/profile", json={"weight_kg": 80})
    assert weighings() == [80.0]


def test_values_out_of_range_are_refused(client):
    log_in(client)
    for bad in ({"height_cm": 5000}, {"weight_kg": -1}, {"birth_year": 2020}, {"goal": "x"}, {"name": "a" * 41}, {"name": "a\x00b"}, {"height_cm": "180"}):
        assert client.put("/profile", json=bad).status_code == 422, bad
    assert client.get("/profile").json() == EMPTY


@pytest.mark.parametrize("this_year, latest", [(2026, 2012), (2027, 2013), (2030, 2016)])
def test_the_latest_birth_year_moves_with_the_calendar(client, monkeypatch, this_year, latest):
    class Clock(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(this_year, 1, 1, tzinfo=timezone.utc)

    log_in(client)
    monkeypatch.setattr(schemas, "datetime", Clock)
    assert client.put("/profile", json={"birth_year": latest}).status_code == 200
    assert client.put("/profile", json={"birth_year": latest + 1}).status_code == 422
    assert client.get("/profile").json()["birth_year"] == latest


def test_a_user_id_in_the_request_is_refused(client):
    log_in(client, "victim@example.com")
    victim_id = client.get("/me").json()["id"]
    client.put("/profile", json=FULL)
    other = TestClient(app)
    log_in(other, "other@example.com")

    assert other.put("/profile", json={"user_id": victim_id, "name": "Changed"}).status_code == 422

    assert client.get("/profile").json() == FULL
    assert other.get("/profile").json() == EMPTY


def test_two_first_saves_at_once_are_both_accepted(client, monkeypatch):
    log_in(client)
    real_get = Session.get
    raced = []

    def get_before_the_other_save(self, model, key, **options):
        """The row isn't there yet when this save looks, and another save creates it a moment later."""
        if model is Profile and not raced:
            raced.append(key)
            with Session(self.get_bind()) as other:
                other.add(Profile(user_id=key, name="First tap"))
                other.commit()
            return None
        return real_get(self, model, key, **options)

    monkeypatch.setattr(Session, "get", get_before_the_other_save)
    answer = client.put("/profile", json=FULL)

    assert raced
    assert answer.status_code == 200
    assert answer.json() == {**FULL, **SAVED}
    assert weighings() == [80.0]


def test_needs_a_logged_in_user(client):
    assert client.get("/profile").status_code == 401
    assert client.put("/profile", json=FULL).status_code == 401


def test_the_browser_is_allowed_to_send_put(client):
    answer = client.options(
        "/profile",
        headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "PUT"},
    )
    assert answer.status_code == 200
