import json
import re
from functools import lru_cache
from pathlib import Path

from sqlmodel import Session, select

from exercise_load import areas_by_rule
from models import Exercise

# Free Exercise DB (public domain), saved in the repo so the server never depends on the internet
LIBRARY_PATH = Path(__file__).parent / "data" / "exercises.json"
# English name -> Hebrew name, kept apart so the public-domain library file stays untouched
NAMES_HE_PATH = Path(__file__).parent / "data" / "exercise_names_he.json"


def load_hebrew_names() -> dict[str, str]:
    with open(NAMES_HE_PATH, encoding="utf-8") as file:
        return json.load(file)


# English name -> the words people say in the gym, in Hebrew letters ("לג פרס"), for the search only
ALIASES_HE_PATH = Path(__file__).parent / "data" / "exercise_aliases_he.json"


@lru_cache
def load_hebrew_aliases() -> dict[str, list[str]]:
    """Read once: the file never changes while the server runs."""
    with open(ALIASES_HE_PATH, encoding="utf-8") as file:
        return json.load(file)


# English name -> the steps in Hebrew, only for the exercises translated so far
INSTRUCTIONS_HE_PATH = Path(__file__).parent / "data" / "exercise_instructions_he.json"


def load_hebrew_instructions() -> dict[str, list[str]]:
    with open(INSTRUCTIONS_HE_PATH, encoding="utf-8") as file:
        return json.load(file)


# The exceptions to the rule in exercise_load.py
AREAS_PATH = Path(__file__).parent / "data" / "exercise_areas.json"


def load_area_overrides() -> dict[str, list[str]]:
    with open(AREAS_PATH, encoding="utf-8") as file:
        return json.load(file)


# Spelling mistakes in the English steps. Fixed here, so the library file stays exactly as its authors published it
TYPOS = {
    "acclerate": "accelerate", "asborbing": "absorbing", "dumbell": "dumbbell", "exerise": "exercise", "foward": "forward",
    "guage": "gauge", "initate": "initiate", "kettlebll": "kettlebell", "ketttlebell": "kettlebell", "medine": "medicine",
    "parner": "partner", "pilling": "pulling", "postion": "position", "throught": "through", "througout": "throughout",
    "yourshoulder": "your shoulder", "zurcher": "Zercher",
}
TYPO_PATTERN = re.compile(r"\b(" + "|".join(TYPOS) + r")(?=s?\b)")


def without_typos(step: str) -> str:
    return TYPO_PATTERN.sub(lambda found: TYPOS[found.group()], step)


def load_library() -> list[Exercise]:
    """Read the library file, keep only the fields the app uses, and add what our own files know about each exercise."""
    with open(LIBRARY_PATH, encoding="utf-8") as file:
        entries = json.load(file)
    names_he = load_hebrew_names()
    instructions_he = load_hebrew_instructions()
    area_overrides = load_area_overrides()
    exercises = []
    for entry in entries:
        name, images = entry["name"], entry["images"]
        # Every exercise has at least one; the first is the main one
        primary_muscle = entry["primaryMuscles"][0]
        # An exception wins over the rule
        areas = area_overrides.get(name)
        if areas is None:
            areas = areas_by_rule(name, primary_muscle, entry["category"], entry["equipment"])
        exercises.append(
            Exercise(
                name=name,
                name_he=names_he.get(name),
                primary_muscle=primary_muscle,
                # Often empty, e.g. for isolation moves
                secondary_muscles=entry["secondaryMuscles"],
                category=entry["category"],
                level=entry["level"],
                equipment=entry["equipment"],
                # A few exercises have no images at all
                image_start=images[0] if len(images) > 0 else None,
                image_end=images[1] if len(images) > 1 else None,
                instructions=[without_typos(step) for step in entry["instructions"]],
                instructions_he=instructions_he.get(name, []),
                # Sorted, so the same result is always the same list
                loads_areas=sorted(areas),
            )
        )
    return exercises


def seed_exercises(session: Session) -> None:
    """Fill the exercise table on first start. Skipped when it already has rows, so restarts don't add duplicates."""
    if session.exec(select(Exercise)).first() is not None:
        return
    session.add_all(load_library())
    session.commit()


# What our files say about an exercise and may change from one version to the next
LIBRARY_FIELDS = ("name_he", "instructions", "instructions_he", "loads_areas")


def refresh_exercises(session: Session) -> None:
    """Keep the exercises in the database in line with the files, which are the source of truth.

    Runs on every start, so a better name or explanation only needs a change in a file. Writes only what changed."""
    library = {exercise.name: exercise for exercise in load_library()}
    for row in session.exec(select(Exercise)).all():
        for field in LIBRARY_FIELDS:
            value = getattr(library[row.name], field)
            if getattr(row, field) != value:
                setattr(row, field, value)
    session.commit()
