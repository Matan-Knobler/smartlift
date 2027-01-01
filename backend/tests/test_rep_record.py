"""The last planned set as a try for a rep record: when it is offered, and what is celebrated."""

from datetime import datetime, timedelta, timezone

import pytest
from sqlmodel import Session

from database import get_session
from helpers import count_queries, log_in
from main import app
from models import WorkoutSet

SQUAT, CURL = "Barbell Squat", "Barbell Curl"


@pytest.fixture
def ids(client):
    log_in(client)
    return {one["name"]: one["id"] for one in client.get("/exercises").json()}


@pytest.fixture
def day(client, ids):
    return plan(client, ids[SQUAT], ids[CURL])


def plan(client, *exercise_ids, sets=3, reps=8, weight_kg=None):
    planned = [{"exercise_id": one, "sets": sets, "reps": reps, "weight_kg": weight_kg} for one in exercise_ids]
    assert client.post("/programs", json={"name": "P", "days": [{"name": "A", "exercises": planned}]}).status_code == 201
    return client.get("/programs/current").json()[0]["days"][0]["id"]


def start(client, day_id):
    workout = client.post("/workouts").json()["id"]
    client.put(f"/workouts/{workout}/plan", json={"program_day_id": day_id, "marked_done": []})
    return workout


def add(client, exercise_id, weight, *reps, **extra):
    for count in reps:
        saved = client.post("/sets", json={"exercise_id": exercise_id, "weight_kg": weight, "reps": count, **extra}).json()
    return saved


def end(client, workout):
    client.post(f"/workouts/{workout}/end")


def offered(client, exercise_id):
    answer = client.get("/sets/rep-record", params={"exercise_id": exercise_id})
    assert answer.status_code == 200
    return answer.json()


def past(client, day_id, exercise_id, weight=60, reps=(8, 8, 8)):
    workout = start(client, day_id)
    add(client, exercise_id, weight, *reps)
    end(client, workout)


def test_offered_only_before_the_last_set(client, ids, day):
    past(client, day, ids[SQUAT], reps=(8, 9, 8))
    start(client, day)
    assert offered(client, ids[SQUAT]) is None
    add(client, ids[SQUAT], 60, 8)
    assert offered(client, ids[SQUAT]) is None
    add(client, ids[SQUAT], 60, 8)
    assert offered(client, ids[SQUAT]) == {"weight_kg": 60, "reps": 9}
    add(client, ids[SQUAT], 60, 8)
    assert offered(client, ids[SQUAT]) is None


def test_what_was_done_today_counts_for_what_there_is_to_beat(client, ids, day):
    past(client, day, ids[SQUAT])
    start(client, day)
    add(client, ids[SQUAT], 60, 8, 11)
    assert offered(client, ids[SQUAT])["reps"] == 11


@pytest.mark.parametrize("sets", [
    [(60, 8), (60, 7)],
    [(60, 8), (65, 8)],
    # The first time with this weight
    [(65, 8), (65, 8)],
])
def test_not_when_the_sets_before_it_did_not_go_as_planned(client, ids, day, sets):
    past(client, day, ids[SQUAT])
    start(client, day)
    for weight, reps in sets:
        add(client, ids[SQUAT], weight, reps)
    assert offered(client, ids[SQUAT]) is None


def test_not_with_less_weight_than_planned(client, ids):
    day = plan(client, ids[SQUAT], weight_kg=60)
    past(client, day, ids[SQUAT], weight=50)
    start(client, day)
    add(client, ids[SQUAT], 50, 8, 8)
    assert offered(client, ids[SQUAT]) is None


@pytest.mark.parametrize("reps, expected", [(2, False), (3, True), (10, True), (11, False)])
def test_only_between_three_and_ten_reps(client, ids, reps, expected):
    day = plan(client, ids[SQUAT], reps=reps)
    past(client, day, ids[SQUAT], reps=(reps, reps, reps))
    start(client, day)
    add(client, ids[SQUAT], 60, reps, reps)
    assert (offered(client, ids[SQUAT]) is not None) == expected


def test_not_without_a_plan_and_not_on_a_weak_day(client, ids, day):
    past(client, day, ids[SQUAT])
    workout = client.post("/workouts").json()["id"]
    add(client, ids[SQUAT], 60, 8, 8)
    assert offered(client, ids[SQUAT]) is None
    client.put(f"/workouts/{workout}/plan", json={"program_day_id": day, "marked_done": []})
    assert offered(client, ids[SQUAT]) is not None
    client.patch(f"/workouts/{workout}", json={"readiness": "tired"})
    assert offered(client, ids[SQUAT]) is None


def test_not_on_an_injury(client, ids, day):
    past(client, day, ids[SQUAT])
    start(client, day)
    add(client, ids[SQUAT], 60, 8, 8)
    client.post("/injuries", json={"area": "knee"})
    assert offered(client, ids[SQUAT]) is None


def test_one_try_in_a_workout_and_one_in_four_weeks_for_an_exercise(client, ids, day):
    past(client, day, ids[SQUAT])
    past(client, day, ids[CURL], weight=30)
    workout = start(client, day)
    add(client, ids[SQUAT], 60, 8, 8)
    tried = add(client, ids[SQUAT], 60, 10, record_try=True)
    add(client, ids[CURL], 30, 8, 8)
    assert offered(client, ids[CURL]) is None
    end(client, workout)

    workout = start(client, day)
    add(client, ids[SQUAT], 60, 8, 8)
    add(client, ids[CURL], 30, 8, 8)
    assert offered(client, ids[SQUAT]) is None
    assert offered(client, ids[CURL]) is not None

    sessions = app.dependency_overrides[get_session]()
    session: Session = next(sessions)
    session.get(WorkoutSet, tried["id"]).created_at = datetime.now(timezone.utc) - timedelta(weeks=4, hours=1)
    session.commit()
    sessions.close()
    assert offered(client, ids[SQUAT]) == {"weight_kg": 60, "reps": 10}


def test_only_a_try_that_beats_the_best_is_celebrated(client, ids, day):
    past(client, day, ids[SQUAT], reps=(8, 9, 8))
    start(client, day)
    assert add(client, ids[SQUAT], 60, 10)["rep_record"] is False
    assert add(client, ids[SQUAT], 60, 10, record_try=True)["rep_record"] is False
    beat = add(client, ids[SQUAT], 60, 11, record_try=True)
    assert (beat["rep_record"], beat["record_try"]) == (True, True)
    # Nothing was ever done with this weight, so there was nothing to beat
    assert add(client, ids[SQUAT], 50, 20, record_try=True)["rep_record"] is False


def test_the_try_counts_like_any_other_set(client, ids, day):
    past(client, day, ids[SQUAT])
    workout = start(client, day)
    add(client, ids[SQUAT], 60, 8, 8)
    assert add(client, ids[SQUAT], 60, 12, record_try=True)["is_record"] is True
    end(client, workout)
    start(client, day)
    # Above the target, so the next workout offers more weight
    assert client.get("/sets/ready", params={"exercise_id": ids[SQUAT]}).json()["reason"] == "above"


def test_the_set_says_it_was_a_try_in_the_history(client, ids, day):
    workout = start(client, day)
    add(client, ids[SQUAT], 60, 8)
    add(client, ids[SQUAT], 60, 9, record_try=True)
    end(client, workout)
    sets = client.get(f"/workouts/history/{workout}").json()["sets"]
    assert [one["record_try"] for one in sets] == [False, True]


def test_needs_a_login_and_never_reads_someone_elses_sets(client, ids, day):
    past(client, day, ids[SQUAT])
    log_in(client, "dana@example.com")
    mine = plan(client, ids[SQUAT])
    start(client, mine)
    add(client, ids[SQUAT], 60, 8, 8)
    assert offered(client, ids[SQUAT]) is None
    client.post("/logout")
    assert client.get("/sets/rep-record", params={"exercise_id": 1}).status_code == 401


def test_the_number_of_queries_does_not_grow_with_history(client, ids, day):
    past(client, day, ids[SQUAT])
    workout = start(client, day)
    add(client, ids[SQUAT], 60, 8, 8)
    few = count_queries(client, "/sets/rep-record", exercise_id=ids[SQUAT])
    end(client, workout)
    for _ in range(3):
        past(client, day, ids[SQUAT])
    start(client, day)
    add(client, ids[SQUAT], 60, 8, 8)
    assert count_queries(client, "/sets/rep-record", exercise_id=ids[SQUAT]) == few


@pytest.mark.parametrize("name", ["Front Box Jump", "Clean and Jerk", "Atlas Stones", "Plank"])
def test_not_in_jumps_technical_lifts_or_holds(client, ids, name):
    day_id = plan(client, ids[name])
    past(client, day_id, ids[name])
    start(client, day_id)
    add(client, ids[name], 60, 8, 8)
    assert offered(client, ids[name]) is None


@pytest.mark.parametrize("age, expected", [(15, False), (18, False), (19, True)])
def test_not_for_someone_who_may_be_under_18(client, ids, day, age, expected):
    past(client, day, ids[SQUAT])
    start(client, day)
    add(client, ids[SQUAT], 60, 8, 8)
    born = datetime.now(timezone.utc).year - age
    assert client.put("/profile", json={"birth_year": born}).status_code == 200
    assert (offered(client, ids[SQUAT]) is not None) == expected
