"""Which sets are personal records."""

from helpers import VALID_SET, log_in


# --- Personal records ---


def add_set(client, weight, reps, exercise_id=1):
    return client.post("/sets", json={"exercise_id": exercise_id, "weight_kg": weight, "reps": reps}).json()


def test_first_set_is_not_a_record(client):
    log_in(client)
    assert add_set(client, 100, 5)["is_record"] is False


def test_heavier_weight_is_a_record(client):
    log_in(client)
    add_set(client, 95, 5)
    assert add_set(client, 100, 1)["is_record"] is True


def test_same_top_weight_more_reps_is_a_record(client):
    log_in(client)
    add_set(client, 100, 3)
    assert add_set(client, 100, 5)["is_record"] is True


def test_not_better_is_not_a_record(client):
    log_in(client)
    add_set(client, 100, 5)
    assert add_set(client, 100, 5)["is_record"] is False
    assert add_set(client, 90, 12)["is_record"] is False


def test_more_reps_below_the_top_weight_is_not_a_record(client):
    log_in(client)
    add_set(client, 100, 3)
    add_set(client, 80, 6)
    assert add_set(client, 80, 7)["is_record"] is False


def test_new_lighter_weight_is_not_a_record(client):
    log_in(client)
    add_set(client, 100, 3)
    assert add_set(client, 70, 10)["is_record"] is False


def test_bodyweight_more_reps_is_a_record(client):
    log_in(client)
    add_set(client, 0, 10)
    assert add_set(client, 0, 12)["is_record"] is True


def test_records_are_per_exercise(client):
    log_in(client)
    add_set(client, 100, 5, exercise_id=1)
    assert add_set(client, 120, 5, exercise_id=2)["is_record"] is False


def test_sets_come_back_in_the_order_they_were_saved(client):
    log_in(client)
    for reps in (5, 4, 3):
        client.post("/sets", json={**VALID_SET, "reps": reps})
    assert [item["reps"] for item in client.get("/sets").json()] == [5, 4, 3]
