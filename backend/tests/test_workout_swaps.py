"""Doing another exercise instead of a planned one, in one workout only."""

import pytest
from fastapi.testclient import TestClient
from sqlmodel import select

from routers.alternatives import load_json
from database import get_session
from helpers import count_queries, log_in
from main import app
from models import Exercise, WorkoutSwap
from seed import load_library, refresh_exercises
from routers.templates import TEMPLATES
from routers.workout_swaps import FAMILIES_PATH, SAME_THING, choose, family_of

BENCH, DUMBBELLS, MACHINE, PUSHUPS = "Barbell Bench Press - Medium Grip", "Dumbbell Bench Press", "Leverage Chest Press", "Pushups"
SQUAT, LEG_PRESS, HACK, EXTENSION, FLY = "Barbell Squat", "Leg Press", "Hack Squat", "Leg Extensions", "Butterfly"


@pytest.fixture
def ids(client):
    with next(app.dependency_overrides[get_session]()) as session:
        refresh_exercises(session)
        return {exercise.name: exercise.id for exercise in session.exec(select(Exercise))}


@pytest.fixture
def names(ids):
    return {exercise_id: name for name, exercise_id in ids.items()}


def plan(ids, *days, sets=3):
    return {"name": "Plan", "days": [
        {"name": f"Day {number}", "exercises": [{"exercise_id": ids[name], "sets": sets, "reps": 8} for name in day]}
        for number, day in enumerate(days)
    ]}


def days_of(browser):
    return browser.get("/programs/current").json()[0]["days"]


def follow(browser, workout_id, day_id, marked=()):
    return browser.put(f"/workouts/{workout_id}/plan", json={"program_day_id": day_id, "marked_done": list(marked)})


def start(browser, day=0):
    workout_id = browser.post("/workouts").json()["id"]
    assert follow(browser, workout_id, days_of(browser)[day]["id"]).status_code == 200
    return workout_id


@pytest.fixture
def yossi(client, ids):
    """In the middle of his chest and legs day."""
    browser = TestClient(client.app)
    log_in(browser, "yossi@example.com")
    browser.post("/programs", json=plan(ids, [BENCH, SQUAT], [SQUAT, FLY]))
    browser.workout_id = start(browser)
    return browser


def swap(browser, ids, position, name):
    return browser.put(f"/workouts/{browser.workout_id}/swaps/{position}", json={"exercise_id": ids[name]}).status_code


def undo(browser, position):
    return browser.delete(f"/workouts/{browser.workout_id}/swaps/{position}").status_code


def options(browser, names, position):
    answer = browser.get(f"/workouts/{browser.workout_id}/swaps/{position}/options")
    assert answer.status_code == 200
    return [names[exercise_id] for exercise_id in answer.json()]


def swaps(browser, day=0):
    return [(one["position"], one["exercise_id"]) for one in days_of(browser)[day]["last"]["swaps"]]


def done(browser, day=0):
    return days_of(browser)[day]["last"]["done"]


def log(browser, ids, name, times=1):
    for _ in range(times):
        assert browser.post("/sets", json={"exercise_id": ids[name], "weight_kg": 50, "reps": 8}).status_code == 201


# The list of families

def test_the_families_use_real_names_and_no_exercise_is_in_two():
    listed = [name for family in load_json(FAMILIES_PATH).values() for name in family]
    assert set(listed) <= {exercise.name for exercise in load_library()}
    assert len(listed) == len(set(listed))
    assert all(len(family) > 1 for family in load_json(FAMILIES_PATH).values())
    assert all(pair <= set(listed) for pair in SAME_THING)


def test_every_exercise_of_the_ready_made_plans_has_something_with_other_equipment():
    library = {exercise.name: exercise for exercise in load_library()}
    for name in {name for days in TEMPLATES.values() for items in days.values() for name, _, _ in items}:
        offered = choose(library[name], [library[other] for other in family_of(name)])
        assert 1 <= len(offered) <= 3, name
        assert any(other.equipment != library[name].equipment for other in offered), name


def test_two_exercises_that_are_almost_the_same_are_not_offered_for_each_other():
    assert "Seated Dumbbell Press" not in family_of("Dumbbell Shoulder Press")
    assert "Dumbbell Shoulder Press" not in family_of("Seated Dumbbell Press")
    assert "Seated Dumbbell Press" in family_of("Standing Military Press")


def test_the_last_offer_makes_room_for_other_equipment():
    def exercise(name, equipment):
        return Exercise(name=name, equipment=equipment, primary_muscle="lats", category="strength", level="beginner")

    cables = [exercise(name, "cable") for name in "ABC"]
    bar = exercise("D", "body only")
    assert [one.name for one in choose(exercise("X", "cable"), [*cables, bar])] == ["A", "B", "D"]
    assert [one.name for one in choose(exercise("X", "cable"), cables)] == ["A", "B", "C"]
    assert [one.name for one in choose(exercise("X", "barbell"), [*cables, bar])] == ["A", "B", "C"]
    assert choose(exercise("X", "cable"), []) == []


# What is offered

def test_the_same_movement_is_offered_in_the_order_of_the_family(yossi, names):
    assert options(yossi, names, 0) == [DUMBBELLS, MACHINE, PUSHUPS]
    assert options(yossi, names, 1) == [LEG_PRESS, HACK, "Smith Machine Squat"]


def test_what_is_already_part_of_today_is_not_offered(client, ids, names):
    noa = TestClient(client.app)
    log_in(noa, "noa@example.com")
    noa.post("/programs", json=plan(ids, [SQUAT, LEG_PRESS, BENCH]))
    noa.workout_id = start(noa)
    assert options(noa, names, 0) == [HACK, "Smith Machine Squat", "Front Barbell Squat"]
    # Swapped in for another place, or for this one: it is being done already
    swap(noa, ids, 2, HACK)
    swap(noa, ids, 0, "Smith Machine Squat")
    assert options(noa, names, 0) == ["Front Barbell Squat", "Goblet Squat", "Dumbbell Squat"]


def test_what_loads_an_injury_is_not_offered(yossi, ids, names):
    before = options(yossi, names, 0)
    yossi.post("/injuries", json={"area": "wrist"})
    with next(app.dependency_overrides[get_session]()) as session:
        loads = {one.name: one.loads_areas for one in session.exec(select(Exercise))}
    assert any("wrist" in loads[name] for name in before)
    assert not any("wrist" in loads[name] for name in options(yossi, names, 0))


def test_an_exercise_with_no_family_gets_an_empty_list(client, ids, names):
    noa = TestClient(client.app)
    log_in(noa, "noa@example.com")
    noa.post("/programs", json=plan(ids, [EXTENSION]))
    noa.workout_id = start(noa)
    assert options(noa, names, 0) == []


# Swapping and going back

def test_a_swap_is_for_this_workout_only(yossi, ids):
    assert swaps(yossi) == []
    assert swap(yossi, ids, 0, DUMBBELLS) == 204
    assert swaps(yossi) == [(0, ids[DUMBBELLS])]
    # The plan itself didn't change
    assert days_of(yossi)[0]["exercises"][0]["exercise_id"] == ids[BENCH]

    yossi.post(f"/workouts/{yossi.workout_id}/end")
    yossi.workout_id = start(yossi)
    assert swaps(yossi) == []


def test_choosing_again_replaces_the_first_choice(yossi, ids):
    swap(yossi, ids, 0, DUMBBELLS)
    assert swap(yossi, ids, 0, DUMBBELLS) == 204
    assert swap(yossi, ids, 0, MACHINE) == 204
    swap(yossi, ids, 1, LEG_PRESS)
    assert swaps(yossi) == [(0, ids[MACHINE]), (1, ids[LEG_PRESS])]


def test_going_back_touches_only_that_place(yossi, ids):
    swap(yossi, ids, 0, DUMBBELLS)
    swap(yossi, ids, 1, LEG_PRESS)
    assert undo(yossi, 0) == 204
    assert swaps(yossi) == [(1, ids[LEG_PRESS])]
    # Nothing to go back from is fine too
    assert undo(yossi, 0) == 204


def test_marking_as_done_keeps_the_swaps_and_another_day_clears_them(yossi, ids):
    first, second = (day["id"] for day in days_of(yossi))
    swap(yossi, ids, 0, DUMBBELLS)
    follow(yossi, yossi.workout_id, first, marked=[1])
    assert swaps(yossi) == [(0, ids[DUMBBELLS])]

    follow(yossi, yossi.workout_id, second)
    assert swaps(yossi, day=1) == []
    follow(yossi, yossi.workout_id, first)
    assert swaps(yossi) == []


# Counting

def test_sets_of_both_exercises_count(yossi, ids):
    log(yossi, ids, BENCH, times=2)
    swap(yossi, ids, 0, DUMBBELLS)
    assert done(yossi) == 0
    log(yossi, ids, DUMBBELLS)
    assert done(yossi) == 1


def test_after_going_back_only_the_planned_exercise_counts(yossi, ids):
    swap(yossi, ids, 0, DUMBBELLS)
    log(yossi, ids, DUMBBELLS, times=3)
    assert done(yossi) == 1
    undo(yossi, 0)
    assert done(yossi) == 0


def test_a_swap_to_an_exercise_of_the_same_day_does_not_count_twice(client, ids):
    noa = TestClient(client.app)
    log_in(noa, "noa@example.com")
    noa.post("/programs", json=plan(ids, [BENCH, FLY]))
    noa.workout_id = start(noa)
    swap(noa, ids, 0, FLY)
    log(noa, ids, FLY, times=3)
    assert done(noa) == 1
    log(noa, ids, FLY, times=3)
    assert done(noa) == 2


def test_the_plan_is_read_with_the_same_number_of_queries(yossi, ids):
    swap(yossi, ids, 0, DUMBBELLS)
    before = count_queries(yossi, "/programs/current")
    swap(yossi, ids, 1, LEG_PRESS)
    assert count_queries(yossi, "/programs/current") == before


# What is refused

def test_what_can_not_be_the_replacement(yossi, ids):
    assert swap(yossi, ids, 0, BENCH) == 422
    address = f"/workouts/{yossi.workout_id}/swaps/0"
    assert yossi.put(address, json={"exercise_id": 999999}).status_code == 422
    assert yossi.put(address, json={"exercise_id": "1"}).status_code == 422
    # Loads an injury, and isn't on the gentle list. The planned exercise doesn't load it
    yossi.post("/injuries", json={"area": "knee"})
    assert swap(yossi, ids, 0, SQUAT) == 422
    assert swaps(yossi) == []


def test_an_injured_exercise_is_swapped_until_it_heals_and_not_for_one_workout(yossi, ids):
    yossi.post("/injuries", json={"area": "knee"})
    assert swap(yossi, ids, 1, LEG_PRESS) == 409
    assert swap(yossi, ids, 0, DUMBBELLS) == 204


def test_places_and_workouts_that_do_not_exist(client, yossi, ids):
    def all_three(browser, workout_id, position):
        address = f"/workouts/{workout_id}/swaps/{position}"
        return [
            browser.get(f"{address}/options").status_code,
            browser.put(address, json={"exercise_id": ids[DUMBBELLS]}).status_code,
            browser.delete(address).status_code,
        ]

    assert all_three(yossi, yossi.workout_id, 2)[:2] == [404, 404]
    assert all_three(yossi, yossi.workout_id, 10) == [422, 422, 422]
    assert all_three(yossi, yossi.workout_id, -1) == [422, 422, 422]
    assert all_three(yossi, 999999, 0) == [404, 404, 404]
    # Someone else's workout answers like one that doesn't exist
    noa = TestClient(client.app)
    log_in(noa, "noa@example.com")
    assert all_three(noa, yossi.workout_id, 0) == [404, 404, 404]
    assert all_three(TestClient(app), yossi.workout_id, 0) == [401, 401, 401]

    # Without a plan there is nothing to swap
    follow(yossi, yossi.workout_id, None)
    assert all_three(yossi, yossi.workout_id, 0)[:2] == [404, 404]


def test_a_workout_that_ended_stays_as_it_was(yossi, ids):
    swap(yossi, ids, 0, DUMBBELLS)
    yossi.post(f"/workouts/{yossi.workout_id}/end")
    assert swap(yossi, ids, 0, MACHINE) == 409
    assert undo(yossi, 0) == 409
    assert yossi.get(f"/workouts/{yossi.workout_id}/swaps/0/options").status_code == 409
    assert swaps(yossi) == [(0, ids[DUMBBELLS])]


# What the coach sees

def test_the_history_says_what_was_done_instead_of_what(client, ids):
    dana, noa = TestClient(client.app), TestClient(client.app)
    log_in(dana, "dana@example.com", role="coach")
    log_in(noa, "noa@example.com")
    code = dana.post("/coach-code").json()["coach_code"]
    link_id = noa.post("/coach-links", json={"code": code}).json()["id"]
    dana.post(f"/coach-links/{link_id}/accept")
    trainee_id = dana.get("/coach-links").json()[0]["trainee_id"]
    dana.post(f"/trainees/{trainee_id}/programs", json=plan(ids, [BENCH, SQUAT]))

    noa.workout_id = start(noa)
    swap(noa, ids, 0, DUMBBELLS)
    log(noa, ids, DUMBBELLS)
    expected = [{"exercise_id": ids[DUMBBELLS], "instead_of": ids[BENCH]}]
    assert dana.get(f"/trainees/{trainee_id}/workouts/{noa.workout_id}").json()["swaps"] == expected
    assert noa.get(f"/workouts/history/{noa.workout_id}").json()["swaps"] == expected

    # A newer plan doesn't change what an old workout was
    noa.post(f"/workouts/{noa.workout_id}/end")
    dana.post(f"/trainees/{trainee_id}/programs", json=plan(ids, [SQUAT]))
    assert noa.get(f"/workouts/history/{noa.workout_id}").json()["swaps"] == expected

    # The coach leaves the site: the plan is gone, and the workout stays without the swap
    assert dana.post("/me/delete", json={"password": "mypassword1"}).status_code == 204
    detail = noa.get(f"/workouts/history/{noa.workout_id}").json()
    assert (len(detail["sets"]), detail["swaps"]) == (1, [])
    with next(app.dependency_overrides[get_session]()) as session:
        assert session.exec(select(WorkoutSwap)).all() == []
