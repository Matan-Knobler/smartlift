"""Offering something else instead of an exercise that loads an injured area."""

import pytest
from fastapi.testclient import TestClient
from sqlmodel import select

from routers.alternatives import FAMILIAR_PATH, GENTLE_PATH, load_json, pick
from database import get_session
from helpers import log_in
from main import app
from models import Exercise
from seed import load_library, refresh_exercises


@pytest.fixture
def library(client):
    """Marks the library, and returns every exercise by id."""
    with next(app.dependency_overrides[get_session]()) as session:
        refresh_exercises(session)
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
    assert {library[o["exercise_id"]].name for o in offered} <= set(load_json(GENTLE_PATH)["shoulder"])
    assert all(library[o["exercise_id"]].primary_muscle == "chest" for o in offered)
    assert len(offered) == 3
    assert all(o["caution"] and not o["other_muscle"] for o in offered)


# What a trainee should see first. Each line was read by a person, so a change in the rule shows up here
EXPECTED = [
    ("lower_back", "Barbell Squat", "Leg Press"),
    ("lower_back", "Romanian Deadlift", "Lying Leg Curls"),
    ("lower_back", "Barbell Deadlift", "Barbell Hip Thrust"),
    ("lower_back", "Bent Over Barbell Row", "Lying T-Bar Row"),
    ("lower_back", "Standing Military Press", "Machine Shoulder (Military) Press"),
    ("lower_back", "Crunches", "Plank"),
    ("hip", "Barbell Squat", "Leg Extensions"),
    ("knee", "Barbell Squat", "Barbell Hip Thrust"),
    ("knee", "Lying Leg Curls", "Romanian Deadlift"),
    ("wrist", "Barbell Bench Press - Medium Grip", "Butterfly"),
    ("wrist", "Barbell Curl", "Dumbbell Bicep Curl"),
    ("elbow", "Wide-Grip Lat Pulldown", "Straight-Arm Pulldown"),
    ("neck", "Dumbbell Shoulder Press", "Side Lateral Raise"),
    ("upper_back", "Barbell Deadlift", "Hyperextensions (Back Extensions)"),
    ("ankle", "Dumbbell Lunges", "Leg Press"),
]


@pytest.mark.parametrize("area, name, first", EXPECTED)
def test_the_first_suggestion_is_a_sensible_one(yossi, library, area, name, first):
    yossi.post("/injuries", json={"area": area})
    offered = alternatives(yossi, library, name)
    assert library[offered[0]["exercise_id"]].name == first
    assert offered[0]["other_muscle"] == (library[offered[0]["exercise_id"]].primary_muscle != next(
        e.primary_muscle for e in library.values() if e.name == name))


def test_nothing_offered_without_a_warning_loads_the_injury(library):
    """Every familiar exercise with every area it loads."""
    everything = list(library.values())
    familiar = {name for names in load_json(FAMILIAR_PATH).values() for name in names}
    for original in everything:
        if original.name not in familiar:
            continue
        for area in original.loads_areas:
            for offer in pick(original, [e for e in everything if e is not original], {area}):
                offered = library[offer.exercise_id]
                assert offer.caution or area not in offered.loads_areas, (area, original.name, offered.name)
                assert offered.category != "olympic weightlifting", (area, original.name, offered.name)


def test_an_exercise_that_hurt_is_not_offered_again(yossi, library):
    ids = {exercise.name: exercise_id for exercise_id, exercise in library.items()}
    injury = yossi.post("/injuries", json={"area": "shoulder"}).json()
    bench = "Barbell Bench Press - Medium Grip"
    first = alternatives(yossi, library, bench)[0]["exercise_id"]

    workout_id = yossi.post("/sets", json={"exercise_id": first, "weight_kg": 20, "reps": 8}).json()["workout_id"]
    yossi.post(f"/workouts/{workout_id}/end")
    answer = {"exercise_id": first, "area": "shoulder", "hurt": True}
    assert yossi.post(f"/workouts/{workout_id}/feel", json={"answers": [answer]}).status_code == 204
    assert first not in [offer["exercise_id"] for offer in alternatives(yossi, library, bench)]

    # Healed, and later the same area again: a new injury starts with a clean slate
    yossi.post(f"/injuries/{injury['id']}/resolve")
    yossi.post("/injuries", json={"area": "shoulder"})
    assert first in [offer["exercise_id"] for offer in alternatives(yossi, library, bench)]
    assert ids[bench] not in [offer["exercise_id"] for offer in alternatives(yossi, library, bench)]


def test_the_lists_use_real_names():
    names = {exercise.name for exercise in load_library()}
    for path in (GENTLE_PATH, FAMILIAR_PATH):
        assert all(set(listed) <= names for listed in load_json(path).values())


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
