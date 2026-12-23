import re
from pathlib import Path

from sqlmodel import Session, SQLModel, create_engine, select

from models import Exercise
from seed import (
    BREATHING,
    KNEE_FACT,
    LIBRARY_FIELDS,
    TYPO_PATTERN,
    load_hebrew_instructions,
    load_hebrew_names,
    load_library,
    refresh_exercises,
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


def test_existing_rows_follow_the_files():
    session = seeded_session()
    squat = session.exec(select(Exercise).where(Exercise.name == "Barbell Squat")).one()
    expected = {field: getattr(squat, field) for field in LIBRARY_FIELDS}
    squat.name_he, squat.instructions, squat.instructions_he, squat.loads_areas = None, [], ["צעד ישן"], ["neck"]
    session.add(squat)
    session.commit()
    refresh_exercises(session)
    session.refresh(squat)
    assert {field: getattr(squat, field) for field in LIBRARY_FIELDS} == expected


def test_every_exercise_has_hebrew_steps():
    steps_of = load_hebrew_instructions()
    assert set(steps_of) == {exercise.name for exercise in load_library()}
    for name, steps in steps_of.items():
        assert steps and all(step.strip() for step in steps), name


def test_spelling_mistakes_in_the_english_steps_are_fixed():
    text = " ".join(step for exercise in load_library() for step in exercise.instructions)
    assert not TYPO_PATTERN.search(text)
    assert "ketttlebells" not in text and "kettlebells" in text


def test_no_exercise_says_that_knees_past_the_toes_are_a_mistake():
    exercises = {exercise.name: exercise for exercise in load_library()}
    for exercise in exercises.values():
        # A stretch on one leg isn't a squat
        if exercise.category == "stretching":
            continue
        english, hebrew = " ".join(exercise.instructions), " ".join(exercise.instructions_he)
        assert not re.search(r"undue stress|(beyond|past) (your|the) toes(?!, and that is fine)", english), exercise.name
        assert not re.search(r"(עובר\S*|לעבור|יעברו) את (קו )?(ה)?(בהונות|אצבעות)(?!, וזה תקין)", hebrew), exercise.name
    assert KNEE_FACT in " ".join(exercises["Barbell Squat"].instructions)


def test_breathing_out_is_on_the_hard_part():
    exercises = {exercise.name: exercise for exercise in load_library()}
    english = " ".join(step for exercise in exercises.values() for step in exercise.instructions)
    for wrong, right in BREATHING.items():
        assert wrong not in english and right in english, wrong
    # The way back up, in both languages
    for name in ("Hyperextensions (Back Extensions)", "Stiff-Legged Dumbbell Deadlift", "Smith Machine Stiff-Legged Deadlift"):
        breathing = [step for step in exercises[name].instructions_he if re.search("שאיפה|שאף|נשיפה|נשוף", step)]
        assert re.search("נשיפה|נשוף", breathing[-1]), name


def test_seeding_stores_the_hebrew_instructions():
    session = seeded_session()
    squat = session.exec(select(Exercise).where(Exercise.name == "Barbell Squat")).one()
    assert squat.instructions_he == load_hebrew_instructions()["Barbell Squat"]



def test_every_exercise_photo_is_part_of_the_site():
    photos = Path(__file__).parents[2] / "frontend/public/assets/photos-1"
    for exercise in seeded_session().exec(select(Exercise)):
        for path in filter(None, [exercise.image_start, exercise.image_end]):
            for size in ["small", "large"]:
                assert (photos / size / path).with_suffix(".webp").is_file(), f"{size} photo of {exercise.name}"
