"""Which body areas each library exercise is marked as loading."""

from typing import get_args

from sqlmodel import Session, SQLModel, create_engine, select

import pytest

from exercise_load import BY_MUSCLE, BY_NAME
from models import Exercise
from schemas import BodyArea
from seed import load_area_overrides, load_library, refresh_exercises, seed_exercises


def library_session() -> Session:
    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine)
    session = Session(engine)
    seed_exercises(session)
    return session


def areas_of(session: Session, name: str) -> list[str]:
    return session.exec(select(Exercise).where(Exercise.name == name)).one().loads_areas


def test_every_muscle_in_the_library_has_a_rule():
    assert {exercise.primary_muscle for exercise in load_library()} <= set(BY_MUSCLE)


def test_rules_and_overrides_use_real_names_and_areas():
    overrides = load_area_overrides()
    assert set(overrides) <= {exercise.name for exercise in load_library()}
    for areas in [*BY_MUSCLE.values(), *(areas for _, areas in BY_NAME), *overrides.values()]:
        assert set(areas) <= set(get_args(BodyArea))


@pytest.mark.parametrize("name, areas", [
    # The hands reach back to hold a bar that lies on the shoulders
    ("Barbell Squat", {"knee", "hip", "lower_back", "shoulder"}),
    ("Smith Machine Squat", {"knee", "hip", "lower_back", "shoulder"}),
    ("Dumbbell Squat", {"knee", "hip"}),
    ("Hack Squat", {"knee", "hip"}),
    ("Front Barbell Squat", {"knee", "hip", "lower_back", "shoulder", "wrist"}),
    ("Leg Press", {"knee", "hip"}),
    ("Leg Extensions", {"knee"}),
    # The knees stay almost straight
    ("Romanian Deadlift", {"hip", "lower_back", "upper_back"}),
    # A fast lift from the floor loads almost everything. It used to be offered for a hurt back
    ("Power Clean", {"knee", "hip", "lower_back", "upper_back", "shoulder", "elbow", "wrist"}),
    ("Pushups", {"shoulder", "elbow", "wrist"}),
    ("Butterfly", {"shoulder"}),
    ("Standing Military Press", {"neck", "shoulder", "elbow", "wrist", "lower_back"}),
    ("Machine Shoulder (Military) Press", {"neck", "shoulder", "elbow", "wrist"}),
    ("Bent Over Barbell Row", {"upper_back", "lower_back", "shoulder", "elbow"}),
    ("Lying T-Bar Row", {"upper_back", "shoulder", "elbow"}),
    ("Barbell Curl", {"elbow", "wrist"}),
    ("Hammer Curls", {"elbow"}),
    # Exceptions from the file
    ("Dead Bug", set()),
    ("Straight-Arm Pulldown", {"shoulder", "upper_back"}),
])
def test_what_an_exercise_loads(name, areas):
    with library_session() as session:
        refresh_exercises(session)
        assert set(areas_of(session, name)) == areas


def test_fill_corrects_a_row_that_is_out_of_date():
    with library_session() as session:
        squat = session.exec(select(Exercise).where(Exercise.name == "Barbell Squat")).one()
        squat.loads_areas = ["neck"]
        session.add(squat)
        session.commit()
        refresh_exercises(session)
        assert areas_of(session, "Barbell Squat") == ["hip", "knee", "lower_back", "shoulder"]
