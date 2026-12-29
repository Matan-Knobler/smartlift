"""Warm-up sets, and records that stay right when a set is deleted or marked."""

from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

import limits
from helpers import VALID_USER, log_in
from main import app


@pytest.fixture
def yossi(client):
    log_in(client, "yossi@example.com")
    return client


def add(browser, weight, reps=5):
    return browser.post("/sets", json={"exercise_id": 1, "weight_kg": weight, "reps": reps}).json()


def records(browser):
    return [one["weight_kg"] for one in browser.get("/sets", params={"exercise_id": 1}).json() if one["is_record"]]


def test_a_warm_up_is_not_a_record_and_does_not_set_the_bar(yossi):
    add(yossi, 20)
    second = add(yossi, 40)
    assert second["is_record"]
    assert yossi.patch(f"/sets/{second['id']}", json={"warmup": True}).json()["is_record"] is False
    assert records(yossi) == []
    # 30 beats the only working set, 20, although the warm-up was heavier
    assert add(yossi, 30)["is_record"]
    # Back to a working set: it was first, so now 30 beats nothing
    yossi.patch(f"/sets/{second['id']}", json={"warmup": False})
    assert records(yossi) == [40]


def test_deleting_the_record_gives_it_to_the_set_that_deserves_it(yossi):
    add(yossi, 50)
    wrong = add(yossi, 500)
    assert not add(yossi, 60)["is_record"]
    yossi.delete(f"/sets/{wrong['id']}")
    assert records(yossi) == [60]


def test_a_warm_up_is_not_in_the_volume(yossi):
    warm = add(yossi, 20, reps=10)
    add(yossi, 50, reps=10)
    yossi.patch(f"/sets/{warm['id']}", json={"warmup": True})
    since = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
    [summary] = yossi.get("/workouts/history", params={"since": since}).json()
    assert (summary["set_count"], summary["volume_kg"]) == (1, 500)


def test_a_warm_up_does_not_count_for_the_plan(yossi):
    yossi.post("/programs", json={"name": "P", "days": [{"name": "A", "exercises": [{"exercise_id": 1, "sets": 1, "reps": 5}]}]})
    workout_id = yossi.post("/workouts").json()["id"]
    day = yossi.get("/programs/current").json()[0]["days"][0]["id"]
    yossi.put(f"/workouts/{workout_id}/plan", json={"program_day_id": day})
    warm = add(yossi, 20)
    yossi.patch(f"/sets/{warm['id']}", json={"warmup": True})
    assert yossi.get("/programs/current").json()[0]["days"][0]["last"]["done"] == 0


def test_someone_elses_set(yossi):
    mine = add(yossi, 20)
    noa = TestClient(app)
    log_in(noa, "noa@example.com")
    assert noa.patch(f"/sets/{mine['id']}", json={"warmup": True}).status_code == 404
    assert noa.get("/sets", params={"exercise_id": 1}).json() == []


def test_sign_ups_are_limited_for_the_whole_site(client, monkeypatch):
    monkeypatch.setattr(limits, "SIGN_UPS_PER_HOUR", 2)
    answers = [client.post("/users", json={**VALID_USER, "email": f"user{n}@example.com"}).status_code for n in range(3)]
    assert answers == [201, 201, 429]


def test_daily_limits(yossi, monkeypatch):
    from routers import injuries
    from routers import sets
    monkeypatch.setattr(sets, "SETS_PER_DAY", 1)
    monkeypatch.setattr(injuries, "INJURIES_PER_DAY", 1)
    add(yossi, 20)
    assert yossi.post("/sets", json={"exercise_id": 1, "weight_kg": 20, "reps": 5}).status_code == 429
    yossi.post("/injuries", json={"area": "knee"})
    assert yossi.post("/injuries", json={"area": "hip"}).status_code == 429
