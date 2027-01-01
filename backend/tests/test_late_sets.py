"""A set that couldn't be sent when it was done goes to its workout, at the time it was done."""

from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

import routers.sets
from database import get_session
from helpers import VALID_SET, log_in
from main import app
from models import Workout


def start(browser):
    return browser.post("/workouts").json()["id"]


def stored(workout_id):
    """The workout as the database has it, and the session that read it."""
    session = next(app.dependency_overrides[get_session]())
    return session, session.get(Workout, workout_id)


def moved_back(workout_id, **ago):
    """As if the workout had started that long ago."""
    session, workout = stored(workout_id)
    workout.started_at -= timedelta(**ago)
    if workout.ended_at is not None:
        workout.ended_at -= timedelta(**ago)
    session.add(workout)
    session.commit()


def late(browser, workout_id, seconds_ago, **changes):
    return browser.post("/sets", json={**VALID_SET, "workout_id": workout_id, "seconds_ago": seconds_ago, **changes})


def read(moment):
    return datetime.fromisoformat(moment.replace("Z", "+00:00")).replace(tzinfo=None)


def test_goes_to_an_ended_workout_without_starting_another(client):
    log_in(client)
    workout = start(client)
    client.post(f"/workouts/{workout}/end")
    moved_back(workout, hours=3)
    saved = late(client, workout, 2 * 60 * 60).json()
    assert saved["workout_id"] == workout
    assert client.get("/workouts/current").json() is None
    ago = datetime.now(timezone.utc).replace(tzinfo=None) - read(saved["created_at"])
    assert timedelta(hours=1, minutes=59) < ago < timedelta(hours=2, minutes=1)
    # The workout ended before this set was done, as far as the server knew, so now it ends at the set
    assert stored(workout)[1].ended_at.replace(tzinfo=None) == read(saved["created_at"])


def test_never_before_its_workout_started(client):
    log_in(client)
    workout = start(client)
    saved = late(client, workout, 3600).json()
    assert read(saved["created_at"]) == stored(workout)[1].started_at.replace(tzinfo=None)


def test_sent_twice_saved_once(client):
    log_in(client)
    workout = start(client)
    assert late(client, workout, 5, client_id="abcdefgh").status_code == 201
    assert late(client, workout, 9, client_id="abcdefgh").status_code == 200
    assert len(client.get("/sets").json()) == 1


def test_not_into_someone_elses_workout(client):
    log_in(client)
    workout = start(client)
    other = TestClient(app)
    log_in(other, "other@example.com")
    assert late(other, workout, 5).status_code == 404
    assert client.get("/sets").json() == []


def test_not_into_an_old_workout(client):
    log_in(client)
    workout = start(client)
    moved_back(workout, days=8)
    assert late(client, workout, 60).status_code == 422
    assert late(client, workout, 8 * 24 * 60 * 60).status_code == 422


def test_a_workout_has_a_limit(client, monkeypatch):
    log_in(client)
    workout = start(client)
    monkeypatch.setattr(routers.sets, "SETS_PER_DAY", 2)
    assert [late(client, workout, 5).status_code for _ in range(3)] == [201, 201, 429]
