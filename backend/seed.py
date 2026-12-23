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


# Many of the English squats and lunges say that knees past the toes are a mistake. They aren't: keeping them back
# only moves the load to the hips and the back (Fry 2003, Illmeier and Rechberger 2023). The Hebrew steps say the same
KNEE_FACT = "The knees may go past the toes, and that is fine. Keep them pointing the same way as the feet."
KNEE_MYTH = re.compile(
    r"If you performed the exercise correctly, the front of the knees? should make[^.]*\. If your knees? (are|is) past[^.]*\."
    r"|(As in the other exercises, )?do not allow your knee to go forward beyond your toes[^.]*\."
    r"( Make sure that you keep your front shin perpendicular to the ground\.)?"
    r"|(Also remember to not let your knees|Make sure that the knees do not) go past (your|the) toes\.",
    re.IGNORECASE,
)
# The same mistake about a machine for sitting, where nothing is over the toes
LEG_EXTENSION_MYTH = re.compile(r"If the angle is less than 90-degrees then that means the knee is over the toes.*")
LEG_EXTENSION_TIP = "If the bottom doesn't feel good in the knee, stop going down earlier."


# Steps that tell to breathe in on the hard part and out on the easy one. Breathing out on the hard part keeps the
# blood pressure lower (Narloch 1995), and the other exercises say it that way
BREATHING = {
    "Slowly raise your torso back to the initial position as you inhale.": "Slowly raise your torso back to the initial position as you exhale.",
    "Bring down the weights slowly to your side as you breathe out.": "Bring down the weights slowly to your side as you breathe in.",
    "so that your thighs are parallel to the floor while exhaling.": "so that your thighs are parallel to the floor while inhaling.",
    "While inhaling, move your legs towards the torso": "While exhaling, move your legs towards the torso",
    "move your legs back to the starting position while exhaling.": "move your legs back to the starting position while inhaling.",
    "until you feel a stretch on the hamstrings. Exhale as you perform this movement": "until you feel a stretch on the hamstrings. Inhale as you perform this movement",
    "until you are back at the starting position. Inhale as you perform this movement.": "until you are back at the starting position. Exhale as you perform this movement.",
}


def corrected(step: str) -> str:
    """An English step without its spelling mistakes and without what turned out to be wrong."""
    for wrong, right in BREATHING.items():
        step = step.replace(wrong, right)
    step = TYPO_PATTERN.sub(lambda found: TYPOS[found.group()], step).removesuffix(" li>")
    return LEG_EXTENSION_MYTH.sub(LEG_EXTENSION_TIP, KNEE_MYTH.sub(KNEE_FACT, step))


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
                instructions=[corrected(step) for step in entry["instructions"]],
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
