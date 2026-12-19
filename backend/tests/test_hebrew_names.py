import json

from seed import LIBRARY_PATH, load_hebrew_instructions, load_hebrew_names


def library_names() -> set[str]:
    with open(LIBRARY_PATH, encoding="utf-8") as file:
        return {entry["name"] for entry in json.load(file)}


def test_every_hebrew_name_and_instruction_belongs_to_a_library_exercise():
    names = library_names()
    assert set(load_hebrew_names()) <= names
    assert set(load_hebrew_instructions()) <= names


def test_the_most_searched_exercises_have_hebrew_steps():
    from seed import load_hebrew_aliases, load_library

    # An exercise with no English steps has nothing to translate
    english = {exercise.name: exercise.instructions for exercise in load_library()}
    without = [
        name for name in load_hebrew_aliases() if english[name] and name not in load_hebrew_instructions()
    ]
    assert without == []
