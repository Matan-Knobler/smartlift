""""Ready to progress": when one more rep or more weight is offered, and when the app stays quiet."""

import pytest
from fastapi.testclient import TestClient

from helpers import VALID_SET, count_queries, log_in
from main import app
from routers.progress import PastWorkout, Target, suggest

PLAN = Target(sets=3, reps=8, weight_kg=None)


def history(*workouts):
    """Each workout is (weight, reps of each set)."""
    return [PastWorkout(weight, list(reps)) for weight, *reps in workouts]


def options(*workouts, target=PLAN):
    found = suggest(history(*workouts), target)
    return None if found is None else found.options


@pytest.mark.parametrize("workouts, expected", [
    # Reaching the target once is not enough: the form comes filled with it
    ([(60, 8, 8, 8)], None),
    ([(60, 8, 8, 8), (60, 8, 8, 8)], ["weight"]),
    # One rep above the target is enough the first time
    ([(60, 8, 8, 9)], ["weight"]),
    # A set short of the target, or a set missing, is not reaching it
    ([(60, 9, 9, 7)], None),
    ([(60, 9, 9)], None),
    ([(60, 8, 8, 8), (60, 8, 8, 7)], None),
    ([(60, 8, 8, 7), (60, 8, 8, 8)], None),
    # A new weight starts the count again
    ([(60, 8, 8, 8), (62.5, 8, 8, 8)], None),
    ([(62.5, 8, 8, 8), (62.5, 8, 8, 8)], ["weight"]),
])
def test_with_a_plan(workouts, expected):
    assert options(*workouts) == expected


@pytest.mark.parametrize("count, expected", [(2, True), (3, False), (4, True), (5, False), (6, True)])
def test_someone_who_ignores_it_is_asked_only_every_other_time(count, expected):
    assert (options(*[(60, 8, 8, 8)] * count) is not None) == expected


def test_above_the_target_every_time_is_also_only_every_other_time():
    assert [options(*[(60, 10, 10, 10)] * count) is not None for count in (1, 2, 3)] == [True, False, True]


@pytest.mark.parametrize("workouts, expected", [
    ([(60, 8, 8)], None),
    ([(60, 8, 8), (60, 8, 8)], ["reps", "weight"]),
    ([(60, 8, 8), (60, 9, 9)], ["reps", "weight"]),
    # Fewer reps or fewer sets than the time before
    ([(60, 8, 8), (60, 8, 7)], None),
    ([(60, 8, 8, 8), (60, 8, 8)], None),
    ([(60, 8), (65, 8)], None),
])
def test_without_a_plan_it_is_compared_with_the_time_before(workouts, expected):
    assert options(*workouts, target=None) == expected


def left(weight, *reps):
    """A workout after which the trainee said there was strength left."""
    return PastWorkout(weight, list(reps), strength_left=True)


def reason(*workouts, target=PLAN):
    found = suggest(list(workouts), target)
    return None if found is None else (found.reason, found.options)


def test_strength_left_brings_the_offer_one_workout_earlier():
    assert reason(left(60, 8, 8, 8)) == ("effort", ["weight"])
    # The reps come first: a set short of the target is not ready, whatever was answered
    assert reason(left(60, 8, 8, 7)) is None
    assert reason(left(60, 8, 8)) is None
    # What was done says more than what was answered
    assert reason(left(60, 8, 8, 9)) == ("above", ["weight"])
    assert reason(*history((60, 8, 8, 8)), left(60, 8, 8, 8)) == ("streak", ["weight"])


def test_strength_left_without_a_plan_counts_at_a_new_weight():
    assert reason(left(60, 8, 8), target=None) == ("effort", ["reps", "weight"])
    assert reason(*history((60, 8, 8)), left(65, 8, 7), target=None) == ("effort", ["reps", "weight"])
    # Light: one more rep first. And the reps to go back to with more weight are the ones that were done
    assert reason(left(10, 8, 8), target=None) == ("effort", ["reps"])
    assert suggest([left(60, 8, 7)], None).target_reps == 7
    # Fewer reps than the time before is not a step up
    assert reason(*history((60, 8, 8)), left(60, 8, 7), target=None) is None


def test_the_answer_does_not_nag_either():
    assert [reason(*[left(60, 8, 8, 8)] * count) is not None for count in (1, 2, 3)] == [True, False, True]


@pytest.mark.parametrize("weight, reps, planned, expected", [
    # A light weight: reps first, and more weight only two reps above the target
    (10, 9, True, ["reps"]),
    (10, 10, True, ["reps", "weight"]),
    (24.5, 9, True, ["reps"]),
    (25, 9, True, ["weight"]),
    # From 15 reps only weight
    (60, 15, False, ["weight"]),
    (10, 15, False, ["weight"]),
    # Bodyweight has only reps, up to 15
    (0, 9, True, ["reps"]),
    (0, 15, True, None),
])
def test_what_is_offered(weight, reps, planned, expected):
    target = PLAN if planned else None
    before = (weight, 8 if planned else reps, 8 if planned else reps, 8 if planned else reps)
    assert options(before, (weight, reps, reps, reps), target=target) == expected


def do_workout(client, *sets, exercise_id=1, day_id=None, readiness=None, warmups=(), finish=True):
    workout_id = client.post("/workouts").json()["id"]
    if day_id is not None:
        assert client.put(f"/workouts/{workout_id}/plan", json={"program_day_id": day_id, "marked_done": []}).status_code == 200
    if readiness is not None:
        client.patch(f"/workouts/{workout_id}", json={"readiness": readiness})
    for weight, reps in sets:
        saved = client.post("/sets", json={**VALID_SET, "exercise_id": exercise_id, "weight_kg": weight, "reps": reps}).json()
        if (weight, reps) in warmups:
            client.patch(f"/sets/{saved['id']}", json={"warmup": True})
    if finish:
        client.post(f"/workouts/{workout_id}/end")
    return workout_id


def ask(client, exercise_id=1):
    response = client.get("/sets/ready", params={"exercise_id": exercise_id})
    assert response.status_code == 200
    return response.json()


def save_program(client, reps=8, name="Push", second_reps=None):
    days = [{"name": "Heavy", "exercises": [{"exercise_id": 1, "sets": 3, "reps": reps}]}]
    if second_reps:
        days.append({"name": "Light", "exercises": [{"exercise_id": 1, "sets": 3, "reps": second_reps}]})
    program = client.post("/programs", json={"name": name, "days": days})
    assert program.status_code == 201
    return [day["id"] for day in program.json()["days"]]


SAME = [(60, 8)] * 3


def test_it_needs_a_running_workout_and_no_set_of_the_exercise_yet(client):
    log_in(client)
    do_workout(client, *SAME)
    do_workout(client, *SAME)
    assert ask(client) is None
    do_workout(client, finish=False)
    assert ask(client) == {"weight_kg": 60, "reps": 8, "target_reps": 8, "reason": "streak", "options": ["reps", "weight"]}
    client.post("/sets", json={**VALID_SET, "weight_kg": 60, "reps": 8})
    assert ask(client) is None


def test_a_warm_up_today_does_not_hide_it(client):
    log_in(client)
    do_workout(client, *SAME)
    do_workout(client, *SAME)
    do_workout(client, (20, 10), warmups=[(20, 10)], finish=False)
    assert ask(client) is not None


@pytest.mark.parametrize("readiness", ["tired", "sick"])
def test_no_suggestion_on_a_weak_day_and_a_weak_day_is_not_counted(client, readiness):
    log_in(client)
    do_workout(client, *SAME)
    do_workout(client, *[(60, 5)] * 3, readiness=readiness)
    do_workout(client, *SAME)
    workout_id = do_workout(client, finish=False)
    assert ask(client) is not None
    client.patch(f"/workouts/{workout_id}", json={"readiness": readiness})
    assert ask(client) is None


def test_no_suggestion_for_an_exercise_that_loads_an_injury(client):
    log_in(client)
    do_workout(client, *SAME)
    do_workout(client, *SAME)
    do_workout(client, finish=False)
    # An injury somewhere else changes nothing
    client.post("/injuries", json={"area": "ankle"})
    assert ask(client) is not None
    # Exercise 1 of the starter library is a sit-up, which loads the lower back
    client.post("/injuries", json={"area": "lower_back"})
    assert ask(client) is None


def test_a_heavy_day_and_a_light_day_are_not_compared(client):
    log_in(client)
    heavy, light = save_program(client, reps=5, second_reps=12)
    do_workout(client, *[(80, 5)] * 3, day_id=heavy)
    do_workout(client, *[(60, 12)] * 3, day_id=light)
    do_workout(client, *[(80, 5)] * 3, day_id=heavy)
    do_workout(client, day_id=light, finish=False)
    # Only one light workout so far, however much was lifted on the heavy days
    assert ask(client) is None
    client.post(f"/workouts/{client.get('/workouts/current').json()['id']}/end")
    do_workout(client, day_id=heavy, finish=False)
    assert ask(client)["weight_kg"] == 80


def test_saving_the_program_again_keeps_the_history_unless_the_target_changed(client):
    log_in(client)
    [day] = save_program(client)
    do_workout(client, *SAME, day_id=day)
    do_workout(client, *SAME, day_id=day)
    [renamed] = save_program(client, name="Push 2")
    workout_id = do_workout(client, day_id=renamed, finish=False)
    assert ask(client)["options"] == ["weight"]
    [changed] = save_program(client, reps=10)
    client.put(f"/workouts/{workout_id}/plan", json={"program_day_id": changed, "marked_done": []})
    assert ask(client) is None


def test_another_users_sets_never_count(client):
    log_in(client)
    do_workout(client, *SAME)
    do_workout(client, *SAME)
    other = TestClient(app)
    log_in(other, "ron@example.com")
    do_workout(other, finish=False)
    assert ask(other) is None


def test_needs_a_login_and_a_real_exercise_id(client):
    assert client.get("/sets/ready", params={"exercise_id": 1}).status_code == 401
    log_in(client)
    for bad in (0, 2147483648, "x"):
        assert client.get("/sets/ready", params={"exercise_id": bad}).status_code == 422


def test_the_number_of_queries_does_not_grow_with_history(client):
    log_in(client)
    do_workout(client, *SAME)
    do_workout(client, finish=False)
    few = count_queries(client, "/sets/ready", exercise_id=1)
    client.post(f"/workouts/{client.get('/workouts/current').json()['id']}/end")
    for _ in range(5):
        do_workout(client, *SAME)
    do_workout(client, finish=False)
    assert count_queries(client, "/sets/ready", exercise_id=1) == few


@pytest.mark.parametrize("category", ["stretching", "cardio"])
def test_stretches_and_cardio_are_never_pushed(client, category):
    log_in(client)
    exercise_id = next(one["id"] for one in client.get("/exercises").json() if one["category"] == category)
    for _ in range(2):
        do_workout(client, *SAME, exercise_id=exercise_id)
    do_workout(client, finish=False)
    assert ask(client, exercise_id) is None


RANGE = Target(sets=3, reps=6, weight_kg=None, reps_max=10)


@pytest.mark.parametrize("reps, offered", [
    ((10, 10, 10), ["weight"]),
    # Above the bottom of the range is not enough, and neither is one set at the top
    ((8, 8, 8), None),
    ((10, 10, 9), None),
    ((10, 10), None),
])
def test_with_a_range_only_the_top_in_every_set_earns_more_weight(reps, offered):
    assert options((60, *reps), target=RANGE) == offered


def test_with_a_range_the_new_weight_starts_at_the_bottom():
    found = suggest(history((60, 10, 10, 10)), RANGE)
    assert (found.reason, found.target_reps) == ("top", 6)
    # Ignoring it must not nag
    assert suggest(history((60, 10, 10, 10), (60, 10, 10, 10)), RANGE) is None


def test_with_a_range_a_light_weight_also_goes_up_and_bodyweight_adds_reps():
    assert options((10, 10, 10, 10), target=RANGE) == ["weight"]
    assert options((0, 10, 10, 10), target=RANGE) == ["reps"]


def save_range(client, reps, reps_max):
    exercise = {"exercise_id": 1, "sets": 3, "reps": reps, "reps_max": reps_max}
    return client.post("/programs", json={"name": "Push", "days": [{"name": "Heavy", "exercises": [exercise]}]})


def test_a_program_keeps_its_range_and_offers_weight_at_the_top(client):
    log_in(client)
    saved = save_range(client, 6, 10)
    assert saved.status_code == 201
    exercise = saved.json()["days"][0]["exercises"][0]
    assert (exercise["reps"], exercise["reps_max"]) == (6, 10)
    day = saved.json()["days"][0]["id"]
    do_workout(client, *[(60, 10)] * 3, day_id=day)
    do_workout(client, day_id=day, finish=False)
    assert ask(client) == {"weight_kg": 60, "reps": 10, "target_reps": 6, "reason": "top", "options": ["weight"]}


@pytest.mark.parametrize("reps_max", [6, 5, 151, "10"])
def test_a_range_must_go_up(client, reps_max):
    log_in(client)
    assert save_range(client, 6, reps_max).status_code == 422
