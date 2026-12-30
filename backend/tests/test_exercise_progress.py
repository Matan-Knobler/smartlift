"""The progress graph endpoints. The calculation itself is tested in test_progress_curve.py."""

from datetime import timedelta

from fastapi.testclient import TestClient

from database import get_session
from helpers import VALID_SET, count_queries, log_in
from main import app
from models import Workout

# Exercise 1 of the starter library loads the neck and the lower back, and not the knee
PATH = "/exercises/1/progress"


def train(client, *sets: tuple[float, int], finish: bool = True, days_ago: int = 0, **extra) -> int:
    workout_id = client.post("/workouts").json()["id"]
    for weight_kg, reps in sets:
        client.post("/sets", json={**VALID_SET, "weight_kg": weight_kg, "reps": reps, **extra})
    if finish:
        client.post(f"/workouts/{workout_id}/end")
    if days_ago:
        # The API has no workouts in the past, so this one is moved there in the database
        session = next(app.dependency_overrides[get_session]())
        session.get(Workout, workout_id).started_at -= timedelta(days=days_ago)
        session.commit()
    return workout_id


def drawn(client) -> list[tuple[float, int]]:
    return [(point["weight_kg"], point["reps"]) for point in client.get(PATH).json()["points"]]


def coach_of(trainee) -> tuple[TestClient, int, int]:
    """A second browser, logged in as a coach that the trainee is linked to. Returns it, the trainee and the link."""
    coach = TestClient(app)
    log_in(coach, email="dana@example.com", role="coach")
    code = coach.post("/coach-code").json()["coach_code"]
    link_id = trainee.post("/coach-links", json={"code": code}).json()["id"]
    coach.post(f"/coach-links/{link_id}/accept")
    return coach, trainee.get("/me").json()["id"], link_id


def test_needs_a_login(client):
    assert client.get(PATH).status_code == 401
    assert client.get("/trainees/1/exercises/1/progress").status_code == 401


def test_an_exercise_that_does_not_exist(client):
    log_in(client)
    assert client.get("/exercises/999999/progress").status_code == 404


def test_nothing_done_yet(client):
    log_in(client)
    assert client.get(PATH).json() == {"kind": "weight", "points": [], "injuries": []}


def test_a_point_for_each_training_day_with_the_line_over_them(client):
    log_in(client)
    train(client, (60, 12), (55, 10), days_ago=3)
    train(client, (62.5, 8))

    points = client.get(PATH).json()["points"]

    assert [(p["weight_kg"], p["reps"]) for p in points] == [(60, 12), (62.5, 8)]
    assert points[0]["height"] == 84
    assert points[1]["line"] == {"weight_kg": 60, "reps": 12, "height": 84}
    # The time says it is UTC, so the phone shows the right day
    assert points[0]["when"].endswith("Z")


def test_two_workouts_on_one_day_are_one_point_and_count_once(client):
    log_in(client)
    train(client, (60, 8), days_ago=3)
    train(client, (62.5, 8))
    train(client, (60, 8))

    assert drawn(client) == [(60, 8), (62.5, 8)]
    assert client.get("/progress").json()[0]["workouts"] == 2


def test_a_running_workout_and_warmups_are_not_drawn(client):
    log_in(client)
    train(client, (100, 5), warmup=True)
    train(client, (60, 8))
    train(client, (70, 8), finish=False)

    assert drawn(client) == [(60, 8)]


def test_fixing_and_deleting_a_set_changes_the_graph(client):
    log_in(client)
    workout_id = train(client, (600, 8), (60, 8))
    sets = client.get(f"/workouts/history/{workout_id}").json()["sets"]

    client.patch(f"/sets/{sets[0]['id']}", json={"weight_kg": 65})
    assert drawn(client) == [(65, 8)]

    client.delete(f"/sets/{sets[0]['id']}")
    assert drawn(client) == [(60, 8)]


def test_a_tired_day_is_marked(client):
    log_in(client)
    workout_id = client.post("/workouts").json()["id"]
    client.patch(f"/workouts/{workout_id}", json={"readiness": "tired"})
    client.post("/sets", json=VALID_SET)
    client.post(f"/workouts/{workout_id}/end")

    assert client.get(PATH).json()["points"][0]["easy_day"] is True


def test_another_users_sets_are_not_drawn(client):
    log_in(client)
    train(client, (60, 8))
    other = TestClient(app)
    log_in(other, email="noa@example.com")

    assert other.get(PATH).json()["points"] == []


def test_injuries_of_loaded_areas_stay_on_the_graph_after_they_heal(client):
    log_in(client)
    neck = client.post("/injuries", json={"area": "neck"}).json()["id"]
    client.post("/injuries", json={"area": "knee"})
    client.post(f"/injuries/{neck}/resolve")

    injuries = client.get(PATH).json()["injuries"]

    assert [injury["area"] for injury in injuries] == ["neck"]
    assert injuries[0]["resolved_at"] is not None


def test_the_coach_gets_the_graph_and_only_what_hurts_now(client):
    log_in(client)
    train(client, (60, 8))
    healed = client.post("/injuries", json={"area": "neck"}).json()["id"]
    client.post(f"/injuries/{healed}/resolve")
    client.post("/injuries", json={"area": "lower_back"})
    coach, trainee_id, _ = coach_of(client)

    answer = coach.get(f"/trainees/{trainee_id}/exercises/1/progress").json()

    assert set(answer) == {"kind", "points", "hurting_areas"}
    assert answer["hurting_areas"] == ["lower_back"]
    assert answer["points"] == client.get(PATH).json()["points"]


def test_the_coach_loses_the_graph_when_the_link_ends(client):
    log_in(client)
    coach, trainee_id, link_id = coach_of(client)
    path = f"/trainees/{trainee_id}/exercises/1/progress"
    assert coach.get(path).status_code == 200

    client.delete(f"/coach-links/{link_id}")

    assert coach.get(path).status_code == 404


def test_more_history_needs_no_more_queries(client):
    log_in(client)
    train(client, (60, 8))
    before = count_queries(client, PATH)
    for _ in range(5):
        train(client, (60, 8), (60, 7))

    assert count_queries(client, PATH) == before


def test_the_list_has_every_exercise_the_latest_first(client):
    log_in(client)
    train(client, (60, 8), (60, 10))
    train(client, (40, 8), exercise_id=2)

    rows = client.get("/progress").json()

    assert [row["exercise_id"] for row in rows] == [2, 1]
    assert rows[1]["workouts"] == 1
    assert rows[1]["last"] == {"weight_kg": 60, "reps": 10, "height": 80}
    assert rows[1]["line"] == [{"when": rows[1]["last_done"], "height": 80}]
    # One day of training has nothing to be compared with
    assert rows[1]["trend"] is None


def test_the_list_leaves_out_running_workouts_warmups_and_other_users(client):
    log_in(client)
    train(client, (60, 8), warmup=True)
    train(client, (70, 8), finish=False)
    other = TestClient(app)
    log_in(other, email="noa@example.com")
    train(other, (50, 8))

    assert client.get("/progress").json() == []


def test_the_coach_gets_the_same_list(client):
    log_in(client)
    train(client, (60, 8))
    coach, trainee_id, _ = coach_of(client)

    mine = client.get("/progress").json()
    assert coach.get(f"/trainees/{trainee_id}/progress").json() == [{**row, "hurting_areas": []} for row in mine]


def test_the_coach_list_marks_exercises_that_load_what_hurts_now(client):
    log_in(client)
    train(client, (60, 8))
    client.post("/injuries", json={"area": "lower_back"})
    # Healed, so it is not marked
    healed = client.post("/injuries", json={"area": "neck"}).json()["id"]
    client.post(f"/injuries/{healed}/resolve")
    # Exercise 1 does not load the knee
    client.post("/injuries", json={"area": "knee"})
    coach, trainee_id, _ = coach_of(client)

    rows = coach.get(f"/trainees/{trainee_id}/progress").json()

    assert [row["hurting_areas"] for row in rows] == [["lower_back"]]


def test_more_exercises_need_no_more_queries(client):
    log_in(client)
    train(client, (60, 8))
    before = count_queries(client, "/progress")
    for exercise_id in range(2, 8):
        train(client, (60, 8), exercise_id=exercise_id)

    assert count_queries(client, "/progress") == before


def test_a_longer_coach_list_needs_no_more_queries(client):
    log_in(client)
    train(client, (60, 8))
    coach, trainee_id, _ = coach_of(client)
    path = f"/trainees/{trainee_id}/progress"
    before = count_queries(coach, path)
    for exercise_id in range(2, 8):
        train(client, (60, 8), exercise_id=exercise_id)

    assert count_queries(coach, path) == before


def test_only_a_workout_that_broke_a_record_is_marked(client):
    log_in(client)
    train(client, (60, 8), days_ago=9)
    # Went for a rep record and fell short: not a record
    train(client, (60, 6), record_try=True, days_ago=6)
    # The record set is not the best set of its workout, and the workout is still marked
    train(client, (62.5, 1), (60, 12), days_ago=3)
    train(client, (60, 12))

    points = client.get(PATH).json()["points"]

    assert [point["record"] for point in points] == [None, None, {"weight_kg": 62.5, "reps": 1}, None]
