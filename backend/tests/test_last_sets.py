""""Last time": the sets of one exercise from the last finished workout that had it."""

from fastapi.testclient import TestClient

from helpers import VALID_SET, log_in
from main import app


def workout(client, *weights, exercise_id=1, finish=True):
    workout_id = client.post("/workouts").json()["id"]
    for weight in weights:
        client.post("/sets", json={**VALID_SET, "exercise_id": exercise_id, "weight_kg": weight})
    if finish:
        client.post(f"/workouts/{workout_id}/end")


def last_weights(client, exercise_id=1):
    response = client.get("/sets/last", params={"exercise_id": exercise_id})
    assert response.status_code == 200
    return [item["weight_kg"] for item in response.json()]


def test_only_the_sets_of_the_last_finished_workout_that_had_the_exercise(client):
    log_in(client)
    workout(client, 50)
    workout(client, 55, 57.5)
    workout(client, 90, exercise_id=2)
    workout(client, 60, finish=False)
    assert last_weights(client) == [55, 57.5]


def test_first_time_is_an_empty_list_even_with_sets_in_the_running_workout(client):
    log_in(client)
    assert last_weights(client) == []
    workout(client, 40, finish=False)
    assert last_weights(client) == []


def test_another_users_sets_are_never_returned(client):
    log_in(client)
    workout(client, 50)
    other = TestClient(app)
    log_in(other, "ron@example.com")
    assert last_weights(other) == []


def test_needs_a_login_and_a_real_exercise_id(client):
    assert client.get("/sets/last", params={"exercise_id": 1}).status_code == 401
    log_in(client)
    for bad in (0, 2147483648, "x"):
        assert client.get("/sets/last", params={"exercise_id": bad}).status_code == 422
    assert client.get("/sets/last").status_code == 422
