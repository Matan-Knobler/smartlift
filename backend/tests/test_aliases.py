import json

from seed import LIBRARY_PATH, load_hebrew_aliases
from helpers import log_in


def test_every_alias_belongs_to_an_exercise_in_the_library():
    with open(LIBRARY_PATH, encoding="utf-8") as file:
        names = {entry["name"] for entry in json.load(file)}
    assert set(load_hebrew_aliases()) <= names


def test_every_alias_is_plain_text_without_repeats():
    for name, aliases in load_hebrew_aliases().items():
        assert aliases, name
        assert all(alias == alias.strip() and alias for alias in aliases), name
        assert len(aliases) == len(set(aliases)), name


def test_the_list_carries_the_aliases(client):
    log_in(client)
    exercises = {item["name"]: item for item in client.get("/exercises").json()}
    assert "לג פרס" in exercises["Leg Press"]["aliases_he"]
    # An exercise with no aliases still has the field, empty
    unnamed = next(item for name, item in exercises.items() if name not in load_hebrew_aliases())
    assert unnamed["aliases_he"] == []


def test_the_list_does_not_send_more_queries_for_aliases(client):
    from helpers import count_queries

    log_in(client)
    assert count_queries(client, "/exercises") <= 3
