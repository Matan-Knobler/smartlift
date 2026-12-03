from sqlmodel import Session, SQLModel, create_engine, select

from models import Exercise
from seed import load_library, seed_exercises


def seeded_session():
    """An in-memory database filled once by the seed."""
    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine)
    session = Session(engine)
    seed_exercises(session)
    return session


def test_seed_runs_only_once():
    session = seeded_session()
    # A second start of the server must not add the same exercises again
    seed_exercises(session)
    count = len(session.exec(select(Exercise)).all())
    assert count == len(load_library())


def test_library_fields_are_read():
    session = seeded_session()
    squat = session.exec(select(Exercise).where(Exercise.name == "Barbell Squat")).one()
    assert squat.primary_muscle == "quadriceps"
    # Read back from the database as a real list, not as JSON text
    assert squat.secondary_muscles == ["calves", "glutes", "hamstrings", "lower back"]
    assert squat.category == "strength"
    assert squat.level == "beginner"
    assert squat.equipment == "barbell"
    assert squat.image_start == "Barbell_Squat/0.jpg"
    assert squat.image_end == "Barbell_Squat/1.jpg"
    assert len(squat.instructions) == 6


def test_exercise_without_images_is_kept():
    # A few library entries have no images; they must load, just without pictures
    session = seeded_session()
    halo = session.exec(select(Exercise).where(Exercise.name == "Kettlebell Halo")).one()
    assert halo.image_start is None
    assert halo.image_end is None