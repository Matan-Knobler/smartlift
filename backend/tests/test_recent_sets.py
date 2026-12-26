"""GET /sets?recent=true: only what the workout screen shows."""

from datetime import datetime, timedelta, timezone

from sqlmodel import select

from database import get_session
from main import app
from models import WorkoutSet
from tests.helpers import VALID_SET, count_queries, log_in


def add(client, weight_kg: float, exercise_id: int = 1) -> dict:
    return client.post("/sets", json={**VALID_SET, "exercise_id": exercise_id, "weight_kg": weight_kg}).json()


def end_workout(client) -> None:
    client.post(f"/workouts/{client.get('/workouts/current').json()['id']}/end")


def recent(client) -> list[int]:
    return [one["id"] for one in client.get("/sets", params={"recent": True}).json()]


def test_nothing_yet(client):
    log_in(client)
    assert recent(client) == []


def test_whole_running_workout_and_last_record(client):
    log_in(client)
    add(client, 80)
    record = add(client, 90)
    add(client, 70)
    end_workout(client)
    now = [add(client, 60)["id"], add(client, 65)["id"]]
    assert recent(client) == [record["id"], *now]
    # Without the filter it is still everything
    assert len(client.get("/sets").json()) == 5


def test_between_workouts_the_last_set_and_the_last_record(client):
    log_in(client)
    add(client, 80)
    record = add(client, 90)
    add(client, 60)
    last = add(client, 70)
    end_workout(client)
    assert recent(client) == [record["id"], last["id"]]


def test_a_set_that_is_both_comes_once(client):
    log_in(client)
    add(client, 80)
    record = add(client, 90)
    end_workout(client)
    assert recent(client) == [record["id"]]


def test_deleting_the_last_record_brings_the_one_before_it(client):
    log_in(client)
    add(client, 50, exercise_id=2)
    older = add(client, 55, exercise_id=2)
    add(client, 80)
    newer = add(client, 90)
    last = add(client, 70)
    end_workout(client)
    assert recent(client) == [newer["id"], last["id"]]
    client.delete(f"/sets/{newer['id']}")
    assert recent(client) == [older["id"], last["id"]]


def test_a_record_that_becomes_a_warm_up_is_not_the_last_record(client):
    log_in(client)
    add(client, 80)
    record = add(client, 90)
    last = add(client, 70)
    end_workout(client)
    client.patch(f"/sets/{record['id']}", json={"warmup": True})
    assert recent(client) == [last["id"]]


def test_never_the_sets_of_someone_else(client):
    log_in(client)
    add(client, 80)
    add(client, 90)
    log_in(client, email="other@example.com")
    assert recent(client) == []
    mine = add(client, 40)
    assert recent(client) == [mine["id"]]


def test_the_answer_does_not_grow_with_the_history(client):
    log_in(client)
    add(client, 80)
    end_workout(client)
    session = next(app.dependency_overrides[get_session]())
    copied = session.exec(select(WorkoutSet)).one().model_dump(exclude={"id", "client_id", "created_at"})
    now = datetime.now(timezone.utc)
    for number in range(300):
        session.add(WorkoutSet(**copied, created_at=now + timedelta(seconds=number)))
    session.commit()
    assert len(client.get("/sets").json()) == 301
    assert len(recent(client)) == 1
    # One for the user, one for the sets
    assert count_queries(client, "/sets", recent=True) == 2
