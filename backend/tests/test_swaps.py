"""Doing another exercise instead of a blocked one until the injury heals, and what the coach sees."""

import pytest
from fastapi.testclient import TestClient
from sqlmodel import select

from database import get_session
from helpers import log_in
from main import app
from models import Exercise
from seed import refresh_exercises

SQUAT, LEG_PRESS, DEADLIFT, EXTENSION = "Barbell Squat", "Leg Press", "Barbell Deadlift", "Leg Extensions"


@pytest.fixture
def ids(client):
    with next(app.dependency_overrides[get_session]()) as session:
        refresh_exercises(session)
        return {exercise.name: exercise.id for exercise in session.exec(select(Exercise))}


@pytest.fixture
def yossi(client, ids):
    browser = TestClient(client.app)
    log_in(browser, "yossi@example.com")
    exercises = [{"exercise_id": ids[SQUAT], "sets": 3, "reps": 8}]
    browser.post("/programs", json={"name": "Legs", "days": [{"name": "A", "exercises": exercises}]})
    return browser


def swap(browser, ids, old, new):
    return browser.put(f"/exercises/{ids[old]}/swap", json={"exercise_id": ids[new]}).status_code


def swapped(browser):
    return browser.get("/programs/current").json()[0]["days"][0]["exercises"][0]["swap_exercise_id"]


def test_a_swap_stays_until_the_injury_heals(yossi, ids):
    injury = yossi.post("/injuries", json={"area": "lower_back"}).json()
    assert swapped(yossi) is None
    assert swap(yossi, ids, SQUAT, LEG_PRESS) == 204
    assert swapped(yossi) == ids[LEG_PRESS]
    # Another choice replaces the first
    assert swap(yossi, ids, SQUAT, EXTENSION) == 204
    assert swapped(yossi) == ids[EXTENSION]

    yossi.post(f"/injuries/{injury['id']}/resolve")
    assert swapped(yossi) is None
    # The same area hurts again months later: a new injury, so nothing is chosen yet
    yossi.post("/injuries", json={"area": "lower_back"})
    assert swapped(yossi) is None


def test_a_swap_that_a_new_injury_blocks_stops_counting(yossi, ids):
    yossi.post("/injuries", json={"area": "lower_back"})
    swap(yossi, ids, SQUAT, LEG_PRESS)
    yossi.post("/injuries", json={"area": "knee"})
    assert swapped(yossi) is None


def test_what_can_not_be_swapped(yossi, ids):
    assert swap(yossi, ids, SQUAT, LEG_PRESS) == 409
    yossi.post("/injuries", json={"area": "lower_back"})
    # Loads the lower back too, itself, and an exercise that doesn't exist
    assert swap(yossi, ids, SQUAT, DEADLIFT) == 422
    assert swap(yossi, ids, SQUAT, SQUAT) == 422
    assert yossi.put(f"/exercises/{ids[SQUAT]}/swap", json={"exercise_id": 999999}).status_code == 422
    assert TestClient(app).put(f"/exercises/{ids[SQUAT]}/swap", json={"exercise_id": 1}).status_code == 401


def test_going_back_to_the_plan(yossi, ids):
    yossi.post("/injuries", json={"area": "lower_back"})
    swap(yossi, ids, SQUAT, LEG_PRESS)
    assert yossi.delete(f"/exercises/{ids[SQUAT]}/swap").status_code == 204
    assert swapped(yossi) is None


def test_a_swap_is_only_for_the_one_who_chose_it(client, yossi, ids):
    noa = TestClient(app)
    log_in(noa, "noa@example.com")
    exercises = [{"exercise_id": ids[SQUAT], "sets": 3, "reps": 8}]
    noa.post("/programs", json={"name": "Legs", "days": [{"name": "A", "exercises": exercises}]})
    for browser in (yossi, noa):
        browser.post("/injuries", json={"area": "lower_back"})
    swap(yossi, ids, SQUAT, LEG_PRESS)
    assert swapped(noa) is None


@pytest.fixture
def dana(client, yossi):
    """Yossi's coach, linked."""
    coach = TestClient(client.app)
    log_in(coach, "dana@example.com", role="coach")
    code = coach.post("/coach-code").json()["coach_code"]
    link_id = yossi.post("/coach-links", json={"code": code}).json()["id"]
    coach.post(f"/coach-links/{link_id}/accept")
    return coach


def test_the_coach_sees_what_hurt_while_the_injury_is_open(dana, yossi, ids):
    trainee_id = dana.get("/coach-links").json()[0]["trainee_id"]
    injury = yossi.post("/injuries", json={"area": "knee"}).json()
    for hurt in (True, True, False):
        workout_id = yossi.post("/sets", json={"exercise_id": ids[SQUAT], "weight_kg": 60, "reps": 8}).json()["workout_id"]
        yossi.post(f"/workouts/{workout_id}/end")
        yossi.post(f"/workouts/{workout_id}/feel", json={"answers": [{"exercise_id": ids[SQUAT], "area": "knee", "hurt": hurt}]})
    reports = dana.get(f"/trainees/{trainee_id}/pain").json()
    assert [(one["exercise_id"], one["area"], one["times"]) for one in reports] == [(ids[SQUAT], "knee", 2)]

    yossi.post(f"/injuries/{injury['id']}/resolve")
    assert dana.get(f"/trainees/{trainee_id}/pain").json() == []


def test_pain_is_only_for_the_linked_coach(client, dana, yossi):
    trainee_id = dana.get("/coach-links").json()[0]["trainee_id"]
    stranger = TestClient(client.app)
    log_in(stranger, "avi@example.com", role="coach")
    assert stranger.get(f"/trainees/{trainee_id}/pain").status_code == 404
    assert yossi.get(f"/trainees/{trainee_id}/pain").status_code in (403, 404)
