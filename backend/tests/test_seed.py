import json
import re
from pathlib import Path

import pytest
from sqlmodel import Session, SQLModel, create_engine, select

from exercise_corrections import KNEE_FACT, PATTERNS, TYPO_PATTERN, corrected
from models import Exercise
from seed import (
    LIBRARY_FIELDS,
    LIBRARY_PATH,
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


def test_an_exercise_that_left_the_files_stays_as_it_was():
    # Someone may have logged sets with it. The server must still start, and still refresh all the others
    session = seeded_session()
    gone = Exercise(name="No Longer In The File", name_he="שם ישן", primary_muscle="chest", category="strength", level="beginner")
    squat = session.exec(select(Exercise).where(Exercise.name == "Barbell Squat")).one()
    squat.name_he = None
    session.add_all([gone, squat])
    session.commit()
    refresh_exercises(session)
    session.refresh(gone)
    session.refresh(squat)
    assert gone.name_he == "שם ישן"
    assert squat.name_he == load_hebrew_names()["Barbell Squat"]


def test_every_exercise_has_hebrew_steps():
    steps_of = load_hebrew_instructions()
    assert set(steps_of) == {exercise.name for exercise in load_library()}
    for name, steps in steps_of.items():
        assert steps and all(step.strip() for step in steps), name


def test_spelling_mistakes_in_the_english_steps_are_fixed():
    text = " ".join(step for exercise in load_library() for step in exercise.instructions)
    assert not TYPO_PATTERN.search(text)
    assert "ketttlebells" not in text and "kettlebells" in text


def test_every_correction_is_needed_and_nothing_is_left():
    with open(LIBRARY_PATH, encoding="utf-8") as file:
        published = [step for entry in json.load(file) for step in entry["instructions"]]
    shown = [corrected(step) for step in published]
    for wrong, _ in PATTERNS:
        assert any(wrong.search(step) for step in published), wrong.pattern
        assert not any(wrong.search(step) for step in shown), wrong.pattern


@pytest.mark.parametrize("name, english, hebrew", [
    ("Barbell Squat", KNEE_FACT, "וזה תקין"),
    ("Dumbbell Lunges", KNEE_FACT, "וזה תקין"),
    ("Barbell Bench Press - Medium Grip", "slowly and with control", "לאט ובשליטה"),
    ("Upright Barbell Row", "until your elbows are at shoulder height", "המרפקים בגובה הכתפיים"),
    ("Pushups", "about shoulder width apart", "ברוחב הכתפיים בערך"),
    ("Cable Crunch", "keep the lower back straight", "הגב התחתון ישר"),
    ("Hyperextensions (Back Extensions)", "initial position as you exhale", "חזרה לעמדת ההתחלה תוך כדי נשיפה"),
    ("Reverse Crunch", "While exhaling, move your legs", "תוך כדי נשיפה, הזז את הרגליים"),
    ("Side Lateral Raise", "the palms facing down", "כפות הידיים פונות למטה"),
    ("Leg Press", "lower back stay on the pad", "הגב התחתון נשארים צמודים לכרית"),
    ("Romanian Deadlift", "stop just below the knees", "עצור מעט מתחת לברכיים"),
    ("Plank", "as long as your body stays straight", "כל עוד הוא נשאר ישר"),
])
def test_both_languages_say_the_corrected_thing(name, english, hebrew):
    exercise = next(exercise for exercise in load_library() if exercise.name == name)
    assert english in " ".join(exercise.instructions)
    assert hebrew in " ".join(exercise.instructions_he)


def test_the_hebrew_steps_dont_bring_the_mistakes_back():
    for name, steps in load_hebrew_instructions().items():
        text = " ".join(steps)
        assert not re.search("פי שניים|פי 2|פשיטת יתר|יתר על המידה על", text), name
        assert not re.search("(מוזג|שופך) מים|הזרת מעט גבוהה", text), name
        assert not re.search(r"(הברך|הברכיים) (לא )?(עוברות|עוברת) את (קו )?(ה)?(בהונות|אצבעות)|תיתן (לברך|לברכיים) לעבור", text), name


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
