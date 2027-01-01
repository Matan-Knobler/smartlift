"""Saving a plan again makes new days. What was already done in a day must stay with it."""

from test_plan_day import days, log, start, yossi  # noqa: F401
from test_programs import browser, my_id


def exercise(exercise_id):
    return {"exercise_id": exercise_id, "sets": 1, "reps": 8, "weight_kg": None}


def save(person, *plan_days):
    body = {"name": "Plan", "days": [{"name": name, "exercises": [exercise(i) for i in ids]} for name, ids in plan_days]}
    assert person.post("/programs", json=body).status_code == 201


def train(person, place, *done, end=True):
    workout_id, _ = start(person, days(person)[place]["id"])
    for exercise_id in done:
        log(person, exercise_id)
    if end:
        person.post(f"/workouts/{workout_id}/end")
    return workout_id


def last_done(person):
    """For each day: how many of its exercises were done last time, and out of how many."""
    return [day["last"] and (day["last"]["done"], len(day["exercises"])) for day in days(person)]


def test_saving_the_same_plan_keeps_what_was_done(yossi):
    save(yossi, ("A", [1, 2]), ("B", [3]))
    train(yossi, 0, 1, 2)
    save(yossi, ("A", [1, 2]), ("B", [3]))
    assert last_done(yossi) == [(2, 2), None]


def test_done_follows_the_exercise_and_not_its_place(yossi):
    save(yossi, ("A", [1, 2, 3]))
    train(yossi, 0, 2)
    save(yossi, ("A", [4, 3, 2]))
    assert last_done(yossi) == [(1, 3)]
    save(yossi, ("A", [2]))  # two saves later, still from the same workout
    assert last_done(yossi) == [(1, 1)]


def test_days_with_the_same_name_are_matched_in_order(yossi):
    save(yossi, ("Push", [1]), ("Pull", [2]), ("Push", [3]))
    train(yossi, 2, 3)
    save(yossi, ("Push", [1]), ("Pull", [2]), ("Push", [3]))
    assert last_done(yossi) == [None, None, (1, 1)]


def test_the_same_name_with_other_exercises_is_a_new_day(yossi):
    save(yossi, ("A", [1]))
    train(yossi, 0, 1)
    save(yossi, ("A", [5]))
    assert last_done(yossi) == [None]


def test_a_renamed_day_with_other_exercises_starts_over(yossi):  # nothing left to match by
    save(yossi, ("Legs", [1]))
    train(yossi, 0, 1)
    save(yossi, ("Legs 2", [2]))
    assert last_done(yossi) == [None]


def test_a_running_workout_counts_only_after_it_ends(yossi):
    save(yossi, ("A", [1]))
    workout_id = train(yossi, 0, 1, end=False)
    save(yossi, ("A", [1]))
    assert last_done(yossi) == [None]
    yossi.post(f"/workouts/{workout_id}/end")
    assert last_done(yossi) == [(1, 1)]


def test_a_newer_workout_wins(yossi):
    save(yossi, ("A", [1, 2]))
    train(yossi, 0, 1, 2)
    save(yossi, ("A", [1, 2]))
    newest = train(yossi, 0, 1)
    assert days(yossi)[0]["last"]["workout_id"] == newest
    assert last_done(yossi) == [(1, 2)]


def test_a_coachs_plan_takes_nothing_from_the_trainees_own(client, yossi):
    save(yossi, ("A", [1]))
    train(yossi, 0, 1)
    dana = browser(client, "dana@example.com", "coach")
    code = dana.post("/coach-code").json()["coach_code"]
    link_id = yossi.post("/coach-links", json={"code": code}).json()["id"]
    dana.post(f"/coach-links/{link_id}/accept")
    plan = {"name": "Coach", "days": [{"name": "A", "exercises": [exercise(1)]}]}
    for _ in range(2):
        assert dana.post(f"/trainees/{my_id(yossi)}/programs", json=plan).status_code == 201
    last = {program["by_coach"]: program["days"][0]["last"] for program in yossi.get("/programs/current").json()}
    assert last[True] is None and last[False] is not None


def test_a_renamed_day_with_the_same_exercises_keeps_what_was_done(yossi):
    save(yossi, ("Legs", [1, 2]), ("Push", [3]))
    train(yossi, 0, 1, 2)
    save(yossi, ("Legs day", [2, 1]), ("Push", [3]))
    assert last_done(yossi) == [(2, 2), None]
    save(yossi, ("Lower", [1, 2]), ("Push", [3]))  # renamed twice, still the same workout
    assert last_done(yossi) == [(2, 2), None]


def test_one_workout_is_given_to_one_renamed_day(yossi):
    save(yossi, ("A", [1]))
    train(yossi, 0, 1)
    save(yossi, ("B", [1]), ("C", [1]))
    assert last_done(yossi) == [(1, 1), None]


def test_a_day_that_kept_its_name_is_not_borrowed(yossi):
    save(yossi, ("A", [1]))
    train(yossi, 0, 1)
    save(yossi, ("A", [5]), ("B", [1]))
    assert last_done(yossi) == [None, None]
