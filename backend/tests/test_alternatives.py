"""Offering something else instead of an exercise that loads an injured area."""

import pytest
from fastapi.testclient import TestClient
from sqlmodel import select

from alternatives import load_gentle
from database import get_session
from helpers import log_in
from main import app
from models import Exercise
from seed import fill_loads_areas, load_library


@pytest.fixture
def library(client):
    """Marks the library, and returns every exercise by id."""
    with next(app.dependency_overrides[get_session]()) as session:
        fill_loads_areas(session)
        return {exercise.id: exercise for exercise in session.exec(select(Exercise))}


@pytest.fixture
def yossi(client):
    browser = TestClient(client.app)
    log_in(browser, "yossi@example.com")
    return browser


def alternatives(browser, library, name):
    exercise_id = next(e.id for e in library.values() if e.name == name)
    return browser.get(f"/exercises/{exercise_id}/alternatives").json()


def test_nothing_to_replace_without_an_injury(yossi, library):
    assert alternatives(yossi, library, "Barbell Bench Press - Medium Grip") == []


def test_a_hurt_shoulder_still_gets_chest_exercises_with_a_warning(yossi, library):
    yossi.post("/injuries", json={"area": "shoulder"})
    offered = alternatives(yossi, library, "Barbell Bench Press - Medium Grip")
    assert {library[o["exercise_id"]].name for o in offered} <= set(load_gentle()["shoulder"])
    assert all(library[o["exercise_id"]].primary_muscle == "chest" for o in offered)
    assert len(offered) == 3
    assert all(o["caution"] and not o["other_muscle"] for o in offered)


def test_the_same_muscle_without_the_injured_area_comes_first(yossi, library):
    yossi.post("/injuries", json={"area": "back"})
    offered = alternatives(yossi, library, "Barbell Squat")
    assert len(offered) == 3
    for one in offered:
        exercise = library[one["exercise_id"]]
        assert exercise.primary_muscle == "quadriceps" and "back" not in exercise.loads_areas
        assert not one["caution"]


def test_another_muscle_when_the_same_one_has_nothing(yossi, library):
    yossi.post("/injuries", json={"area": "knee"})
    offered = alternatives(yossi, library, "Barbell Squat")
    assert len(offered) == 3
    for one in offered:
        assert one["other_muscle"] and "knee" not in library[one["exercise_id"]].loads_areas


def test_gentle_names_are_real_exercises():
    names = {exercise.name for exercise in load_library()}
    assert all(set(listed) <= names for listed in load_gentle().values())


def test_unknown_exercise_and_login(client, yossi):
    assert yossi.get("/exercises/999999/alternatives").status_code == 404
    assert TestClient(client.app).get("/exercises/1/alternatives").status_code == 401


def test_a_strongman_press_is_replaced_by_chest_work_not_by_legs(yossi, library):
    yossi.post("/injuries", json={"area": "shoulder"})
    offered = alternatives(yossi, library, "Forward Drag with Press")
    assert offered and all(library[o["exercise_id"]].primary_muscle == "chest" for o in offered)


@pytest.mark.parametrize("name", ["Bent Over Barbell Row", "Wide-Grip Lat Pulldown"])
def test_a_hurt_shoulder_still_gets_back_exercises_with_a_warning(yossi, library, name):
    yossi.post("/injuries", json={"area": "shoulder"})
    offered = alternatives(yossi, library, name)
    muscle = next(e.primary_muscle for e in library.values() if e.name == name)
    assert any(o["caution"] and library[o["exercise_id"]].primary_muscle == muscle for o in offered)
