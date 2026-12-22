"""The question after a workout: asked only when an injured area had a reason to hurt."""

from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlmodel import select

from database import get_session
from helpers import count_queries, log_in
from main import app
from models import Exercise, ExerciseFeel, Workout, WorkoutSet
from seed import refresh_exercises


def database():
    return next(app.dependency_overrides[get_session]())


@pytest.fixture
def ids(client):
    """Logs in, marks the library, and returns the ids of a knee exercise and a chest one."""
    log_in(client)
    with database() as session:
        refresh_exercises(session)
        return [
            session.exec(select(Exercise.id).where(Exercise.name == name)).one()
            for name in ("Leg Extensions", "Barbell Bench Press - Medium Grip")
        ]


def train(client, *exercise_ids, end=True) -> int:
    for exercise_id in exercise_ids:
        client.post("/sets", json={"exercise_id": exercise_id, "weight_kg": 40, "reps": 8})
    workout_id = client.get("/workouts/current").json()["id"]
    if end:
        client.post(f"/workouts/{workout_id}/end")
    return workout_id


def hurt_knee(client):
    client.post("/injuries", json={"area": "knee"})


def pending(client):
    return client.get("/feel-questions/pending").json()


def move_back(workout_id: int, by: timedelta):
    """As if the workout and its sets happened earlier."""
    with database() as session:
        workout = session.get(Workout, workout_id)
        workout.started_at -= by
        if workout.ended_at is not None:
            workout.ended_at -= by
        for row in session.exec(select(WorkoutSet).where(WorkoutSet.workout_id == workout_id)):
            row.created_at -= by
        session.commit()


def answer(exercise_id: int, hurt=True, area="knee"):
    return {"answers": [{"exercise_id": exercise_id, "area": area, "hurt": hurt}]}


def test_nothing_is_asked_without_an_injury(client, ids):
    train(client, *ids)
    assert pending(client) is None


def test_nothing_is_asked_when_no_exercise_loads_the_injury(client, ids):
    hurt_knee(client)
    train(client, ids[1])
    assert pending(client) is None


def test_asks_only_about_what_loads_the_injured_area(client, ids):
    hurt_knee(client)
    workout_id = train(client, *ids)
    assert pending(client) == {"workout_id": workout_id, "questions": [{"area": "knee", "exercise_ids": [ids[0]]}]}


def test_nothing_is_asked_while_a_workout_is_running(client, ids):
    hurt_knee(client)
    train(client, ids[0], end=False)
    assert pending(client) is None


def test_a_forgotten_workout_is_ended_and_asked_about(client, ids):
    hurt_knee(client)
    workout_id = train(client, ids[0], end=False)
    move_back(workout_id, timedelta(hours=3))
    assert pending(client)["workout_id"] == workout_id


def test_an_old_workout_is_not_asked_about(client, ids):
    hurt_knee(client)
    move_back(train(client, ids[0]), timedelta(hours=25))
    assert pending(client) is None


def test_an_answer_is_saved_and_not_asked_again(client, ids):
    hurt_knee(client)
    workout_id = train(client, ids[0])
    assert client.post(f"/workouts/{workout_id}/feel", json=answer(ids[0])).status_code == 204
    assert pending(client) is None
    with database() as session:
        saved = session.exec(select(ExerciseFeel)).one()
        assert (saved.exercise_id, saved.area, saved.hurt) == (ids[0], "knee", True)
    assert client.post(f"/workouts/{workout_id}/feel", json=answer(ids[0])).status_code == 409


def test_only_what_was_asked_can_be_answered(client, ids):
    hurt_knee(client)
    workout_id = train(client, *ids)
    path = f"/workouts/{workout_id}/feel"
    assert client.post(path, json=answer(ids[1])).status_code == 422
    assert client.post(path, json=answer(ids[0], area="elbow")).status_code == 422


def test_a_running_workout_cant_be_answered(client, ids):
    hurt_knee(client)
    workout_id = train(client, ids[0], end=False)
    assert client.post(f"/workouts/{workout_id}/feel", json=answer(ids[0])).status_code == 409


def test_someone_elses_workout_is_not_found(client, ids):
    hurt_knee(client)
    workout_id = train(client, ids[0])
    other = TestClient(app)
    log_in(other, "other@example.com")
    assert other.post(f"/workouts/{workout_id}/feel", json=answer(ids[0])).status_code == 404


def test_needs_a_logged_in_user(client):
    assert client.get("/feel-questions/pending").status_code == 401


def test_the_number_of_queries_does_not_grow_with_the_workout(client, ids):
    hurt_knee(client)
    move_back(train(client, ids[0]), timedelta(hours=1))
    one = count_queries(client, "/feel-questions/pending")
    train(client, *ids, *ids)
    assert count_queries(client, "/feel-questions/pending") == one
