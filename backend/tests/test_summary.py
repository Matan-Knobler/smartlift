"""The summary of a week or a month."""

from datetime import datetime, timedelta, timezone

from helpers import VALID_SET, count_queries, log_in

SINCE = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()


def add_set(client, weight_kg=80, reps=5, exercise_id=1):
    body = {**VALID_SET, "exercise_id": exercise_id, "weight_kg": weight_kg, "reps": reps}
    return client.post("/sets", json=body).json()


def summary(client, **params):
    return client.get("/summary", params={"since": SINCE, **params}).json()


def test_summary_requires_login(client):
    assert client.get("/summary", params={"since": SINCE}).status_code == 401


def test_nothing_done(client):
    log_in(client)
    assert summary(client) == {"starts": [], "exercises": [], "records": []}


def test_counts_sets_without_warmups_and_the_best_record_of_each_exercise(client):
    log_in(client)
    add_set(client, 60)
    add_set(client, 70)
    add_set(client, 80)
    add_set(client, 40, exercise_id=2)
    warmup = add_set(client, 20, exercise_id=2)
    client.patch(f"/sets/{warmup['id']}", json={"warmup": True})

    result = summary(client)
    assert len(result["starts"]) == 1
    assert result["starts"][0].endswith(("Z", "+00:00"))
    assert sorted((one["exercise_id"], one["sets"]) for one in result["exercises"]) == [(1, 3), (2, 1)]
    assert result["records"] == [{"exercise_id": 1, "weight_kg": 80, "reps": 5}]


def test_the_newest_record_is_first(client):
    log_in(client)
    add_set(client, 60, exercise_id=1)
    add_set(client, 40, exercise_id=2)
    add_set(client, 70, exercise_id=1)
    add_set(client, 50, exercise_id=2)
    add_set(client, 80, exercise_id=1)
    assert [one["exercise_id"] for one in summary(client)["records"]] == [1, 2]


def test_a_period_that_ended_before_the_workout_is_empty(client):
    log_in(client)
    add_set(client)
    assert summary(client, until=SINCE)["exercises"] == []


def test_only_my_own_training(client):
    log_in(client, "other@example.com")
    add_set(client)
    log_in(client)
    assert summary(client) == {"starts": [], "exercises": [], "records": []}


def test_same_number_of_queries_for_one_exercise_and_for_many(client):
    log_in(client)
    add_set(client, 60)
    few = count_queries(client, "/summary", since=SINCE)
    for exercise_id in range(2, 8):
        add_set(client, 40, exercise_id=exercise_id)
        add_set(client, 50, exercise_id=exercise_id)
    assert count_queries(client, "/summary", since=SINCE) == few
