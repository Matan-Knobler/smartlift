"""History: the user's own workouts, each with its number of sets and total volume."""

from fastapi.testclient import TestClient

from helpers import VALID_SET, log_in
from main import app

LONG_AGO = "2000-01-01T00:00:00Z"


def workout(client, *weights, reps=10):
    workout_id = client.post("/workouts").json()["id"]
    for weight in weights:
        client.post("/sets", json={**VALID_SET, "weight_kg": weight, "reps": reps})
    client.post(f"/workouts/{workout_id}/end")
    return workout_id


def history(client, since=LONG_AGO):
    response = client.get("/workouts/history", params={"since": since})
    assert response.status_code == 200
    return response.json()


def test_newest_first_with_totals_and_without_empty_workouts(client):
    log_in(client)
    first = workout(client, 50, 60)
    workout(client)
    second = workout(client, 70)
    rows = history(client)
    assert [(row["id"], row["set_count"], row["volume_kg"]) for row in rows] == [(second, 1, 700), (first, 2, 1100)]


def test_since_leaves_out_older_workouts(client):
    log_in(client)
    workout(client, 50)
    assert history(client, since="2999-01-01T00:00:00Z") == []


def test_another_users_workouts_are_never_returned(client):
    log_in(client)
    workout(client, 50)
    other = TestClient(app)
    log_in(other, "ron@example.com")
    assert history(other) == []


def test_needs_a_login_and_a_time_with_a_zone(client):
    assert client.get("/workouts/history", params={"since": LONG_AGO}).status_code == 401
    log_in(client)
    for bad in ("2026-01-01T00:00:00", "x"):
        assert client.get("/workouts/history", params={"since": bad}).status_code == 422
    assert client.get("/workouts/history").status_code == 422


def test_one_day_and_its_sets(client):
    log_in(client)
    workout_id = workout(client, 50, 60)
    response = client.get("/workouts/history", params={"since": LONG_AGO, "until": "2001-01-01T00:00:00Z"})
    assert response.json() == []
    detail = client.get(f"/workouts/history/{workout_id}")
    assert detail.status_code == 200
    assert [row["weight_kg"] for row in detail.json()["sets"]] == [50, 60]


def test_the_sets_of_another_users_workout_are_refused(client):
    log_in(client)
    workout_id = workout(client, 50)
    assert TestClient(app).get(f"/workouts/history/{workout_id}").status_code == 401
    other = TestClient(app)
    log_in(other, "ron@example.com")
    assert other.get(f"/workouts/history/{workout_id}").status_code == 404
    assert client.get("/workouts/history/999999").status_code == 404


def test_a_date_far_outside_the_calendar_is_refused_not_a_crash(client):
    log_in(client)
    # Moving either of these to UTC leaves the years Python can hold
    for extreme in ["0001-01-01T00:00:00+14:00", "9999-12-31T23:59:59-14:00"]:
        assert client.get("/workouts/history", params={"since": extreme}).status_code == 422
        assert client.get("/workouts/history", params={"since": LONG_AGO, "until": extreme}).status_code == 422
