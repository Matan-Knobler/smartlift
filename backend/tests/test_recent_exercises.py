"""GET /exercises/recent: what the picker offers first."""

from routers.exercises import RECENT_EXERCISES
from helpers import VALID_SET, count_queries, log_in


def train(client, *exercise_ids: int, end: bool = True) -> int:
    for exercise_id in exercise_ids:
        saved = client.post("/sets", json={**VALID_SET, "exercise_id": exercise_id}).json()
    if end:
        client.post(f"/workouts/{saved['workout_id']}/end")
    return saved["workout_id"]


def recent(client) -> list[int]:
    answer = client.get("/exercises/recent")
    assert answer.status_code == 200
    return answer.json()


def test_a_new_user_has_none(client):
    log_in(client)
    assert recent(client) == []


def test_newest_first_and_each_once(client):
    log_in(client)
    train(client, 1, 1, 2, 3)
    train(client, 4, 1)
    assert recent(client) == [1, 4, 3, 2]


def test_the_running_workout_is_left_out(client):
    log_in(client)
    train(client, 1, 2)
    train(client, 5, 1, end=False)
    assert recent(client) == [2, 1]


def test_only_so_many(client):
    log_in(client)
    train(client, *range(1, RECENT_EXERCISES + 4))
    assert recent(client) == list(range(RECENT_EXERCISES + 3, 3, -1))


def test_a_deleted_set_takes_its_exercise_with_it(client):
    log_in(client)
    train(client, 1, 2)
    newest = client.get("/sets", params={"exercise_id": 2}).json()[0]
    client.delete(f"/sets/{newest['id']}")
    assert recent(client) == [1]


def test_someone_elses_never_show(client):
    log_in(client)
    train(client, 1)
    log_in(client, email="dana@example.com")
    assert recent(client) == []


def test_needs_a_login(client):
    assert client.get("/exercises/recent").status_code == 401


def test_one_query_however_long_the_history(client):
    log_in(client)
    train(client, 1)
    short = count_queries(client, "/exercises/recent")
    for _ in range(5):
        train(client, 1, 2, 3)
    assert count_queries(client, "/exercises/recent") == short
