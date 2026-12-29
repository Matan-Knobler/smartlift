"""Exercises in a plan that load an injured area."""

import pytest
from fastapi.testclient import TestClient
from sqlmodel import select

from routers.alternatives import GENTLE_PATH, load_json
from database import get_session
from helpers import log_in
from main import app
from models import Exercise
from seed import refresh_exercises


def person(client, email, role="trainee"):
    browser = TestClient(client.app)
    log_in(browser, email, role=role)
    return browser


@pytest.fixture
def ids(client):
    """Marks the library, and returns the ids of a knee exercise and a chest one."""
    with next(app.dependency_overrides[get_session]()) as session:
        refresh_exercises(session)
        return [
            session.exec(select(Exercise.id).where(Exercise.name == name)).one()
            for name in ("Leg Extensions", "Barbell Bench Press - Medium Grip")
        ]


@pytest.fixture
def yossi(client):
    return person(client, "yossi@example.com")


def plan(ids):
    exercises = [{"exercise_id": exercise_id, "sets": 3, "reps": 8} for exercise_id in ids]
    return {"name": "Full", "days": [{"name": "A", "exercises": exercises}]}


def blocked(program):
    return [exercise["blocked_by"] for exercise in program["days"][0]["exercises"]]


def test_only_what_loads_the_injured_area_is_blocked(yossi, ids):
    yossi.post("/programs", json=plan(ids))
    assert blocked(yossi.get("/programs/current").json()[0]) == [[], []]
    yossi.post("/injuries", json={"area": "knee"})
    assert blocked(yossi.get("/programs/current").json()[0]) == [["knee"], []]


def test_the_plan_is_back_to_normal_after_the_injury(yossi, ids):
    yossi.post("/programs", json=plan(ids))
    injury_id = yossi.post("/injuries", json={"area": "shoulder"}).json()["id"]
    yossi.post(f"/injuries/{injury_id}/resolve")
    assert blocked(yossi.get("/programs/current").json()[0]) == [[], []]


def test_the_coach_sees_the_full_plan_with_the_trainees_injuries(client, yossi, ids):
    dana = person(client, "dana@example.com", role="coach")
    code = dana.post("/coach-code").json()["coach_code"]
    link_id = yossi.post("/coach-links", json={"code": code}).json()["id"]
    dana.post(f"/coach-links/{link_id}/accept")
    trainee_id = dana.get("/coach-links").json()[0]["trainee_id"]
    dana.post(f"/trainees/{trainee_id}/programs", json=plan(ids))
    # The coach's own injury must not mark the trainee's plan
    dana.post("/injuries", json={"area": "knee"})
    yossi.post("/injuries", json={"area": "shoulder"})
    program = dana.get(f"/trainees/{trainee_id}/programs/current").json()
    assert blocked(program) == [[], ["shoulder"]]


def test_a_new_exercise_that_loads_an_injury_is_refused(yossi, ids):
    yossi.post("/injuries", json={"area": "knee"})
    assert yossi.post("/programs", json=plan(ids)).status_code == 422
    assert yossi.get("/programs/current").json() == []


def test_what_was_already_in_the_plan_may_stay(yossi, ids):
    yossi.post("/programs", json=plan(ids))
    yossi.post("/injuries", json={"area": "knee"})
    assert yossi.post("/programs", json=plan(ids)).status_code == 201


def test_a_gentle_exercise_may_be_added(client, yossi, ids):
    with next(app.dependency_overrides[get_session]()) as session:
        gentle_id = session.exec(
            select(Exercise.id).where(Exercise.name == "Dumbbell Bench Press with Neutral Grip")
        ).one()
    yossi.post("/injuries", json={"area": "shoulder"})
    assert yossi.post("/programs", json=plan([gentle_id])).status_code == 201


def test_the_marks_match_what_saving_refuses(yossi, ids):
    assert yossi.get("/programs/injury-marks").json() == []
    yossi.post("/injuries", json={"area": "shoulder"})
    marks = {mark["exercise_id"]: mark for mark in yossi.get("/programs/injury-marks").json()}
    knee_id, chest_id = ids
    assert knee_id not in marks
    assert marks[chest_id] == {"exercise_id": chest_id, "areas": ["shoulder"], "caution": False}
    careful = [exercise_id for exercise_id, mark in marks.items() if mark["caution"]]
    assert len(careful) == len(load_json(GENTLE_PATH)["shoulder"])
    assert yossi.post("/programs", json=plan(careful)).status_code == 201


def test_the_coach_gets_the_marks_of_the_trainee(client, yossi, ids):
    dana = person(client, "dana@example.com", role="coach")
    code = dana.post("/coach-code").json()["coach_code"]
    link_id = yossi.post("/coach-links", json={"code": code}).json()["id"]
    dana.post(f"/coach-links/{link_id}/accept")
    trainee_id = dana.get("/coach-links").json()[0]["trainee_id"]
    dana.post("/injuries", json={"area": "shoulder"})
    yossi.post("/injuries", json={"area": "knee"})
    marks = dana.get(f"/trainees/{trainee_id}/programs/injury-marks").json()
    areas = {area for mark in marks for area in mark["areas"]}
    assert areas == {"knee"}
    stranger = person(client, "noa@example.com", role="coach")
    assert stranger.get(f"/trainees/{trainee_id}/programs/injury-marks").status_code == 404
