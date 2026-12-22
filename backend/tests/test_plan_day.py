"""A workout that follows a day of a plan: every workout starts from zero, and the plan shows the last one."""

import pytest
from fastapi.testclient import TestClient

from helpers import log_in
from main import app

PLAN = {
    "name": "Two days",
    "days": [
        {"name": "Legs", "exercises": [{"exercise_id": 1, "sets": 2, "reps": 8}, {"exercise_id": 2, "sets": 1, "reps": 8}]},
        {"name": "Push", "exercises": [{"exercise_id": 1, "sets": 1, "reps": 5}]},
    ],
}


@pytest.fixture
def yossi(client):
    log_in(client, "yossi@example.com")
    client.post("/programs", json=PLAN)
    return client


def days(browser):
    return browser.get("/programs/current").json()[0]["days"]


def start(browser, day_id, marked=()):
    workout = browser.post("/workouts").json()
    return workout["id"], follow(browser, workout["id"], day_id, marked)


def follow(browser, workout_id, day_id, marked=()):
    return browser.put(f"/workouts/{workout_id}/plan", json={"program_day_id": day_id, "marked_done": list(marked)})


def log(browser, exercise_id, times=1):
    for _ in range(times):
        assert browser.post("/sets", json={"exercise_id": exercise_id, "weight_kg": 50, "reps": 8}).status_code == 201


def test_every_workout_starts_from_zero(yossi):
    legs = days(yossi)[0]["id"]
    assert days(yossi)[0]["last"] is None

    first, answer = start(yossi, legs)
    assert answer.json()["program_day_id"] == legs
    log(yossi, 1, times=2)
    assert days(yossi)[0]["last"] == {"workout_id": first, "started_at": answer.json()["started_at"], "done": 1, "swaps": []}
    log(yossi, 2)
    assert days(yossi)[0]["last"]["done"] == 2
    yossi.post(f"/workouts/{first}/end")

    second, _ = start(yossi, legs)
    assert days(yossi)[0]["last"]["workout_id"] == second
    assert days(yossi)[0]["last"]["done"] == 0
    # The other day was never done
    assert days(yossi)[1]["last"] is None


def test_marking_an_exercise_as_done_by_hand(yossi):
    legs = days(yossi)[0]["id"]
    workout_id, _ = start(yossi, legs)
    log(yossi, 1)
    assert days(yossi)[0]["last"]["done"] == 0
    assert follow(yossi, workout_id, legs, marked=[0, 0]).json()["marked_done"] == [0]
    assert days(yossi)[0]["last"]["done"] == 1
    follow(yossi, workout_id, legs)
    assert days(yossi)[0]["last"]["done"] == 0


def test_an_exercise_that_appears_twice_fills_its_first_place_first(yossi):
    exercise = {"exercise_id": 1, "sets": 2, "reps": 8}
    yossi.post("/programs", json={"name": "Twice", "days": [{"name": "A", "exercises": [exercise, exercise]}]})
    start(yossi, days(yossi)[0]["id"])
    log(yossi, 1, times=3)
    assert days(yossi)[0]["last"]["done"] == 1


def test_what_a_workout_can_not_follow(yossi):
    legs = days(yossi)[0]["id"]
    workout_id, _ = start(yossi, legs)
    assert follow(yossi, workout_id, legs, marked=[2]).status_code == 422
    assert follow(yossi, workout_id, 999999).status_code == 422
    assert follow(yossi, workout_id, None, marked=[0]).status_code == 422
    assert follow(yossi, workout_id, None).json()["program_day_id"] is None

    # A day of a plan that was replaced, and a day of someone else's plan
    yossi.post("/programs", json=PLAN)
    assert follow(yossi, workout_id, legs).status_code == 422
    noa = TestClient(app)
    log_in(noa, "noa@example.com")
    noa.post("/programs", json=PLAN)
    assert follow(yossi, workout_id, days(noa)[0]["id"]).status_code == 422
    assert follow(noa, workout_id, days(noa)[0]["id"]).status_code == 404

    yossi.post(f"/workouts/{workout_id}/end")
    assert follow(yossi, workout_id, days(yossi)[0]["id"]).status_code == 409


def test_the_coach_sees_the_last_workout_of_the_plan_they_sent(client):
    dana, yossi = TestClient(app), TestClient(app)
    log_in(dana, "dana@example.com", role="coach")
    log_in(yossi, "yossi@example.com")
    code = dana.post("/coach-code").json()["coach_code"]
    link_id = yossi.post("/coach-links", json={"code": code}).json()["id"]
    dana.post(f"/coach-links/{link_id}/accept")
    trainee_id = dana.get("/coach-links").json()[0]["trainee_id"]
    dana.post(f"/trainees/{trainee_id}/programs", json=PLAN)

    workout_id, _ = start(yossi, days(yossi)[1]["id"])
    log(yossi, 1)
    seen = dana.get(f"/trainees/{trainee_id}/programs/current").json()["days"]
    assert (seen[0]["last"], seen[1]["last"]["done"]) == (None, 1)

    # The coach leaves the site: their plan goes, and the trainee's workout stays
    assert dana.post("/me/delete", json={"password": "mypassword1"}).status_code == 204
    current = yossi.get("/workouts/current").json()
    assert (current["id"], current["program_day_id"]) == (workout_id, None)
