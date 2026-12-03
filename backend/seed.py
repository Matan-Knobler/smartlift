import json
from pathlib import Path

from sqlmodel import Session, select

from models import Exercise

# Free Exercise DB (public domain), saved in the repo so the server never depends on the internet
LIBRARY_PATH = Path(__file__).parent / "data" / "exercises.json"

def load_library() -> list[Exercise]:
    """Read the library file and keep only the fields the app uses."""
    with open(LIBRARY_PATH, encoding="utf-8") as file:
        entries = json.load(file)
    exercises = []
    for entry in entries:
        images = entry["images"]
        exercises.append(
            Exercise(
                name=entry["name"],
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
            )
        )
    return exercises

def seed_exercises(session: Session) -> None:
    """Fill the exercise table on first start. Skipped when it already has rows, so restarts don't add duplicates."""
    if session.exec(select(Exercise)).first() is not None:
        return
    session.add_all(load_library())
    session.commit()