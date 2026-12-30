"""Starting, ending and listing workouts."""

from datetime import datetime, timedelta, timezone

from sqlmodel import select

from database import get_session
from routers import workouts
from helpers import VALID_SET, count_queries, log_in
from main import app
from models import Workout, WorkoutSet


def test_workouts_require_login(client):
    assert client.post("/workouts").status_code == 401
    assert client.get("/workouts/current").status_code == 401


def test_no_current_workout_at_first(client):
    log_in(client)
    response = client.get("/workouts/current")
    assert response.status_code == 200
    assert response.json() is None


def test_start_workout(client):
    log_in(client)
    response = client.post("/workouts")
    assert response.status_code == 201
    assert response.json()["ended_at"] is None
    # Marked as UTC, so the browser converts it to local time correctly
    assert response.json()["started_at"].endswith(("Z", "+00:00"))
    assert client.get("/workouts/current").json()["id"] == response.json()["id"]


def test_cannot_start_two_workouts(client):
    log_in(client)
    client.post("/workouts")
    assert client.post("/workouts").status_code == 409


def test_end_workout(client):
    log_in(client)
    workout_id = client.post("/workouts").json()["id"]
    response = client.post(f"/workouts/{workout_id}/end")
    assert response.status_code == 200
    assert response.json()["ended_at"] is not None
    assert client.get("/workouts/current").json() is None


def test_cannot_end_workout_twice(client):
    log_in(client)
    workout_id = client.post("/workouts").json()["id"]
    client.post(f"/workouts/{workout_id}/end")
    assert client.post(f"/workouts/{workout_id}/end").status_code == 409


def test_cannot_end_someone_elses_workout(client):
    log_in(client, "first@example.com")
    workout_id = client.post("/workouts").json()["id"]
    log_in(client, "second@example.com")
    assert client.post(f"/workouts/{workout_id}/end").status_code == 404


def test_first_set_starts_a_workout(client):
    log_in(client)
    created = client.post("/sets", json=VALID_SET).json()
    current = client.get("/workouts/current").json()
    assert current is not None
    assert created["workout_id"] == current["id"]


def test_sets_join_the_running_workout(client):
    log_in(client)
    workout_id = client.post("/workouts").json()["id"]
    first = client.post("/sets", json=VALID_SET).json()
    second = client.post("/sets", json=VALID_SET).json()
    assert first["workout_id"] == workout_id
    assert second["workout_id"] == workout_id


def test_set_after_ending_starts_a_new_workout(client):
    log_in(client)
    old_id = client.post("/workouts").json()["id"]
    client.post(f"/workouts/{old_id}/end")
    created = client.post("/sets", json=VALID_SET).json()
    assert created["workout_id"] != old_id


def test_new_workout_is_a_normal_day(client):
    log_in(client)
    assert client.post("/workouts").json()["readiness"] is None


def test_mark_how_the_day_feels(client):
    log_in(client)
    workout_id = client.post("/workouts").json()["id"]
    response = client.patch(f"/workouts/{workout_id}", json={"readiness": "tired"})
    assert response.status_code == 200
    assert response.json()["readiness"] == "tired"
    assert client.get("/workouts/current").json()["readiness"] == "tired"


def test_clear_the_mark(client):
    log_in(client)
    workout_id = client.post("/workouts").json()["id"]
    client.patch(f"/workouts/{workout_id}", json={"readiness": "sick"})
    response = client.patch(f"/workouts/{workout_id}", json={"readiness": None})
    assert response.json()["readiness"] is None


def test_an_injury_is_not_a_readiness_mark(client):
    # Where it hurts is marked in /injuries, and the day's mark is only tired or sick
    log_in(client)
    workout_id = client.post("/workouts").json()["id"]
    response = client.patch(f"/workouts/{workout_id}", json={"readiness": "injured"})
    assert response.status_code == 422


def test_reject_unknown_readiness(client):
    log_in(client)
    workout_id = client.post("/workouts").json()["id"]
    response = client.patch(f"/workouts/{workout_id}", json={"readiness": "happy"})
    assert response.status_code == 422


def test_cannot_mark_someone_elses_workout(client):
    log_in(client, "first@example.com")
    workout_id = client.post("/workouts").json()["id"]
    log_in(client, "second@example.com")
    response = client.patch(f"/workouts/{workout_id}", json={"readiness": "tired"})
    assert response.status_code == 404


# --- Forgotten workouts ---


def go_back_in_time(minutes):
    """Moves every workout and set back by this many minutes, as if they happened earlier.

    Reaches the test database through the same override the app uses.
    """
    session = next(app.dependency_overrides[get_session]())
    for workout in session.exec(select(Workout)).all():
        workout.started_at -= timedelta(minutes=minutes)
        if workout.last_seen_at is not None:
            workout.last_seen_at -= timedelta(minutes=minutes)
        session.add(workout)
    for workout_set in session.exec(select(WorkoutSet)).all():
        workout_set.created_at -= timedelta(minutes=minutes)
        session.add(workout_set)
    session.commit()


def as_time(text):
    """A time from a JSON reply, in UTC, so two replies can be compared."""
    moment = datetime.fromisoformat(text)
    return moment if moment.tzinfo is not None else moment.replace(tzinfo=timezone.utc)


def test_set_has_a_time(client):
    log_in(client)
    before = datetime.now(timezone.utc)
    response = client.post("/sets", json=VALID_SET)
    assert before <= as_time(response.json()["created_at"]) <= datetime.now(timezone.utc)


def test_workout_stays_open_until_90_minutes_after_last_set(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    # Just before the limit it is still running (an hour of cardio isn't logged as sets)
    go_back_in_time(89)
    assert client.get("/workouts/current").json() is not None


def test_forgotten_workout_ends_at_its_last_set(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    go_back_in_time(91)
    assert client.get("/workouts/current").json() is None
    last_set_at = as_time(client.get("/sets").json()[0]["created_at"])
    session = next(app.dependency_overrides[get_session]())
    workout = session.get(Workout, 1)
    assert as_time(workout.ended_at.isoformat()) == last_set_at


def test_forgotten_workout_without_sets_counts_from_start(client):
    log_in(client)
    client.post("/workouts")
    go_back_in_time(91)
    assert client.get("/workouts/current").json() is None


def test_set_after_forgotten_workout_starts_a_new_one(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    go_back_in_time(91)
    response = client.post("/sets", json=VALID_SET)
    assert response.json()["workout_id"] == 2


def test_end_at_last_set(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    go_back_in_time(25)
    last_set_at = as_time(client.get("/sets").json()[0]["created_at"])
    response = client.post("/workouts/1/end?at_last_set=true")
    assert response.status_code == 200
    assert as_time(response.json()["ended_at"]) == last_set_at


def test_plain_end_is_now(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    go_back_in_time(25)
    before = datetime.now(timezone.utc)
    response = client.post("/workouts/1/end")
    assert as_time(response.json()["ended_at"]) >= before


def test_a_year_that_overflows_is_refused(client):
    log_in(client)
    for since in ("0001-01-01T00:00:00+14:00", "9999-12-31T23:59:59-12:00"):
        assert client.get("/workouts", params={"since": since}).status_code == 422, since


def test_list_workouts_since(client):
    log_in(client)
    client.post("/workouts")
    client.post("/workouts/1/end")
    client.post("/workouts")
    go_back_in_time(60 * 24 * 10)
    client.post("/workouts/2/end")
    client.post("/workouts")
    client.post("/sets", json=VALID_SET)
    since = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()
    response = client.get("/workouts", params={"since": since})
    assert response.status_code == 200
    assert [workout["id"] for workout in response.json()] == [3]


def test_list_workouts_leaves_out_a_workout_with_nothing_in_it(client):
    log_in(client)
    client.post("/workouts")
    since = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()
    assert client.get("/workouts", params={"since": since}).json() == []


def test_list_workouts_only_mine(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    client.cookies.clear()
    log_in(client, email="other@example.com")
    since = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()
    assert client.get("/workouts", params={"since": since}).json() == []


def test_two_requests_at_once_share_one_running_workout(client, monkeypatch):
    """Simulates a race: the check says "nothing is running" although another request just started one."""
    log_in(client)
    first = client.post("/workouts").json()
    real_find = workouts.find_active_workout
    answers = iter([None])
    # The first call (the check) misses the running workout, like a request that checked a moment too early
    monkeypatch.setattr(workouts, "find_active_workout", lambda session, user: next(answers, None) or real_find(session, user))
    response = client.post("/sets", json=VALID_SET)
    assert response.status_code == 201
    assert response.json()["workout_id"] == first["id"]
    assert len(client.get("/workouts", params={"since": "2000-01-01T00:00:00Z"}).json()) == 1


def test_still_training_keeps_the_workout_open(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    go_back_in_time(80)
    assert client.post("/workouts/current/ping").status_code == 204
    # 80 minutes quiet would be 10 minutes from the limit, and the ping restarts the count from now
    go_back_in_time(60)
    assert client.get("/workouts/current").json() is not None


def test_workout_ends_after_five_hours_even_with_pings(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    last_set_at = as_time(client.get("/sets").json()[0]["created_at"])
    # Pressed "Still training" a moment ago, but the workout started more than 5 hours ago
    client.post("/workouts/current/ping")
    go_back_in_time(301)
    assert client.get("/workouts/current").json() is None
    session = next(app.dependency_overrides[get_session]())
    workout = session.get(Workout, 1)
    # Ends at the last set (moved back with everything else), not now
    assert as_time(workout.ended_at.isoformat()) == last_set_at - timedelta(minutes=301)


def test_workout_still_running_just_under_five_hours(client):
    log_in(client)
    client.post("/workouts")
    # A set every 80 minutes, so it is never forgotten: 240 minutes in, then 59 quiet ones
    for _ in range(3):
        go_back_in_time(80)
        client.post("/sets", json=VALID_SET)
    go_back_in_time(59)
    current = client.get("/workouts/current").json()
    assert current is not None and current["id"] == 1


def test_without_a_ping_the_same_workout_is_forgotten(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    go_back_in_time(140)
    assert client.get("/workouts/current").json() is None


def test_ping_without_a_running_workout(client):
    log_in(client)
    assert client.post("/workouts/current/ping").status_code == 404


def test_ping_requires_login(client):
    assert client.post("/workouts/current/ping").status_code == 401


def test_listing_workouts_sends_the_same_queries_for_one_workout_or_many(client):
    log_in(client)
    since = "2000-01-01T00:00:00Z"
    client.post("/workouts")
    with_one = count_queries(client, "/workouts", since=since)
    for _ in range(6):
        running = client.get("/workouts/current").json()
        client.post(f"/workouts/{running['id']}/end")
        client.post("/workouts")
    assert count_queries(client, "/workouts", since=since) == with_one
