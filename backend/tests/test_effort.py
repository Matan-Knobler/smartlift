"""After a workout: where was there strength left? Asked only where the answer changes the next offer."""

import pytest

from routers import progress
from helpers import VALID_SET, count_queries, log_in

SQUAT, CURL = "Barbell Squat", "Barbell Curl"


@pytest.fixture
def ids(client):
    log_in(client)
    return {one["name"]: one["id"] for one in client.get("/exercises").json()}


def train(client, *done, day_id=None, readiness=None):
    """A finished workout. Each of `done` is (exercise id, weight, reps of each set)."""
    workout = client.post("/workouts").json()
    if day_id is not None:
        client.put(f"/workouts/{workout['id']}/plan", json={"program_day_id": day_id, "marked_done": []})
    if readiness is not None:
        client.patch(f"/workouts/{workout['id']}", json={"readiness": readiness})
    for exercise_id, weight, *reps in done:
        for count in reps:
            client.post("/sets", json={"exercise_id": exercise_id, "weight_kg": weight, "reps": count})
    client.post(f"/workouts/{workout['id']}/end")
    return workout["id"]


def asked(client, workout_id):
    answer = client.get(f"/workouts/{workout_id}/effort-question")
    assert answer.status_code == 200
    return answer.json()


def save(client, workout_id, *exercise_ids):
    return client.put(f"/workouts/{workout_id}/strength-left", json={"exercise_ids": list(exercise_ids)})


def ready(client, exercise_id, day_id=None):
    workout = client.post("/workouts").json()
    if day_id is not None:
        client.put(f"/workouts/{workout['id']}/plan", json={"program_day_id": day_id, "marked_done": []})
    found = client.get("/sets/ready", params={"exercise_id": exercise_id}).json()
    client.post(f"/workouts/{workout['id']}/end")
    return found and found["reason"]


def plan_day(client, *exercises):
    body = {"name": "P", "days": [{"name": "A", "exercises": [{"exercise_id": one, "sets": 2, "reps": 8} for one in exercises]}]}
    assert client.post("/programs", json=body).status_code == 201
    return client.get("/programs/current").json()[0]["days"][0]["id"]


def test_the_answer_brings_the_offer_to_the_next_workout(client, ids):
    done = train(client, (ids[SQUAT], 60, 8, 8), (ids[CURL], 30, 10, 10))
    assert asked(client, done) == [ids[SQUAT], ids[CURL]]
    assert ready(client, ids[SQUAT]) is None
    assert save(client, done, ids[SQUAT]).status_code == 204
    assert ready(client, ids[SQUAT]) == "effort"
    assert ready(client, ids[CURL]) is None


def test_asked_once_and_none_is_an_answer(client, ids):
    done = train(client, (ids[SQUAT], 60, 8, 8))
    save(client, done)
    assert asked(client, done) == []
    assert ready(client, ids[SQUAT]) is None


def test_not_asked_where_the_offer_comes_anyway(client, ids):
    train(client, (ids[SQUAT], 60, 8, 8))
    # Twice in a row is already enough
    assert asked(client, train(client, (ids[SQUAT], 60, 8, 8))) == []
    # And the workout after an offer stays quiet, whatever would be answered
    assert asked(client, train(client, (ids[SQUAT], 60, 8, 8))) == []
    assert asked(client, train(client, (ids[SQUAT], 65, 8, 8))) == [ids[SQUAT]]


def test_with_a_plan_only_what_reached_the_target(client, ids):
    day = plan_day(client, ids[SQUAT], ids[CURL])
    done = train(client, (ids[SQUAT], 60, 8, 8), (ids[CURL], 30, 8, 6), day_id=day)
    assert asked(client, done) == [ids[SQUAT]]
    save(client, done, ids[SQUAT])
    assert ready(client, ids[SQUAT], day) == "effort"


@pytest.mark.parametrize("readiness", ["tired", "sick"])
def test_not_asked_after_a_weak_day(client, ids, readiness):
    # With a normal workout before it, which must not be asked about in its place
    train(client, (ids[SQUAT], 60, 8, 8))
    assert asked(client, train(client, (ids[SQUAT], 60, 8, 8), readiness=readiness)) == []


def test_not_asked_together_with_the_question_about_pain(client, ids):
    client.post("/injuries", json={"area": "knee"})
    done = train(client, (ids[SQUAT], 60, 8, 8), (ids[CURL], 30, 10, 10))
    assert client.get("/feel-questions/pending").json() is not None
    assert asked(client, done) == []


def test_a_stretch_and_a_warm_up_are_not_asked_about(client, ids):
    stretch = next(one["id"] for one in client.get("/exercises").json() if one["category"] == "stretching")
    workout = client.post("/workouts").json()["id"]
    client.post("/sets", json={"exercise_id": stretch, "weight_kg": 0, "reps": 8})
    warm = client.post("/sets", json={"exercise_id": ids[SQUAT], "weight_kg": 20, "reps": 8}).json()
    client.patch(f"/sets/{warm['id']}", json={"warmup": True})
    client.post(f"/workouts/{workout}/end")
    assert asked(client, workout) == []
    assert save(client, workout, ids[SQUAT]).status_code == 422


def test_a_running_workout_is_not_asked_about(client, ids):
    workout = client.post("/sets", json={**VALID_SET, "exercise_id": ids[SQUAT]}).json()["workout_id"]
    assert asked(client, workout) == []
    assert save(client, workout, ids[SQUAT]).status_code == 409


def test_sending_twice_changes_nothing_and_the_last_answer_counts(client, ids):
    done = train(client, (ids[SQUAT], 60, 8, 8))
    for answer in ([ids[SQUAT]], [ids[SQUAT], ids[SQUAT]], []):
        assert save(client, done, *answer).status_code == 204
    assert ready(client, ids[SQUAT]) is None


def test_only_real_answers(client, ids):
    done = train(client, (ids[SQUAT], 60, 8, 8))
    for body in ({}, {"exercise_ids": None}, {"exercise_ids": ["1"]}, {"exercise_ids": [0]}, {"exercise_ids": [ids[CURL]]},
                 {"exercise_ids": [ids[SQUAT]] * 101}, {"exercise_ids": [], "extra": 1}):
        assert client.put(f"/workouts/{done}/strength-left", json=body).status_code == 422, body
    assert asked(client, done) == [ids[SQUAT]]


def test_someone_elses_workout_is_not_found(client, ids):
    done = train(client, (ids[SQUAT], 60, 8, 8))
    log_in(client, "coach@example.com", role="coach")
    assert client.get(f"/workouts/{done}/effort-question").status_code == 404
    assert save(client, done, ids[SQUAT]).status_code == 404
    client.post("/logout")
    assert client.get(f"/workouts/{done}/effort-question").status_code == 401
    assert save(client, done, ids[SQUAT]).status_code == 401


def test_a_deleted_set_after_the_answer_does_no_harm(client, ids):
    done = train(client, (ids[SQUAT], 60, 8, 8))
    save(client, done, ids[SQUAT])
    for one in client.get("/sets").json():
        client.delete(f"/sets/{one['id']}")
    assert ready(client, ids[SQUAT]) is None


def test_the_number_of_queries_does_not_grow_with_history(client, ids):
    first = train(client, (ids[SQUAT], 60, 8, 8))
    few = count_queries(client, f"/workouts/{first}/effort-question")
    for weight in (70, 80, 90, 100):
        last = train(client, (ids[SQUAT], weight, 8, 8, 8, 8))
    assert count_queries(client, f"/workouts/{last}/effort-question") == few


def test_the_number_of_queries_does_not_grow_with_the_workout(client, ids):
    one = train(client, (ids[SQUAT], 60, 8, 8))
    few = count_queries(client, f"/workouts/{one}/effort-question")
    names = [SQUAT, CURL, "Barbell Deadlift", "Leg Press", "Seated Cable Rows", "Dumbbell Bicep Curl"]
    many = train(client, *((ids[name], 70, 8, 8) for name in names))
    assert len(asked(client, many)) == len(names)
    assert count_queries(client, f"/workouts/{many}/effort-question") == few


def test_each_exercise_is_asked_about_by_its_own_history_and_target(client, ids):
    """All of them are read together, so one must not get the past or the plan of another."""
    day = plan_day(client, ids[SQUAT], ids[CURL])
    train(client, (ids[SQUAT], 60, 8, 8), (ids[CURL], 30, 6, 6), (ids["Leg Press"], 100, 12, 12), day_id=day)
    done = train(client, (ids[SQUAT], 60, 8, 8), (ids[CURL], 30, 8, 8), (ids["Leg Press"], 120, 10, 10), day_id=day)
    # The squat reached its target twice, so its offer comes anyway. The curl reached it once. The press is not in the plan,
    # and its weight is new
    assert asked(client, done) == [ids[CURL], ids["Leg Press"]]


def test_a_long_history_of_one_exercise_leaves_room_for_the_others(client, ids, monkeypatch):
    """The limit on past sets is for each exercise and not for all of them together."""
    monkeypatch.setattr(progress, "SETS_LOOKED_AT", 4)
    for _ in range(2):
        done = train(client, (ids[SQUAT], 60, 8, 8), (ids[CURL], 30, 10, 10))
    # Both repeated the workout before, so the offer comes anyway. Without the older sets they would look new
    assert asked(client, done) == []
