import json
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


def areas_for(exercise: Exercise, overrides: dict[str, list[str]]) -> list[str]:
    """An exception wins over the rule. Sorted, so the same result is always the same list."""
    if exercise.name in overrides:
        return sorted(overrides[exercise.name])
    return sorted(areas_by_rule(exercise.name, exercise.primary_muscle, exercise.category, exercise.equipment))


def load_library() -> list[Exercise]:
    """Read the library file and keep only the fields the app uses."""
    with open(LIBRARY_PATH, encoding="utf-8") as file:
        entries = json.load(file)
    names_he = load_hebrew_names()
    instructions_he = load_hebrew_instructions()
    exercises = []
    for entry in entries:
        images = entry["images"]
        exercises.append(
            Exercise(
                name=entry["name"],
                name_he=names_he.get(entry["name"]),
                # Every exercise has at least one; the first is the main one
                primary_muscle=entry["primaryMuscles"][0],
                # Often empty, e.g. for isolation moves
                secondary_muscles=entry["secondaryMuscles"],
                category=entry["category"],
                level=entry["level"],
                equipment=entry["equipment"],
                # A few exercises have no images at all
                image_start=images[0] if len(images) > 0 else None,
                image_end=images[1] if len(images) > 1 else None,
                instructions=entry["instructions"],
                instructions_he=instructions_he.get(entry["name"], []),
            )
        )
    return exercises

def seed_exercises(session: Session) -> None:
    """Fill the exercise table on first start. Skipped when it already has rows, so restarts don't add duplicates."""
    if session.exec(select(Exercise)).first() is not None:
        return
    session.add_all(load_library())
    session.commit()


def fill_hebrew_names(session: Session) -> None:
    """Give a Hebrew name to rows that don't have one yet. Runs on every start, so a database that was
    seeded before the names existed gets them without a migration. A name that is already set is never touched."""
    names_he = load_hebrew_names()
    changed = False
    for exercise in session.exec(select(Exercise).where(Exercise.name_he == None)):  # noqa: E711 (SQL IS NULL)
        name_he = names_he.get(exercise.name)
        if name_he:
            exercise.name_he = name_he
            session.add(exercise)
            changed = True
    if changed:
        session.commit()


def fill_hebrew_instructions(session: Session) -> None:
    """Like fill_hebrew_names: rows that have no Hebrew steps yet get them, and rows that have some are left alone."""
    instructions_he = load_hebrew_instructions()
    changed = False
    for exercise in session.exec(select(Exercise)):
        steps = instructions_he.get(exercise.name)
        if steps and not exercise.instructions_he:
            exercise.instructions_he = steps
            session.add(exercise)
            changed = True
    if changed:
        session.commit()


def fill_loads_areas(session: Session) -> None:
    """Keep every row in line with the rules and the overrides file, which are the source of truth.
    Runs on every start and writes only the rows whose result changed."""
    overrides = load_area_overrides()
    changed = False
    for exercise in session.exec(select(Exercise)):
        areas = areas_for(exercise, overrides)
        if exercise.loads_areas != areas:
            exercise.loads_areas = areas
            session.add(exercise)
            changed = True
    if changed:
        session.commit()
