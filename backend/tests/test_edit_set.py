"""PATCH /sets/{id} with a weight or reps: correcting a typo, also in a workout that is over."""

import pytest

from helpers import log_in


@pytest.fixture
def yossi(client):
    log_in(client, "yossi@example.com")
    return client


def add(browser, weight, reps=5):
    return browser.post("/sets", json={"exercise_id": 1, "weight_kg": weight, "reps": reps}).json()


def edit(browser, one, **changes):
    return browser.patch(f"/sets/{one['id']}", json=changes)


def records(browser):
    return [one["weight_kg"] for one in browser.get("/sets", params={"exercise_id": 1}).json() if one["is_record"]]


def test_only_what_was_sent_changes(yossi):
    add(yossi, 60, reps=8)
    [before] = yossi.get("/sets").json()
    assert edit(yossi, before, reps=10).json() == {**before, "reps": 10}
    assert edit(yossi, before, weight_kg=62.5).json() == {**before, "reps": 10, "weight_kg": 62.5}
    assert yossi.get("/sets").json() == [{**before, "reps": 10, "weight_kg": 62.5}]


def test_a_finished_workout_can_be_corrected(yossi):
    typo = add(yossi, 600)
    yossi.post(f"/workouts/{typo['workout_id']}/end")
    assert edit(yossi, typo, weight_kg=60).status_code == 200
    [last] = yossi.get("/sets/last", params={"exercise_id": 1}).json()
    assert last["weight_kg"] == 60


def test_the_record_moves_to_the_set_that_deserves_it(yossi):
    add(yossi, 50)
    typo = add(yossi, 500)
    add(yossi, 60)
    assert records(yossi) == [500]
    edit(yossi, typo, weight_kg=55)
    assert records(yossi) == [55, 60]
    edit(yossi, typo, weight_kg=45)
    assert records(yossi) == [60]


def test_a_typo_no_longer_reaches_the_goal(yossi):
    add(yossi, 50)
    yossi.put("/goals/strength/1", json={"target_kg": 100})
    typo = add(yossi, 500)
    assert typo["goal_reached"]
    edit(yossi, typo, weight_kg=50)
    [goal] = yossi.get("/goals").json()["strength"]
    assert goal["achieved_at"] is None
    # And the other way: the correction shows that it was reached, at the time of the set
    edit(yossi, typo, weight_kg=100)
    [goal] = yossi.get("/goals").json()["strength"]
    assert goal["achieved_at"][:19] == typo["created_at"][:19]


def test_the_start_of_a_goal_goes_down_with_the_typo(yossi):
    add(yossi, 50)
    typo = add(yossi, 90)
    yossi.put("/goals/strength/1", json={"target_kg": 100})
    edit(yossi, typo, weight_kg=60)
    [goal] = yossi.get("/goals").json()["strength"]
    assert goal["start_kg"] == 60


def test_the_same_limits_and_rounding_as_a_new_set(yossi):
    one = add(yossi, 60)
    assert edit(yossi, one, weight_kg=62.6).json()["weight_kg"] == 62.5
    for wrong in ({"weight_kg": 601}, {"weight_kg": -1}, {"reps": 0}, {"reps": 101}, {"reps": 5.5}, {"weight_kg": "60"},
                  {}, {"reps": None}, {"exercise_id": 2}, {"is_record": True}, {"user_id": 1}):
        assert edit(yossi, one, **wrong).status_code == 422, wrong
    [saved] = yossi.get("/sets").json()
    assert (saved["weight_kg"], saved["reps"], saved["is_record"]) == (62.5, 5, False)


def test_the_page_from_before_still_marks_a_warm_up(yossi):
    one = add(yossi, 60)
    changed = edit(yossi, one, warmup=True).json()
    assert (changed["warmup"], changed["weight_kg"], changed["reps"]) == (True, 60, 5)
    # Correcting the numbers keeps the mark
    assert edit(yossi, one, weight_kg=40).json()["warmup"] is True


def test_someone_elses_set_looks_like_a_missing_one(yossi):
    one = add(yossi, 60)
    log_in(yossi, "coach@example.com", role="coach")
    assert edit(yossi, one, weight_kg=10).status_code == 404
    assert edit(yossi, {"id": 999}, weight_kg=10).status_code == 404
    yossi.post("/logout")
    assert edit(yossi, one, weight_kg=10).status_code == 401
