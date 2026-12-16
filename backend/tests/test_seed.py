from sqlmodel import Session, SQLModel, create_engine, select

from models import Exercise
from seed import (
    fill_hebrew_instructions,
    fill_hebrew_names,
    load_hebrew_instructions,
    load_hebrew_names,
    load_library,
    seed_exercises,
)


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


def test_every_library_exercise_has_a_hebrew_name():
    names_he = load_hebrew_names()
    missing = [exercise.name for exercise in load_library() if not names_he.get(exercise.name, "").strip()]
    assert missing == []


def test_no_hebrew_name_belongs_to_a_missing_exercise():
    # A typo in the English key would silently leave the real exercise without a name
    english = {exercise.name for exercise in load_library()}
    assert set(load_hebrew_names()) <= english


def test_seeding_stores_the_hebrew_name():
    session = seeded_session()
    squat = session.exec(select(Exercise).where(Exercise.name == "Barbell Squat")).one()
    assert squat.name_he == load_hebrew_names()["Barbell Squat"]


def test_existing_rows_without_a_hebrew_name_get_one():
    session = seeded_session()
    for exercise in session.exec(select(Exercise)).all():
        exercise.name_he = None
        session.add(exercise)
    session.commit()
    fill_hebrew_names(session)
    assert all(row.name_he for row in session.exec(select(Exercise)).all())


def test_a_name_that_is_already_set_is_not_overwritten():
    session = seeded_session()
    squat = session.exec(select(Exercise).where(Exercise.name == "Barbell Squat")).one()
    squat.name_he = "שם שהמשתמש בחר"
    session.add(squat)
    session.commit()
    fill_hebrew_names(session)
    session.refresh(squat)
    assert squat.name_he == "שם שהמשתמש בחר"


def test_hebrew_instructions_match_the_english_ones_step_for_step():
    # Same number of steps, so a step in one language is always the step in the other
    english = {exercise.name: exercise.instructions for exercise in load_library()}
    for name, steps in load_hebrew_instructions().items():
        assert name in english, name
        assert len(steps) == len(english[name]), name
        assert all(step.strip() for step in steps), name


def test_seeding_stores_the_hebrew_instructions():
    session = seeded_session()
    squat = session.exec(select(Exercise).where(Exercise.name == "Barbell Squat")).one()
    assert squat.instructions_he == load_hebrew_instructions()["Barbell Squat"]
    # An exercise that wasn't translated yet has none, and the app falls back to English
    untranslated = next(name for name in load_hebrew_names() if name not in load_hebrew_instructions())
    row = session.exec(select(Exercise).where(Exercise.name == untranslated)).one()
    assert row.instructions_he == []


def test_existing_rows_get_hebrew_instructions_and_keep_edited_ones():
    session = seeded_session()
    squat = session.exec(select(Exercise).where(Exercise.name == "Barbell Squat")).one()
    deadlift = session.exec(select(Exercise).where(Exercise.name == "Barbell Deadlift")).one()
    squat.instructions_he = []
    deadlift.instructions_he = ["צעד שנערך ידנית"]
    session.add(squat)
    session.add(deadlift)
    session.commit()
    fill_hebrew_instructions(session)
    session.refresh(squat)
    session.refresh(deadlift)
    assert squat.instructions_he == load_hebrew_instructions()["Barbell Squat"]
    assert deadlift.instructions_he == ["צעד שנערך ידנית"]
