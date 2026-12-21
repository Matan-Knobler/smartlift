"""Which body areas each library exercise is marked as loading."""

from typing import get_args

from sqlmodel import Session, SQLModel, create_engine, select

from models import Exercise
from schemas import BodyArea
from seed import AREAS_BY_MUSCLE, fill_loads_areas, load_area_overrides, load_library, seed_exercises


def library_session() -> Session:
    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine)
    session = Session(engine)
    seed_exercises(session)
    return session


def areas_of(session: Session, name: str) -> list[str]:
    return session.exec(select(Exercise).where(Exercise.name == name)).one().loads_areas


def test_every_muscle_in_the_library_has_a_rule():
    assert {exercise.primary_muscle for exercise in load_library()} <= set(AREAS_BY_MUSCLE)


def test_rules_and_overrides_use_real_names_and_areas():
    overrides = load_area_overrides()
    assert set(overrides) <= {exercise.name for exercise in load_library()}
    for areas in [*AREAS_BY_MUSCLE.values(), *overrides.values()]:
        assert set(areas) <= set(get_args(BodyArea))


def test_fill_uses_the_muscle_rule_unless_overridden():
    with library_session() as session:
        fill_loads_areas(session)
        assert areas_of(session, "Barbell Squat") == ["knee", "hip", "back"]
        assert areas_of(session, "Leg Extensions") == ["knee"]


def test_fill_corrects_a_row_that_is_out_of_date():
    with library_session() as session:
        squat = session.exec(select(Exercise).where(Exercise.name == "Barbell Squat")).one()
        squat.loads_areas = ["neck"]
        session.add(squat)
        session.commit()
        fill_loads_areas(session)
        assert areas_of(session, "Barbell Squat") == ["knee", "hip", "back"]
