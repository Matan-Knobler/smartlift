"""The exercise library."""

from helpers import log_in


def test_exercises_require_login(client):
    response = client.get("/exercises")
    assert response.status_code == 401


def find_exercise(client, name):
    """The test database is seeded from the library, so ids are looked up by name."""
    exercises = client.get("/exercises").json()
    return next(exercise for exercise in exercises if exercise["name"] == name)


def test_exercise_list_leaves_out_details(client):
    log_in(client)
    squat = find_exercise(client, "Barbell Squat")
    assert squat["primary_muscle"] == "quadriceps"
    assert "instructions" not in squat
    assert "secondary_muscles" not in squat


def test_exercise_details(client):
    log_in(client)
    squat = find_exercise(client, "Barbell Squat")
    response = client.get(f"/exercises/{squat['id']}")
    assert response.status_code == 200
    details = response.json()
    assert details["name"] == "Barbell Squat"
    assert details["secondary_muscles"] == [
        "calves",
        "glutes",
        "hamstrings",
        "lower back",
    ]
    assert details["level"] == "beginner"
    assert len(details["instructions"]) == 6


def test_unknown_exercise_details(client):
    log_in(client)
    response = client.get("/exercises/99999")
    assert response.status_code == 404


def test_exercise_details_require_login(client):
    response = client.get("/exercises/1")
    assert response.status_code == 401


def test_exercise_library_may_be_cached_by_the_browser(client):
    log_in(client)
    for path in ("/exercises", "/exercises/1"):
        assert client.get(path).headers["cache-control"] == "private, max-age=3600"
    # Personal data must never be cached
    assert "cache-control" not in client.get("/sets").headers
